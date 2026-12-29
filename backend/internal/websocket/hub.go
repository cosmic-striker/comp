package websocket

import (
	"context"
	"encoding/json"
	"fmt"
	"log"
	"strings"
	"sync"
	"time"

	"github.com/ExoQuest/exoquest-competition-backend-go/internal/database"
	"github.com/ExoQuest/exoquest-competition-backend-go/internal/middleware"
	"github.com/gofiber/websocket/v2"
	"github.com/google/uuid"
)

type EventMessage struct {
	Event string `json:"event"`
	Data  any    `json:"data"`
}

type Client struct {
	Conn       *websocket.Conn
	UserID     string
	IsSocketIO bool
	Rooms      map[string]bool
	mu         sync.Mutex
}

func (c *Client) SendSocketIOPacket(packet string) error {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.Conn.WriteMessage(websocket.TextMessage, []byte(packet))
}

func (c *Client) SendEvent(event string, data any) error {
	c.mu.Lock()
	defer c.mu.Unlock()

	if c.IsSocketIO {
		dataBytes, err := json.Marshal(data)
		if err != nil {
			return err
		}
		// Socket.IO event packet format: 42["event", data]
		packet := fmt.Sprintf(`42["%s",%s]`, event, string(dataBytes))
		return c.Conn.WriteMessage(websocket.TextMessage, []byte(packet))
	}

	msg := EventMessage{
		Event: event,
		Data:  data,
	}
	bytes, err := json.Marshal(msg)
	if err != nil {
		return err
	}
	return c.Conn.WriteMessage(websocket.TextMessage, bytes)
}

type ClientIdentity struct {
	UserID        string
	Username      string
	Email         string
	Role          string
	CompetitionID string
}

type RoomAuthorizer func(ClientIdentity, string) bool

const RoomEventChannel = "competition:room-events"

var processOriginID = uuid.NewString()

type roomEventMessage struct {
	Origin  string          `json:"origin"`
	Room    string          `json:"room"`
	Event   string          `json:"event"`
	Payload json.RawMessage `json:"payload"`
}

type Hub struct {
	clients       map[*Client]bool
	rooms         map[string]map[*Client]bool
	mu            sync.RWMutex
	AuthorizeJoin RoomAuthorizer
}

var GlobalHub = NewHub()

func NewHub() *Hub {
	return &Hub{
		clients:       make(map[*Client]bool),
		rooms:         make(map[string]map[*Client]bool),
		AuthorizeJoin: defaultAuthorizeCompetitionJoin,
	}
}

func isStaffWebSocketRole(role string) bool {
	return strings.EqualFold(role, "organizer") ||
		strings.EqualFold(role, "warden") ||
		strings.EqualFold(role, "moderator") ||
		strings.EqualFold(role, "event_moderator")
}

func defaultAuthorizeCompetitionJoin(identity ClientIdentity, compID string) bool {
	if database.CompPool == nil {
		return false
	}
	if strings.EqualFold(identity.Role, "admin") || strings.EqualFold(identity.Role, "superadmin") {
		return true
	}

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	var resolvedID, slug, organizerID string
	err := database.CompPool.QueryRow(ctx, `
		SELECT id::text, slug, COALESCE(organizer_id::text, '')
		FROM competition.competitions
		WHERE id::text = $1 OR lower(slug) = lower($1)
		LIMIT 1
	`, compID).Scan(&resolvedID, &slug, &organizerID)
	if err != nil {
		return false
	}

	if identity.CompetitionID != "" && identity.CompetitionID != "*" &&
		!strings.EqualFold(identity.CompetitionID, resolvedID) &&
		!strings.EqualFold(identity.CompetitionID, slug) {
		return false
	}

	if strings.EqualFold(identity.Role, "user") {
		if identity.UserID == "" {
			return false
		}
		var registrationID string
		err = database.CompPool.QueryRow(ctx, `
			SELECT id::text
			FROM competition.registrations
			WHERE competition_id = $1::uuid
			  AND participant_id::text = $2
			  AND status = 'confirmed'
			LIMIT 1
		`, resolvedID, identity.UserID).Scan(&registrationID)
		return err == nil
	}

	if strings.EqualFold(identity.Role, "organizer") && organizerID != "" && identity.UserID == organizerID {
		return true
	}

	if identity.UserID != "" || identity.Email != "" {
		var credentialID string
		err = database.CompPool.QueryRow(ctx, `
			SELECT id::text
			FROM competition.organizer_credentials
			WHERE competition_id = $1::uuid
			  AND COALESCE(status, 'active') = 'active'
			  AND (
				($2 <> '' AND id::text = $2)
				OR ($3 <> '' AND lower(email) = lower($3))
			  )
			LIMIT 1
		`, resolvedID, identity.UserID, identity.Email).Scan(&credentialID)
		if err == nil {
			return true
		}
	}

	if identity.UserID != "" || identity.Username != "" || identity.Email != "" {
		var staffRole string
		err = database.CompPool.QueryRow(ctx, `
			SELECT role
			FROM competition.competition_staff
			WHERE competition_id = $1::uuid
			  AND status = 'active'
			  AND (
				($2 <> '' AND (id::text = $2 OR core_user_id::text = $2))
				OR ($3 <> '' AND lower(username::text) = lower($3))
				OR ($4 <> '' AND lower(email::text) = lower($4))
			  )
			LIMIT 1
		`, resolvedID, identity.UserID, identity.Username, identity.Email).Scan(&staffRole)
		return err == nil && isStaffWebSocketRole(staffRole)
	}

	return false
}

func (h *Hub) Register(c *Client) {
	h.mu.Lock()
	defer h.mu.Unlock()
	h.clients[c] = true
}

func (h *Hub) Unregister(c *Client) {
	h.mu.Lock()
	defer h.mu.Unlock()

	delete(h.clients, c)
	for room := range c.Rooms {
		if _, ok := h.rooms[room]; ok {
			delete(h.rooms[room], c)
			if len(h.rooms[room]) == 0 {
				delete(h.rooms, room)
			}
		}
	}
	_ = c.Conn.Close()
}

func (h *Hub) JoinRoom(c *Client, room string) {
	h.mu.Lock()
	defer h.mu.Unlock()

	if _, ok := h.rooms[room]; !ok {
		h.rooms[room] = make(map[*Client]bool)
	}
	h.rooms[room][c] = true
	c.Rooms[room] = true
	log.Printf("[WebSocket] Client joined room: %s (Total in room: %d)", room, len(h.rooms[room]))
}

func (h *Hub) LeaveRoom(c *Client, room string) {
	h.mu.Lock()
	defer h.mu.Unlock()

	if !c.Rooms[room] {
		return
	}
	if _, ok := h.rooms[room]; ok {
		delete(h.rooms[room], c)
		if len(h.rooms[room]) == 0 {
			delete(h.rooms, room)
		}
	}
	delete(c.Rooms, room)
	log.Printf("[WebSocket] Client left room: %s", room)
}

func (h *Hub) BroadcastToRoom(room, event string, data any) {
	h.broadcastToLocalRoom(room, event, data)
	h.publishRoomEvent(room, event, data)
}

func (h *Hub) broadcastToLocalRoom(room, event string, data any) {
	h.mu.RLock()
	defer h.mu.RUnlock()

	targets := make([]*Client, 0)
	if clients, ok := h.rooms[room]; ok {
		for c := range clients {
			targets = append(targets, c)
		}
	}

	for _, c := range targets {
		go func(client *Client) {
			if err := client.SendEvent(event, data); err != nil {
				log.Printf("[WebSocket] Broadcast error to room %s: %v", room, err)
			}
		}(c)
	}
}

func (h *Hub) publishRoomEvent(room, event string, data any) {
	if database.RedisClient == nil {
		return
	}
	payload, err := json.Marshal(data)
	if err != nil {
		log.Printf("[WebSocket] Failed to encode room event for Redis (%s): %v", room, err)
		return
	}
	message, err := json.Marshal(roomEventMessage{
		Origin:  processOriginID,
		Room:    room,
		Event:   event,
		Payload: payload,
	})
	if err != nil {
		log.Printf("[WebSocket] Failed to encode Redis room event message (%s): %v", room, err)
		return
	}
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	if err := database.RedisClient.Publish(ctx, RoomEventChannel, message).Err(); err != nil {
		log.Printf("[WebSocket] Redis room event publish failed on %s; local delivery only: %v", RoomEventChannel, err)
	}
}

func (h *Hub) handleRoomEventPayload(payload []byte) {
	var message roomEventMessage
	if err := json.Unmarshal(payload, &message); err != nil {
		log.Printf("[WebSocket] Invalid Redis room event payload: %v", err)
		return
	}
	if message.Origin == processOriginID || strings.TrimSpace(message.Room) == "" || strings.TrimSpace(message.Event) == "" {
		return
	}
	h.broadcastToLocalRoom(message.Room, message.Event, message.Payload)
}

func (h *Hub) RunRoomEventSubscriber(ctx context.Context) {
	if database.RedisClient == nil {
		log.Printf("[WebSocket] Redis unavailable; room broadcasts are local-only")
		return
	}
	pubsub := database.RedisClient.Subscribe(ctx, RoomEventChannel)
	if _, err := pubsub.Receive(ctx); err != nil {
		log.Printf("[WebSocket] Redis room event subscribe failed on %s; local delivery only: %v", RoomEventChannel, err)
		_ = pubsub.Close()
		return
	}
	log.Printf("[WebSocket] Subscribed to Redis room event channel %s", RoomEventChannel)
	defer pubsub.Close()
	messages := pubsub.Channel()
	for {
		select {
		case <-ctx.Done():
			return
		case message, ok := <-messages:
			if !ok {
				return
			}
			h.handleRoomEventPayload([]byte(message.Payload))
		}
	}
}

func (h *Hub) BroadcastAll(event string, data any) {
	h.mu.RLock()
	defer h.mu.RUnlock()

	for c := range h.clients {
		go func(client *Client) {
			_ = client.SendEvent(event, data)
		}(c)
	}
}

func (h *Hub) BroadcastToUser(userID, event string, data any) {
	if userID == "" {
		return
	}
	h.mu.RLock()
	targets := make([]*Client, 0)
	for c := range h.clients {
		if c.UserID == userID {
			targets = append(targets, c)
		}
	}
	h.mu.RUnlock()

	for _, c := range targets {
		go func(client *Client) {
			_ = client.SendEvent(event, data)
		}(c)
	}
}

func (h *Hub) HandleWebSocket(c *websocket.Conn) {
	userID, _ := c.Locals("userId").(string)
	username, _ := c.Locals("username").(string)
	role, _ := c.Locals("role").(string)
	if role == "" {
		role, _ = c.Locals("userRole").(string)
	}
	tokenCompID, _ := c.Locals("competitionId").(string)
	email := ""
	if claims, ok := c.Locals("user").(*middleware.JWTClaims); ok && claims != nil {
		email = claims.Email
		if username == "" {
			username = claims.Username
		}
		if userID == "" {
			userID = claims.UserID
		}
	}
	if userID == "" || role == "" {
		_ = c.WriteMessage(websocket.CloseMessage, websocket.FormatCloseMessage(websocket.ClosePolicyViolation, "authentication required"))
		_ = c.Close()
		return
	}

	identity := ClientIdentity{
		UserID:        userID,
		Username:      username,
		Email:         email,
		Role:          role,
		CompetitionID: tokenCompID,
	}

	c.SetReadLimit(64 * 1024)

	client := &Client{
		Conn:   c,
		UserID: userID,
		Rooms:  make(map[string]bool),
	}
	h.Register(client)
	defer h.Unregister(client)

	for {
		messageType, p, err := c.ReadMessage()
		if err != nil {
			break
		}

		if messageType == websocket.TextMessage {
			text := string(p)

			// Handle Socket.IO engine.io ping/pong & handshake
			if strings.HasPrefix(text, "2probe") {
				_ = client.SendSocketIOPacket("3probe")
				client.IsSocketIO = true
				continue
			} else if text == "2" {
				_ = client.SendSocketIOPacket("3")
				client.IsSocketIO = true
				continue
			} else if text == "5" {
				continue
			}

			// Parse JSON frames (native or socket.io 42[...])
			var eventName string
			var rawData any

			if strings.HasPrefix(text, "42") {
				client.IsSocketIO = true
				var arr []json.RawMessage
				if err := json.Unmarshal([]byte(text[2:]), &arr); err == nil && len(arr) >= 1 {
					_ = json.Unmarshal(arr[0], &eventName)
					if len(arr) > 1 {
						rawData = arr[1]
					}
				}
			} else {
				var msg struct {
					Event string          `json:"event"`
					Data  json.RawMessage `json:"data"`
				}
				if err := json.Unmarshal(p, &msg); err == nil {
					eventName = msg.Event
					rawData = msg.Data
				}
			}

			// Room routing
			switch eventName {
			case "competition:join":
				var compID string
				if rawData != nil {
					if rawBytes, ok := rawData.(json.RawMessage); ok {
						// Try unmarshaling as string first: "compId"
						if err := json.Unmarshal(rawBytes, &compID); err != nil || compID == "" {
							// Otherwise try object: {"competitionId": "..."}
							var payload struct {
								CompetitionID string `json:"competitionId"`
							}
							_ = json.Unmarshal(rawBytes, &payload)
							compID = payload.CompetitionID
						}
					}
				}
				if compID != "" {
					authorizer := h.AuthorizeJoin
					if authorizer == nil {
						authorizer = defaultAuthorizeCompetitionJoin
					}
					if authorizer(identity, compID) {
						room := "competition:" + compID
						h.JoinRoom(client, room)
					}
				}
			case "competition:leave":
				var compID string
				if rawData != nil {
					if rawBytes, ok := rawData.(json.RawMessage); ok {
						if err := json.Unmarshal(rawBytes, &compID); err != nil || compID == "" {
							var payload struct {
								CompetitionID string `json:"competitionId"`
							}
							_ = json.Unmarshal(rawBytes, &payload)
							compID = payload.CompetitionID
						}
					}
				}
				if compID != "" {
					room := "competition:" + compID
					h.LeaveRoom(client, room)
				}
			}
		}
	}
}

package websocket

import (
	"encoding/json"
	"net"
	"testing"
	"time"

	"github.com/ExoQuest/exoquest-competition-backend-go/internal/database"
	wsclient "github.com/fasthttp/websocket"
)

func connectJoinedRoomClient(t *testing.T, hub *Hub, compID string) *wsclient.Conn {
	t.Helper()
	hub.AuthorizeJoin = func(ClientIdentity, string) bool { return true }
	addr, stop := startWSTestServer(t, hub, true)
	t.Cleanup(stop)
	conn := dialWS(t, wsTestURL(addr, "/ws"))
	t.Cleanup(func() { _ = conn.Close() })
	if err := conn.WriteMessage(wsclient.TextMessage, []byte(`{"event":"competition:join","data":"`+compID+`"}`)); err != nil {
		t.Fatalf("send join: %v", err)
	}
	room := "competition:" + compID
	deadline := time.Now().Add(time.Second)
	for {
		hub.mu.RLock()
		_, joined := hub.rooms[room]
		hub.mu.RUnlock()
		if joined {
			return conn
		}
		if time.Now().After(deadline) {
			t.Fatal("client did not join room")
		}
		time.Sleep(10 * time.Millisecond)
	}
}

func readEvent(t *testing.T, conn *wsclient.Conn, timeout time.Duration) EventMessage {
	t.Helper()
	_ = conn.SetReadDeadline(time.Now().Add(timeout))
	_, raw, err := conn.ReadMessage()
	if err != nil {
		t.Fatalf("read websocket event: %v", err)
	}
	var message EventMessage
	if err := json.Unmarshal(raw, &message); err != nil {
		t.Fatalf("decode websocket event: %v", err)
	}
	return message
}

func TestRoomEventFromAnotherOriginDeliversToLocalClient(t *testing.T) {
	hub := NewHub()
	compID := "ws-pubsub-other"
	room := "competition:" + compID
	conn := connectJoinedRoomClient(t, hub, compID)

	payload, err := json.Marshal(roomEventMessage{
		Origin:  "other-process-origin",
		Room:    room,
		Event:   "competition:solve",
		Payload: json.RawMessage(`{"challengeId":"challenge-1"}`),
	})
	if err != nil {
		t.Fatalf("encode room event: %v", err)
	}
	hub.handleRoomEventPayload(payload)

	message := readEvent(t, conn, time.Second)
	if message.Event != "competition:solve" {
		t.Fatalf("expected competition:solve, got %q", message.Event)
	}
}

func TestRoomEventOwnOriginIsNotDeliveredTwice(t *testing.T) {
	hub := NewHub()
	compID := "ws-pubsub-own"
	room := "competition:" + compID
	conn := connectJoinedRoomClient(t, hub, compID)

	hub.broadcastToLocalRoom(room, "competition:solve", map[string]string{"challengeId": "challenge-1"})
	if message := readEvent(t, conn, time.Second); message.Event != "competition:solve" {
		t.Fatalf("expected local competition:solve, got %q", message.Event)
	}

	payload, err := json.Marshal(roomEventMessage{
		Origin:  processOriginID,
		Room:    room,
		Event:   "competition:solve",
		Payload: json.RawMessage(`{"challengeId":"challenge-1"}`),
	})
	if err != nil {
		t.Fatalf("encode room event: %v", err)
	}
	hub.handleRoomEventPayload(payload)

	_ = conn.SetReadDeadline(time.Now().Add(150 * time.Millisecond))
	if _, _, err := conn.ReadMessage(); err == nil {
		t.Fatal("own-origin room event was delivered a second time")
	} else if netErr, ok := err.(net.Error); !ok || !netErr.Timeout() {
		t.Fatalf("unexpected read error while checking own-origin echo: %v", err)
	}
}

func TestBroadcastToRoomDeliversLocallyWhenRedisUnavailable(t *testing.T) {
	previous := database.RedisClient
	database.RedisClient = nil
	t.Cleanup(func() { database.RedisClient = previous })

	hub := NewHub()
	compID := "ws-pubsub-no-redis"
	room := "competition:" + compID
	conn := connectJoinedRoomClient(t, hub, compID)

	hub.BroadcastToRoom(room, "competition:scoreboard", []map[string]int{{"score": 100}})
	if message := readEvent(t, conn, time.Second); message.Event != "competition:scoreboard" {
		t.Fatalf("expected local competition:scoreboard, got %q", message.Event)
	}
}

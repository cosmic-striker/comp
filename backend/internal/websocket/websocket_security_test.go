package websocket

import (
	"context"
	"net"
	"os"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/ExoQuest/exoquest-competition-backend-go/internal/database"
	"github.com/ExoQuest/exoquest-competition-backend-go/internal/middleware"
	wsclient "github.com/fasthttp/websocket"
	"github.com/gofiber/fiber/v2"
	fiberws "github.com/gofiber/websocket/v2"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
)

func connectWSTestDB(t *testing.T) *pgxpool.Pool {
	t.Helper()
	if os.Getenv("COMPETITION_DATABASE_URL") == "" {
		_ = os.Setenv("COMPETITION_DATABASE_URL", "postgresql://exoquest_comp_admin:comp_secret_password@127.0.0.1:5433/exoquest_competition?sslmode=disable")
	}
	if database.CompPool != nil {
		database.ClosePostgres()
		database.CompPool = nil
	}
	if err := database.ConnectPostgres(); err != nil {
		t.Fatalf("connect websocket test database: %v", err)
	}
	t.Cleanup(func() {
		database.ClosePostgres()
		database.CompPool = nil
	})
	return database.CompPool
}

func createWSCompetition(t *testing.T, pool *pgxpool.Pool) (string, string) {
	t.Helper()
	id := uuid.NewString()
	slug := "ws-" + uuid.NewString()[:8]
	_, err := pool.Exec(context.Background(), `
		INSERT INTO competition.competitions (id, title, slug, primary_domain, starts_at, ends_at, status)
		VALUES ($1, $2, $3, $4, NOW() + interval '1 day', NOW() + interval '2 days', 'live')
	`, id, "WS "+slug, slug, slug+".example.test")
	if err != nil {
		t.Fatalf("create websocket competition: %v", err)
	}
	t.Cleanup(func() {
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		_, _ = pool.Exec(ctx, `DELETE FROM competition.competitions WHERE id = $1::uuid`, id)
	})
	return id, slug
}

func TestDefaultAuthorizeCompetitionJoin(t *testing.T) {
	pool := connectWSTestDB(t)
	compID, slug := createWSCompetition(t, pool)
	otherID, _ := createWSCompetition(t, pool)

	admin := ClientIdentity{UserID: uuid.NewString(), Role: "admin"}
	if !defaultAuthorizeCompetitionJoin(admin, compID) {
		t.Fatal("admin should be authorized")
	}

	orphanOrganizer := ClientIdentity{UserID: uuid.NewString(), Role: "organizer", CompetitionID: compID}
	if defaultAuthorizeCompetitionJoin(orphanOrganizer, compID) {
		t.Fatal("scoped organizer without an active credential must be denied")
	}
	if defaultAuthorizeCompetitionJoin(orphanOrganizer, otherID) {
		t.Fatal("organizer with another competition scope must be denied")
	}

	credID := uuid.NewString()
	credEmail := "ws-cred-" + credID[:8] + "@example.test"
	credToken := "ws-cred-token-" + uuid.NewString()
	credStatus := "active"
	if _, err := pool.Exec(context.Background(), `
		INSERT INTO competition.organizer_credentials (
			id, competition_id, username, email, password_hash, role, status, one_time_login_token, token_expires_at
		) VALUES ($1, $2::uuid, $3, $4, 'hash', 'organizer', $5, $6, NOW() + interval '1 hour')
	`, credID, compID, "wscred-"+credID[:8], credEmail, credStatus, credToken); err != nil {
		t.Fatalf("insert websocket credential: %v", err)
	}
	activeCred := ClientIdentity{UserID: credID, Email: credEmail, Role: "organizer", CompetitionID: compID}
	if !defaultAuthorizeCompetitionJoin(activeCred, slug) {
		t.Fatal("active organizer credential should authorize by slug")
	}
	if _, err := pool.Exec(context.Background(), `UPDATE competition.organizer_credentials SET status = 'suspended' WHERE id = $1::uuid`, credID); err != nil {
		t.Fatalf("suspend credential: %v", err)
	}
	if defaultAuthorizeCompetitionJoin(activeCred, compID) {
		t.Fatal("suspended organizer scoped credential must not authorize")
	}

	staffID := uuid.NewString()
	staffUsername := "wsstaff-" + staffID[:8]
	staffEmail := staffUsername + "@example.test"
	if _, err := pool.Exec(context.Background(), `
		INSERT INTO competition.competition_staff (id, competition_id, core_user_id, role, status, username, email)
		VALUES ($1, $2::uuid, $3::uuid, 'warden', 'active', $4, $5)
	`, staffID, compID, uuid.NewString(), staffUsername, staffEmail); err != nil {
		t.Fatalf("insert websocket staff: %v", err)
	}
	activeStaff := ClientIdentity{UserID: staffID, Username: staffUsername, Email: staffEmail, Role: "warden", CompetitionID: compID}
	if !defaultAuthorizeCompetitionJoin(activeStaff, compID) {
		t.Fatal("active staff should authorize")
	}
	_, _ = pool.Exec(context.Background(), `UPDATE competition.competition_staff SET status = 'removed' WHERE id = $1::uuid`, staffID)
	if defaultAuthorizeCompetitionJoin(activeStaff, compID) {
		t.Fatal("removed staff must not authorize")
	}

	participantID := uuid.NewString()
	registrationID := uuid.NewString()
	if _, err := pool.Exec(context.Background(), `INSERT INTO competition.participants (id, full_name) VALUES ($1::uuid, 'WS Participant')`, participantID); err != nil {
		t.Fatalf("insert participant: %v", err)
	}
	if _, err := pool.Exec(context.Background(), `
		INSERT INTO competition.registrations (id, competition_id, participant_id, status)
		VALUES ($1::uuid, $2::uuid, $3::uuid, 'confirmed')
	`, registrationID, compID, participantID); err != nil {
		t.Fatalf("insert registration: %v", err)
	}
	participant := ClientIdentity{UserID: participantID, Role: "user"}
	if !defaultAuthorizeCompetitionJoin(participant, compID) {
		t.Fatal("confirmed registered participant should authorize")
	}
	if _, err := pool.Exec(context.Background(), `UPDATE competition.registrations SET status = 'rejected' WHERE id = $1::uuid`, registrationID); err != nil {
		t.Fatalf("reject registration: %v", err)
	}
	if defaultAuthorizeCompetitionJoin(participant, compID) {
		t.Fatal("rejected registration must not authorize")
	}
}

func wsTestURL(addr, path string) string {
	return "ws://" + addr + path
}

func startWSTestServer(t *testing.T, hub *Hub, withAuth bool) (string, func()) {
	t.Helper()
	app := fiber.New()
	auth := func(c *fiber.Ctx) error {
		c.Locals("userId", "ws-user")
		c.Locals("username", "ws-username")
		c.Locals("role", "warden")
		c.Locals("competitionId", "ws-comp")
		c.Locals("user", &middleware.JWTClaims{UserID: "ws-user", Username: "ws-username", Email: "ws@example.test", Role: "warden", CompetitionID: "ws-comp"})
		return c.Next()
	}
	if withAuth {
		app.Get("/ws", auth, fiberws.New(hub.HandleWebSocket))
		app.Get("/noauth", fiberws.New(hub.HandleWebSocket))
	} else {
		app.Get("/ws", fiberws.New(hub.HandleWebSocket))
	}
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatalf("listen: %v", err)
	}
	go func() { _ = app.Listener(ln) }()
	return ln.Addr().String(), func() {
		_ = app.Shutdown()
		_ = ln.Close()
	}
}

func dialWS(t *testing.T, url string) *wsclient.Conn {
	t.Helper()
	deadline := time.Now().Add(2 * time.Second)
	var lastErr error
	for time.Now().Before(deadline) {
		conn, _, err := wsclient.DefaultDialer.Dial(url, nil)
		if err == nil {
			return conn
		}
		lastErr = err
		time.Sleep(20 * time.Millisecond)
	}
	t.Fatalf("dial websocket %s: %v", url, lastErr)
	return nil
}

func TestHandleWebSocketClosesWithoutAuthenticationLocals(t *testing.T) {
	hub := NewHub()
	addr, stop := startWSTestServer(t, hub, true)
	defer stop()

	conn := dialWS(t, wsTestURL(addr, "/noauth"))
	defer conn.Close()
	_ = conn.SetReadDeadline(time.Now().Add(2 * time.Second))
	if _, _, err := conn.ReadMessage(); err == nil {
		t.Fatal("unauthenticated websocket connection was not closed")
	}
}

func TestHandleWebSocketRejectsUnauthorizedJoinAndLeavesOnlyJoinedRooms(t *testing.T) {
	hub := NewHub()
	var allow atomic.Bool
	observed := make(chan ClientIdentity, 4)
	hub.AuthorizeJoin = func(identity ClientIdentity, compID string) bool {
		observed <- identity
		return allow.Load()
	}
	addr, stop := startWSTestServer(t, hub, true)
	defer stop()

	conn := dialWS(t, wsTestURL(addr, "/ws"))
	defer conn.Close()

	if err := conn.WriteMessage(wsclient.TextMessage, []byte(`{"event":"competition:join","data":"comp-a"}`)); err != nil {
		t.Fatalf("send unauthorized join: %v", err)
	}
	select {
	case identity := <-observed:
		if identity.UserID != "ws-user" || identity.Role != "warden" || identity.CompetitionID != "ws-comp" || identity.Email != "ws@example.test" {
			t.Fatalf("unexpected authorizer identity: %+v", identity)
		}
	case <-time.After(2 * time.Second):
		t.Fatal("authorizer was not invoked for competition:join")
	}
	hub.mu.RLock()
	_, exists := hub.rooms["competition:comp-a"]
	hub.mu.RUnlock()
	if exists {
		t.Fatal("unauthorized client was added to a room")
	}

	allow.Store(true)
	if err := conn.WriteMessage(wsclient.TextMessage, []byte(`{"event":"competition:join","data":"comp-b"}`)); err != nil {
		t.Fatalf("send authorized join: %v", err)
	}
	select {
	case <-observed:
	case <-time.After(2 * time.Second):
		t.Fatal("authorizer was not invoked for authorized join")
	}
	deadline := time.Now().Add(time.Second)
	for {
		hub.mu.RLock()
		_, joined := hub.rooms["competition:comp-b"]
		hub.mu.RUnlock()
		if joined {
			break
		}
		if time.Now().After(deadline) {
			t.Fatal("authorized client did not join room")
		}
		time.Sleep(10 * time.Millisecond)
	}

	if err := conn.WriteMessage(wsclient.TextMessage, []byte(`{"event":"competition:leave","data":"comp-b"}`)); err != nil {
		t.Fatalf("send leave: %v", err)
	}
	deadline = time.Now().Add(time.Second)
	for {
		hub.mu.RLock()
		_, stillJoined := hub.rooms["competition:comp-b"]
		hub.mu.RUnlock()
		if !stillJoined {
			break
		}
		if time.Now().After(deadline) {
			t.Fatal("client did not leave room")
		}
		time.Sleep(10 * time.Millisecond)
	}

	// Leaving a room the client never joined must be a no-op.
	if err := conn.WriteMessage(wsclient.TextMessage, []byte(`{"event":"competition:leave","data":"comp-never-joined"}`)); err != nil {
		t.Fatalf("send unjoined leave: %v", err)
	}
	time.Sleep(50 * time.Millisecond)
	hub.mu.RLock()
	rooms := len(hub.rooms)
	clients := hub.clients
	hub.mu.RUnlock()
	if rooms != 0 || len(clients) != 1 {
		t.Fatalf("unexpected hub state after leave-only-joined checks: rooms=%d clients=%d", rooms, len(clients))
	}
}

func TestHandleWebSocketEnforcesReadLimit(t *testing.T) {
	hub := NewHub()
	hub.AuthorizeJoin = func(ClientIdentity, string) bool { return false }
	addr, stop := startWSTestServer(t, hub, true)
	defer stop()

	conn := dialWS(t, wsTestURL(addr, "/ws"))
	defer conn.Close()
	_ = conn.SetWriteDeadline(time.Now().Add(2 * time.Second))
	oversized := strings.Repeat("a", 70*1024)
	_ = conn.WriteMessage(wsclient.TextMessage, []byte(oversized))

	deadline := time.Now().Add(2 * time.Second)
	for {
		hub.mu.RLock()
		remaining := len(hub.clients)
		hub.mu.RUnlock()
		if remaining == 0 {
			break
		}
		if time.Now().After(deadline) {
			t.Fatal("oversized websocket frame did not terminate the connection")
		}
		time.Sleep(10 * time.Millisecond)
	}
}

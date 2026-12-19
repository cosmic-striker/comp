package database

import (
	"context"
	"fmt"
	"log"
	"time"

	"github.com/google/uuid"
)

// LogActivity logs administrative and security activities
func LogActivity(userID, username, userRole, category, action, status, ip, userAgent string, details any) {
	if username == "" {
		username = "Anonymous"
	}
	if userRole == "" {
		userRole = "user"
	}
	if status == "" {
		status = "success"
	}
	log.Printf("[ActivityLog] user=%s(%s) role=%s cat=%s action=%s status=%s ip=%s details=%v",
		username, userID, userRole, category, action, status, ip, details)
}

// LogCheatSuspicion records anti-cheat events into PostgreSQL competition.cheat_logs
func LogCheatSuspicion(ctx context.Context, compID, chalID, chalTitle, userID, username, teamID, teamName, reason, severity, details, flag string) error {
	if CompPool == nil {
		return nil
	}

	id := uuid.New()
	var chalUUID *uuid.UUID
	if u, err := uuid.Parse(chalID); err == nil {
		chalUUID = &u
	}
	var compUUID *uuid.UUID
	if u, err := uuid.Parse(compID); err == nil {
		compUUID = &u
	}
	if compUUID == nil {
		return fmt.Errorf("invalid competition id for cheat log: %s", compID)
	}

	query := `
		INSERT INTO competition.cheat_logs (
			id, competition_id, challenge_id, challenge_title, user_id, username,
			team_id, team_name, reason, severity, details, flag, created_at
		) VALUES (
			$1, $2, $3, $4, $5, $6,
			$7, $8, $9, $10, $11, $12, $13
		);
	`

	_, err := CompPool.Exec(ctx, query,
		id, *compUUID, chalUUID, chalTitle, userID, username,
		teamID, teamName, reason, severity, details, flag, time.Now().UTC(),
	)
	if err != nil {
		log.Printf("[AntiCheat] Failed to record cheat log: %v", err)
	}
	return err
}

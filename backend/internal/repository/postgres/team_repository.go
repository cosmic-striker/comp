package postgres

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"regexp"
	"strings"
	"time"

	"github.com/ExoQuest/exoquest-competition-backend-go/internal/crypto"
	"github.com/ExoQuest/exoquest-competition-backend-go/internal/database"
	"github.com/ExoQuest/exoquest-competition-backend-go/internal/models"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

var (
	ErrTeamNotFound       = errors.New("team not found")
	ErrAlreadyInTeam      = errors.New("you already have a team for this competition")
	ErrTeamNameTaken      = errors.New("team name already taken")
	ErrIncorrectPassword  = errors.New("incorrect team password")
	ErrNotTeamMember      = errors.New("user is not a member of this team")
	ErrRegistrationFailed = errors.New("failed to find or create registration for team operations")
)

type TeamRepository struct{}

func NewTeamRepository() *TeamRepository {
	return &TeamRepository{}
}

// ensureParticipantAndRegistration guarantees that a participant and a competition registration exist for a given userID
func (r *TeamRepository) ensureParticipantAndRegistration(ctx context.Context, tx pgx.Tx, userID, username, compID string) (string, error) {
	now := time.Now().UTC()

	// 1. Ensure participant profile exists
	var participantID string
	err := tx.QueryRow(ctx, `
		SELECT id FROM competition.participants WHERE id = $1
		UNION
		SELECT participant_id FROM competition.participant_identities WHERE (id = $1 OR core_user_id = $1 OR username = $2)
		LIMIT 1;
	`, userID, username).Scan(&participantID)

	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			participantID = userID
			_, err = tx.Exec(ctx, `
				INSERT INTO competition.participants (id, full_name, display_name, country_code, created_at, updated_at)
				VALUES ($1, $2, $2, 'US', $3, $3)
				ON CONFLICT (id) DO NOTHING;
			`, participantID, username, now)
			if err != nil {
				return "", fmt.Errorf("failed to ensure participant: %w", err)
			}
		} else {
			return "", err
		}
	}

	// 2. Ensure registration exists for this competition
	var regID string
	regQuery := `
		INSERT INTO competition.registrations (id, competition_id, participant_id, registration_type, status, registered_at)
		VALUES ($1, $2, $3, 'team', 'confirmed', $4)
		ON CONFLICT (competition_id, participant_id) DO UPDATE SET status = 'confirmed'
		RETURNING id;
	`
	newRegID := uuid.NewString()
	err = tx.QueryRow(ctx, regQuery, newRegID, compID, participantID, now).Scan(&regID)
	if err != nil {
		return "", fmt.Errorf("failed to ensure registration: %w", err)
	}

	return regID, nil
}

// ResolveCompetitionID resolves a competition UUID or slug to its UUID.
func (r *TeamRepository) ResolveCompetitionID(ctx context.Context, idOrSlug string) (string, error) {
	pool := database.CompPool
	if pool == nil {
		return "", errors.New("competition database not connected")
	}

	var resolvedID string
	err := pool.QueryRow(ctx, `
		SELECT id::text
		FROM competition.competitions
		WHERE id::text = $1 OR lower(slug) = lower($1)
		LIMIT 1;
	`, idOrSlug).Scan(&resolvedID)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return "", ErrCompetitionNotFound
		}
		return "", err
	}
	return resolvedID, nil
}

// GetMyTeam retrieves the user's team for a competition or globally
func (r *TeamRepository) GetMyTeam(ctx context.Context, userID, competitionID string) (*models.Team, error) {
	pool := database.CompPool
	if pool == nil {
		return nil, errors.New("competition database not connected")
	}

	query := `
		SELECT
			t.id,
			t.competition_id,
			t.team_name,
			t.slug,
			t.join_code_hash,
			t.status,
			t.created_at,
			r_creator.participant_id AS owner_id,
			COALESCE(pi_creator.username, p_creator.display_name, p_creator.full_name, 'Unknown') AS owner_username,
			COALESCE(
				json_agg(
					json_build_object(
						'userId', r.participant_id,
						'username', COALESCE(pi.username, p.display_name, p.full_name, 'Member'),
						'role', tm.role,
						'joinedAt', tm.joined_at,
						'avatarUrl', p.profile_image_url
					)
				) FILTER (WHERE tm.id IS NOT NULL), '[]'::json
			) AS members
		FROM competition.teams t
		JOIN competition.registrations r_creator ON t.created_by_registration_id = r_creator.id
		JOIN competition.participants p_creator ON r_creator.participant_id = p_creator.id
		LEFT JOIN competition.participant_identities pi_creator ON p_creator.id = pi_creator.participant_id
		LEFT JOIN competition.team_members tm ON t.id = tm.team_id
		LEFT JOIN competition.registrations r ON tm.registration_id = r.id
		LEFT JOIN competition.participants p ON r.participant_id = p.id
		LEFT JOIN competition.participant_identities pi ON p.id = pi.participant_id
		WHERE t.id IN (
			SELECT tm_inner.team_id
			FROM competition.team_members tm_inner
			JOIN competition.registrations r_inner ON tm_inner.registration_id = r_inner.id
			WHERE r_inner.participant_id = $1 OR r_inner.participant_id IN (
				SELECT pi_inner.participant_id FROM competition.participant_identities pi_inner WHERE pi_inner.core_user_id = $1
			)
		)
		AND ($2 = '' OR t.competition_id IN (SELECT id FROM competition.competitions WHERE id::text = $2 OR slug = $2))
		GROUP BY t.id, t.competition_id, t.team_name, t.slug, t.join_code_hash, t.status, t.created_at, r_creator.participant_id, pi_creator.username, p_creator.display_name, p_creator.full_name
		LIMIT 1;
	`

	var t models.Team
	var compUUID *string
	var createdAt time.Time
	var membersJSON []byte

	err := pool.QueryRow(ctx, query, userID, competitionID).Scan(
		&t.ID, &compUUID, &t.Name, &t.Slug, &t.PasswordHash, &t.Status, &createdAt,
		&t.OwnerID, &t.OwnerUsername, &membersJSON,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, nil
		}
		return nil, err
	}

	if compUUID != nil {
		t.CompetitionID = *compUUID
	}
	t.CreatedAt = createdAt.Format(time.RFC3339)
	if len(membersJSON) > 0 {
		_ = json.Unmarshal(membersJSON, &t.Members)
	}

	return &t, nil
}

// GetTeams lists teams with their members
func (r *TeamRepository) GetTeams(ctx context.Context, competitionID string, limit int) ([]models.Team, error) {
	pool := database.CompPool
	if pool == nil {
		return nil, errors.New("competition database not connected")
	}

	query := `
		SELECT
			t.id,
			t.competition_id,
			t.team_name,
			t.slug,
			t.status,
			t.created_at,
			r_creator.participant_id AS owner_id,
			COALESCE(pi_creator.username, p_creator.display_name, p_creator.full_name, 'Unknown') AS owner_username,
			COALESCE(
				json_agg(
					json_build_object(
						'userId', r.participant_id,
						'username', COALESCE(pi.username, p.display_name, p.full_name, 'Member'),
						'role', tm.role,
						'joinedAt', tm.joined_at,
						'avatarUrl', p.profile_image_url
					)
				) FILTER (WHERE tm.id IS NOT NULL), '[]'::json
			) AS members
		FROM competition.teams t
		JOIN competition.registrations r_creator ON t.created_by_registration_id = r_creator.id
		JOIN competition.participants p_creator ON r_creator.participant_id = p_creator.id
		LEFT JOIN competition.participant_identities pi_creator ON p_creator.id = pi_creator.participant_id
		LEFT JOIN competition.team_members tm ON t.id = tm.team_id
		LEFT JOIN competition.registrations r ON tm.registration_id = r.id
		LEFT JOIN competition.participants p ON r.participant_id = p.id
		LEFT JOIN competition.participant_identities pi ON p.id = pi.participant_id
		WHERE ($1 = '' OR t.competition_id IN (SELECT id FROM competition.competitions WHERE id::text = $1 OR slug = $1))
		GROUP BY t.id, t.competition_id, t.team_name, t.slug, t.status, t.created_at, r_creator.participant_id, pi_creator.username, p_creator.display_name, p_creator.full_name
		ORDER BY t.created_at DESC
		LIMIT $2;
	`

	rows, err := pool.Query(ctx, query, competitionID, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	teams := make([]models.Team, 0)
	for rows.Next() {
		var t models.Team
		var compUUID *string
		var createdAt time.Time
		var membersJSON []byte

		if err := rows.Scan(
			&t.ID, &compUUID, &t.Name, &t.Slug, &t.Status, &createdAt,
			&t.OwnerID, &t.OwnerUsername, &membersJSON,
		); err != nil {
			return nil, err
		}

		if compUUID != nil {
			t.CompetitionID = *compUUID
		}
		t.CreatedAt = createdAt.Format(time.RFC3339)
		if len(membersJSON) > 0 {
			_ = json.Unmarshal(membersJSON, &t.Members)
		}
		teams = append(teams, t)
	}

	return teams, nil
}

// GetTeamByID retrieves a team by its ID
func (r *TeamRepository) GetTeamByID(ctx context.Context, teamID string) (*models.Team, error) {
	pool := database.CompPool
	if pool == nil {
		return nil, errors.New("competition database not connected")
	}

	query := `
		SELECT
			t.id,
			t.competition_id,
			t.team_name,
			t.slug,
			t.status,
			t.created_at,
			r_creator.participant_id AS owner_id,
			COALESCE(pi_creator.username, p_creator.display_name, p_creator.full_name, 'Unknown') AS owner_username,
			COALESCE(
				json_agg(
					json_build_object(
						'userId', r.participant_id,
						'username', COALESCE(pi.username, p.display_name, p.full_name, 'Member'),
						'role', tm.role,
						'joinedAt', tm.joined_at,
						'avatarUrl', p.profile_image_url
					)
				) FILTER (WHERE tm.id IS NOT NULL), '[]'::json
			) AS members
		FROM competition.teams t
		JOIN competition.registrations r_creator ON t.created_by_registration_id = r_creator.id
		JOIN competition.participants p_creator ON r_creator.participant_id = p_creator.id
		LEFT JOIN competition.participant_identities pi_creator ON p_creator.id = pi_creator.participant_id
		LEFT JOIN competition.team_members tm ON t.id = tm.team_id
		LEFT JOIN competition.registrations r ON tm.registration_id = r.id
		LEFT JOIN competition.participants p ON r.participant_id = p.id
		LEFT JOIN competition.participant_identities pi ON p.id = pi.participant_id
		WHERE (t.id::text = $1 OR t.slug = $1)
		GROUP BY t.id, t.competition_id, t.team_name, t.slug, t.status, t.created_at, r_creator.participant_id, pi_creator.username, p_creator.display_name, p_creator.full_name;
	`

	var t models.Team
	var compUUID *string
	var createdAt time.Time
	var membersJSON []byte

	err := pool.QueryRow(ctx, query, teamID).Scan(
		&t.ID, &compUUID, &t.Name, &t.Slug, &t.Status, &createdAt,
		&t.OwnerID, &t.OwnerUsername, &membersJSON,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, ErrTeamNotFound
		}
		return nil, err
	}

	if compUUID != nil {
		t.CompetitionID = *compUUID
	}
	t.CreatedAt = createdAt.Format(time.RFC3339)
	if len(membersJSON) > 0 {
		_ = json.Unmarshal(membersJSON, &t.Members)
	}

	return &t, nil
}

// CreateTeam registers a new team and assigns current user as captain
func (r *TeamRepository) CreateTeam(
	ctx context.Context,
	name, description, password, userID, username, compID string,
) (*models.Team, error) {
	pool := database.CompPool
	if pool == nil {
		return nil, errors.New("competition database not connected")
	}

	trimmedName := strings.TrimSpace(name)
	slug := generateSlug(trimmedName)

	tx, err := pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)

	// If competition is specified, ensure it exists; otherwise pick first live competition
	if compID == "" {
		var firstCompID string
		err := tx.QueryRow(ctx, `SELECT id FROM competition.competitions ORDER BY starts_at DESC LIMIT 1;`).Scan(&firstCompID)
		if err != nil {
			return nil, errors.New("no active competition available for team creation")
		}
		compID = firstCompID
	} else {
		var resolvedCompID string
		err := tx.QueryRow(ctx, `SELECT id FROM competition.competitions WHERE id::text = $1 OR lower(slug) = lower($1) LIMIT 1;`, compID).Scan(&resolvedCompID)
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return nil, ErrCompetitionNotFound
			}
			return nil, err
		}
		compID = resolvedCompID
	}

	// 1. Check if user is already in a team for this competition
	var existingCount int
	checkQuery := `
		SELECT COUNT(*)
		FROM competition.team_members tm
		JOIN competition.teams t ON tm.team_id = t.id
		JOIN competition.registrations r ON tm.registration_id = r.id
		WHERE t.competition_id = $1::uuid AND (
			r.participant_id = $2 OR r.participant_id IN (
				SELECT pi.participant_id FROM competition.participant_identities pi WHERE pi.core_user_id = $2
			)
		);
	`
	_ = tx.QueryRow(ctx, checkQuery, compID, userID).Scan(&existingCount)
	if existingCount > 0 {
		return nil, ErrAlreadyInTeam
	}

	// 2. Check team name uniqueness within the competition
	var nameCount int
	_ = tx.QueryRow(ctx, `SELECT COUNT(*) FROM competition.teams WHERE competition_id = $1::uuid AND LOWER(team_name) = LOWER($2);`, compID, trimmedName).Scan(&nameCount)
	if nameCount > 0 {
		return nil, ErrTeamNameTaken
	}

	// 3. Ensure user registration in this competition
	regID, err := r.ensureParticipantAndRegistration(ctx, tx, userID, username, compID)
	if err != nil {
		return nil, err
	}

	// 4. Hash password
	hashedPassword, err := crypto.HashPassword(password)
	if err != nil {
		return nil, fmt.Errorf("failed to hash team password: %w", err)
	}

	now := time.Now().UTC()
	teamID := uuid.NewString()

	// 5. Insert Team
	insertTeamQuery := `
		INSERT INTO competition.teams (id, competition_id, team_name, slug, join_code_hash, created_by_registration_id, status, created_at, updated_at)
		VALUES ($1, $2::uuid, $3, $4, $5, $6::uuid, 'active', $7, $7);
	`
	_, err = tx.Exec(ctx, insertTeamQuery, teamID, compID, trimmedName, slug, hashedPassword, regID, now)
	if err != nil {
		return nil, fmt.Errorf("failed to create team record: %w", err)
	}

	// 6. Insert Captain into team_members
	insertMemberQuery := `
		INSERT INTO competition.team_members (id, team_id, registration_id, role, joined_at)
		VALUES ($1, $2::uuid, $3::uuid, 'captain', $4);
	`
	_, err = tx.Exec(ctx, insertMemberQuery, uuid.NewString(), teamID, regID, now)
	if err != nil {
		return nil, fmt.Errorf("failed to assign team captain: %w", err)
	}

	if err := tx.Commit(ctx); err != nil {
		return nil, fmt.Errorf("failed to commit team creation: %w", err)
	}

	nowStr := now.Format(time.RFC3339)
	return &models.Team{
		ID:            teamID,
		CompetitionID: compID,
		Name:          trimmedName,
		Description:   description,
		OwnerID:       userID,
		OwnerUsername: username,
		Status:        "active",
		CreatedAt:     nowStr,
		Members: []models.TeamMember{
			{
				UserID:   userID,
				Username: username,
				Role:     "captain",
				JoinedAt: nowStr,
			},
		},
	}, nil
}

// JoinByCredentials joins a team using credentials
func (r *TeamRepository) JoinByCredentials(
	ctx context.Context,
	teamName, password, userID, username, compID string,
) (string, string, error) {
	pool := database.CompPool
	if pool == nil {
		return "", "", errors.New("competition database not connected")
	}

	trimmedName := strings.TrimSpace(teamName)

	tx, err := pool.Begin(ctx)
	if err != nil {
		return "", "", err
	}
	defer tx.Rollback(ctx)

	if compID != "" {
		var resolvedCompID string
		err := tx.QueryRow(ctx, `SELECT id FROM competition.competitions WHERE id::text = $1 OR lower(slug) = lower($1) LIMIT 1;`, compID).Scan(&resolvedCompID)
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return "", "", ErrCompetitionNotFound
			}
			return "", "", err
		}
		compID = resolvedCompID
	}

	// 1. Locate team by name (and competition if specified)
	query := `
		SELECT id, competition_id, team_name, join_code_hash
		FROM competition.teams
		WHERE LOWER(team_name) = LOWER($1)
		AND ($2 = '' OR competition_id IN (SELECT id FROM competition.competitions WHERE id::text = $2 OR lower(slug) = lower($2)))
		LIMIT 1
		FOR UPDATE;
	`
	var targetTeamID, actualCompID, actualTeamName, joinCodeHash string
	err = tx.QueryRow(ctx, query, trimmedName, compID).Scan(&targetTeamID, &actualCompID, &actualTeamName, &joinCodeHash)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return "", "", ErrTeamNotFound
		}
		return "", "", err
	}

	// 2. Verify password
	if !crypto.VerifyPassword(joinCodeHash, password) {
		return "", "", ErrIncorrectPassword
	}

	// 3. Check if user already in a team for this competition
	var existingCount int
	checkQuery := `
		SELECT COUNT(*)
		FROM competition.team_members tm
		JOIN competition.teams t ON tm.team_id = t.id
		JOIN competition.registrations r ON tm.registration_id = r.id
		WHERE t.competition_id = $1::uuid AND (
			r.participant_id = $2 OR r.participant_id IN (
				SELECT pi.participant_id FROM competition.participant_identities pi WHERE pi.core_user_id = $2
			)
		);
	`
	_ = tx.QueryRow(ctx, checkQuery, actualCompID, userID).Scan(&existingCount)
	if existingCount > 0 {
		return "", "", ErrAlreadyInTeam
	}

	// 4. Ensure registration
	regID, err := r.ensureParticipantAndRegistration(ctx, tx, userID, username, actualCompID)
	if err != nil {
		return "", "", err
	}

	// 5. Insert member
	now := time.Now().UTC()
	insertMemberQuery := `
		INSERT INTO competition.team_members (id, team_id, registration_id, role, joined_at)
		VALUES ($1, $2::uuid, $3::uuid, 'member', $4);
	`
	_, err = tx.Exec(ctx, insertMemberQuery, uuid.NewString(), targetTeamID, regID, now)
	if err != nil {
		return "", "", fmt.Errorf("failed to join team: %w", err)
	}

	if err := tx.Commit(ctx); err != nil {
		return "", "", err
	}

	return targetTeamID, actualTeamName, nil
}

// LeaveTeam removes the user from the team or disbands if last member
func (r *TeamRepository) LeaveTeam(ctx context.Context, teamID, userID string) (bool, string, error) {
	pool := database.CompPool
	if pool == nil {
		return false, "", errors.New("competition database not connected")
	}

	tx, err := pool.Begin(ctx)
	if err != nil {
		return false, "", err
	}
	defer tx.Rollback(ctx)

	// Get team and members
	type memberInfo struct {
		memberRecordID string
		regID          string
		partID         string
		role           string
	}

	query := `
		SELECT tm.id, tm.registration_id, r.participant_id, tm.role
		FROM competition.team_members tm
		JOIN competition.registrations r ON tm.registration_id = r.id
		WHERE tm.team_id = $1::uuid;
	`
	rows, err := tx.Query(ctx, query, teamID)
	if err != nil {
		return false, "", err
	}
	defer rows.Close()

	var members []memberInfo
	var userMemberRecordID string
	var userRole string

	for rows.Next() {
		var m memberInfo
		if err := rows.Scan(&m.memberRecordID, &m.regID, &m.partID, &m.role); err != nil {
			return false, "", err
		}
		members = append(members, m)
		if m.partID == userID {
			userMemberRecordID = m.memberRecordID
			userRole = m.role
		}
	}

	if userMemberRecordID == "" {
		return false, "", ErrNotTeamMember
	}

	// If sole member, disband team
	if len(members) <= 1 {
		_, err = tx.Exec(ctx, `DELETE FROM competition.teams WHERE id = $1::uuid;`, teamID)
		if err != nil {
			return false, "", err
		}
		return true, "", tx.Commit(ctx)
	}

	// If captain, transfer captaincy to next member
	var newCaptainID string
	if userRole == "captain" {
		for _, m := range members {
			if m.memberRecordID != userMemberRecordID {
				newCaptainID = m.partID
				_, err = tx.Exec(ctx, `UPDATE competition.team_members SET role = 'captain' WHERE id = $1;`, m.memberRecordID)
				if err != nil {
					return false, "", err
				}
				break
			}
		}
	}

	// Remove user from team_members
	_, err = tx.Exec(ctx, `DELETE FROM competition.team_members WHERE id = $1;`, userMemberRecordID)
	if err != nil {
		return false, "", err
	}

	if err := tx.Commit(ctx); err != nil {
		return false, "", err
	}

	return false, newCaptainID, nil
}

func generateSlug(s string) string {
	lower := strings.ToLower(s)
	reg := regexp.MustCompile("[^a-z0-9]+")
	slug := strings.Trim(reg.ReplaceAllString(lower, "-"), "-")
	if slug == "" {
		slug = "team-" + uuid.NewString()[:8]
	}
	return slug
}

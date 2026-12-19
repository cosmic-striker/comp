package postgres

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"regexp"
	"sort"
	"strings"
	"time"

	"github.com/ExoQuest/exoquest-competition-backend-go/internal/database"
	"github.com/ExoQuest/exoquest-competition-backend-go/internal/models"
	ws "github.com/ExoQuest/exoquest-competition-backend-go/internal/websocket"
	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

var (
	ErrCompetitionNotFound = errors.New("competition not found")
	ErrCompetitionEnded    = errors.New("competition has ended")
	ErrChallengeNotFound   = errors.New("challenge not found in this competition")
	ErrAlreadySolved       = errors.New("you have already solved this challenge")
	ErrAlreadyRegistered   = errors.New("already registered for this competition")
)

type SubmitResult struct {
	Correct      bool   `json:"correct"`
	Message      string `json:"message"`
	Points       int    `json:"points"`
	IsFirstBlood bool   `json:"isFirstBlood"`
}

type CompetitionRepository struct{}

func NewCompetitionRepository() *CompetitionRepository {
	return &CompetitionRepository{}
}

// GetCompetitions returns list of published/active competitions
func (r *CompetitionRepository) GetCompetitions(ctx context.Context, limit int) ([]models.Competition, error) {
	pool := database.CompPool
	comps := make([]models.Competition, 0)

	if pool != nil {
		query := `
			SELECT
				id, slug, title, COALESCE(description, ''), COALESCE(short_description, ''),
				COALESCE(banner_url, ''), COALESCE(favicon_url, ''), COALESCE(flag_format, 'EXOQ'), primary_domain, status, participation_mode,
				COALESCE(team_min_size, 1), COALESCE(team_max_size, 4),
				starts_at, ends_at, is_public, created_at, updated_at
			FROM competition.competitions
			WHERE status NOT IN ('trashed', 'draft', 'pending_email_verification', 'pending_approval', 'rejected')
			  AND COALESCE(approval_status, 'approved') = 'approved'
			ORDER BY starts_at DESC
		`
		var rows pgx.Rows
		var err error
		if limit > 0 {
			query += " LIMIT $1;"
			rows, err = pool.Query(ctx, query, limit)
		} else {
			query += ";"
			rows, err = pool.Query(ctx, query)
		}

		if err == nil {
			defer rows.Close()
			for rows.Next() {
				var c models.Competition
				var banner string
				var minSize, maxSize int16

				scanErr := rows.Scan(
					&c.ID, &c.Slug, &c.Title, &c.Description, &c.ShortDescription,
					&banner, &c.FaviconURL, &c.FlagFormat, &c.PrimaryDomain, &c.Status, &c.ParticipationType,
					&minSize, &maxSize,
					&c.StartTime, &c.EndTime, &c.IsPremium, &c.CreatedAt, &c.UpdatedAt,
				)
				if scanErr == nil {
					c.Banner = banner
					c.TeamMinSize = int(minSize)
					c.TeamMaxSize = int(maxSize)
					c.TeamSize = int(maxSize)
					c.DynamicScoring = true
					c.Tags = []string{"CTF", c.ParticipationType}
					comps = append(comps, c)
				}
			}
		}
	}

	sort.Slice(comps, func(i, j int) bool {
		return comps[i].StartTime.After(comps[j].StartTime)
	})

	if limit > 0 && len(comps) > limit {
		comps = comps[:limit]
	}

	return comps, nil
}

// GetCompetitionByID retrieves a single competition by UUID or slug
func (r *CompetitionRepository) GetCompetitionByID(ctx context.Context, idOrSlug string) (*models.Competition, error) {
	pool := database.CompPool
	if pool != nil {
		query := `
			SELECT
				id, slug, title, COALESCE(description, ''), COALESCE(short_description, ''),
				COALESCE(banner_url, ''), COALESCE(favicon_url, ''), COALESCE(flag_format, 'EXOQ'), primary_domain, status, participation_mode,
				COALESCE(team_min_size, 1), COALESCE(team_max_size, 4),
				starts_at, ends_at, is_public, created_at, updated_at
			FROM competition.competitions
			WHERE (slug = $1 OR id::text = $1)
			  AND status NOT IN ('trashed', 'draft', 'pending_email_verification', 'pending_approval', 'rejected')
			  AND COALESCE(approval_status, 'approved') = 'approved'
			LIMIT 1;
		`

		var c models.Competition
		var banner string
		var minSize, maxSize int16

		err := pool.QueryRow(ctx, query, idOrSlug).Scan(
			&c.ID, &c.Slug, &c.Title, &c.Description, &c.ShortDescription,
			&banner, &c.FaviconURL, &c.FlagFormat, &c.PrimaryDomain, &c.Status, &c.ParticipationType,
			&minSize, &maxSize,
			&c.StartTime, &c.EndTime, &c.IsPremium, &c.CreatedAt, &c.UpdatedAt,
		)
		if err == nil {
			c.Banner = banner
			c.TeamMinSize = int(minSize)
			c.TeamMaxSize = int(maxSize)
			c.TeamSize = int(maxSize)
			c.DynamicScoring = true
			c.Tags = []string{"CTF", c.ParticipationType}
			return &c, nil
		} else if !errors.Is(err, pgx.ErrNoRows) {
			return nil, err
		}
	}

	return nil, ErrCompetitionNotFound
}

// ComputeScoreboard calculates ranked leaderboard and solve events
func (r *CompetitionRepository) ComputeScoreboard(ctx context.Context, compIDOrSlug string) ([]models.ScoreboardEntry, []models.Solve, error) {
	pool := database.CompPool
	if pool == nil {
		return nil, nil, errors.New("competition database not connected")
	}

	// Resolve comp UUID
	var compUUID string
	err := pool.QueryRow(ctx, `SELECT id FROM competition.competitions WHERE id::text = $1 OR slug = $1 LIMIT 1;`, compIDOrSlug).Scan(&compUUID)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return []models.ScoreboardEntry{}, []models.Solve{}, nil
		}
		return nil, nil, err
	}

	query := `
		SELECT
			s.id,
			s.competition_id,
			s.challenge_id,
			s.points_awarded,
			s.is_first_blood,
			s.solved_at,
			p.id AS participant_id,
			COALESCE(pi.username, p.display_name, p.full_name, 'Player') AS username,
			COALESCE(t.id::text, '') AS team_id,
			COALESCE(t.team_name, '') AS team_name
		FROM competition.solves s
		JOIN competition.registrations r ON s.registration_id = r.id
		JOIN competition.participants p ON r.participant_id = p.id
		LEFT JOIN competition.participant_identities pi ON p.id = pi.participant_id
		LEFT JOIN competition.teams t ON s.team_id = t.id
		WHERE s.competition_id = $1::uuid
		ORDER BY s.solved_at ASC;
	`

	rows, err := pool.Query(ctx, query, compUUID)
	if err != nil {
		return nil, nil, err
	}
	defer rows.Close()

	type participantStats struct {
		userID    string
		username  string
		teamID    string
		teamName  string
		score     int
		solves    int
		lastSolve time.Time
	}

	statsMap := make(map[string]*participantStats)
	solvesList := make([]models.Solve, 0)

	for rows.Next() {
		var s models.Solve
		var solveTime time.Time
		if err := rows.Scan(
			&s.ID, &s.CompetitionID, &s.ChallengeID, &s.Points, &s.FirstBlood,
			&solveTime, &s.UserID, &s.Username, &s.TeamID, &s.TeamName,
		); err != nil {
			return nil, nil, err
		}
		s.SolvedAt = solveTime
		solvesList = append(solvesList, s)

		key := s.UserID
		if s.TeamID != "" {
			key = "team:" + s.TeamID
		}

		stat, exists := statsMap[key]
		if !exists {
			displayName := s.Username
			if s.TeamName != "" {
				displayName = s.TeamName
			}
			stat = &participantStats{
				userID:   s.UserID,
				username: displayName,
				teamID:   s.TeamID,
				teamName: s.TeamName,
			}
			statsMap[key] = stat
		}

		stat.score += s.Points
		stat.solves++
		if solveTime.After(stat.lastSolve) {
			stat.lastSolve = solveTime
		}
	}

	ranked := make([]models.ScoreboardEntry, 0, len(statsMap))
	for _, st := range statsMap {
		lastSolveStr := ""
		if !st.lastSolve.IsZero() {
			lastSolveStr = st.lastSolve.UTC().Format(time.RFC3339)
		}
		ranked = append(ranked, models.ScoreboardEntry{
			UserID:    st.userID,
			Username:  st.username,
			Score:     st.score,
			Solves:    st.solves,
			LastSolve: lastSolveStr,
			TeamID:    st.teamID,
			TeamName:  st.teamName,
		})
	}

	sort.Slice(ranked, func(i, j int) bool {
		if ranked[i].Score != ranked[j].Score {
			return ranked[i].Score > ranked[j].Score
		}
		return ranked[i].LastSolve < ranked[j].LastSolve
	})

	for idx := range ranked {
		ranked[idx].Rank = idx + 1
	}

	return ranked, solvesList, nil
}

// RegisterIndividual registers an individual user into a competition
func (r *CompetitionRepository) RegisterIndividual(ctx context.Context, compIDOrSlug, userID, username string) (string, error) {
	pool := database.CompPool
	if pool == nil {
		return "", errors.New("competition database not connected")
	}

	tx, err := pool.Begin(ctx)
	if err != nil {
		return "", err
	}
	defer tx.Rollback(ctx)

	var compUUID, compStatus, partMode string
	err = tx.QueryRow(ctx, `
		SELECT id, status, participation_mode
		FROM competition.competitions
		WHERE id::text = $1 OR slug = $1
		LIMIT 1;
	`, compIDOrSlug).Scan(&compUUID, &compStatus, &partMode)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return "", ErrCompetitionNotFound
		}
		return "", err
	}

	if compStatus == "ended" {
		return "", ErrCompetitionEnded
	}

	// Ensure participant profile exists
	now := time.Now().UTC()
	var participantID string
	err = tx.QueryRow(ctx, `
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
				return "", err
			}
		} else {
			return "", err
		}
	}

	// Check if already registered
	var regCount int
	_ = tx.QueryRow(ctx, `
		SELECT COUNT(*) FROM competition.registrations
		WHERE competition_id = $1::uuid AND participant_id = $2;
	`, compUUID, participantID).Scan(&regCount)
	if regCount > 0 {
		return "", ErrAlreadyRegistered
	}

	// Insert registration
	regID := uuid.NewString()
	_, err = tx.Exec(ctx, `
		INSERT INTO competition.registrations (id, competition_id, participant_id, registration_type, status, registered_at)
		VALUES ($1, $2::uuid, $3, 'individual', 'confirmed', $4);
	`, regID, compUUID, participantID, now)
	if err != nil {
		return "", err
	}

	return compUUID, tx.Commit(ctx)
}

// RegisterTeamInCompetition registers a team in a team-based competition
func (r *CompetitionRepository) RegisterTeamInCompetition(ctx context.Context, compIDOrSlug, teamID, userID string) (string, error) {
	pool := database.CompPool
	if pool == nil {
		return "", errors.New("competition database not connected")
	}

	var compUUID, compStatus string
	err := pool.QueryRow(ctx, `
		SELECT id, status
		FROM competition.competitions
		WHERE id::text = $1 OR slug = $1
		LIMIT 1;
	`, compIDOrSlug).Scan(&compUUID, &compStatus)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return "", ErrCompetitionNotFound
		}
		return "", err
	}

	if compStatus == "ended" {
		return "", ErrCompetitionEnded
	}

	// Link team to competition if not already linked
	_, err = pool.Exec(ctx, `
		UPDATE competition.teams
		SET competition_id = $1::uuid
		WHERE id = $2::uuid;
	`, compUUID, teamID)
	if err != nil {
		return "", err
	}

	return compUUID, nil
}

// SubmitFlag verifies a submitted flag, computes points with dynamic decay, records solve, and broadcasts
func (r *CompetitionRepository) SubmitFlag(
	ctx context.Context,
	compIDOrSlug, chalIDOrSlug, submittedFlag, userID, username, ip, userAgent string,
) (*SubmitResult, error) {
	pool := database.CompPool
	if pool == nil {
		return nil, errors.New("competition database not connected")
	}

	tx, err := pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)

	// 1. Resolve Competition
	var compUUID, compTitle string
	err = tx.QueryRow(ctx, `SELECT id, title FROM competition.competitions WHERE id::text = $1 OR slug = $1 LIMIT 1;`, compIDOrSlug).Scan(&compUUID, &compTitle)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, ErrCompetitionNotFound
		}
		return nil, err
	}

	// 2. Resolve Challenge and active Version
	var chalUUID, chalTitle, chalCategory string
	var basePoints, minPoints, decayRate int
	var chalCreatedAt time.Time
	chalQuery := `
		SELECT c.id, c.title, c.category, cv.base_points, cv.minimum_points, cv.decay_rate, c.created_at
		FROM competition.challenges c
		JOIN competition.challenge_versions cv ON c.id = cv.challenge_id
		WHERE c.competition_id = $1::uuid AND (c.id::text = $2 OR c.slug = $2)
		ORDER BY cv.version_number DESC
		LIMIT 1;
	`
	err = tx.QueryRow(ctx, chalQuery, compUUID, chalIDOrSlug).Scan(
		&chalUUID, &chalTitle, &chalCategory, &basePoints, &minPoints, &decayRate, &chalCreatedAt,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, ErrChallengeNotFound
		}
		return nil, err
	}

	// 3. Resolve user's registration and optional team in this competition
	var regID, participantID string
	var teamID *string
	var teamName *string

	regQuery := `
		SELECT r.id, r.participant_id, t.id::text, t.team_name
		FROM competition.registrations r
		LEFT JOIN competition.team_members tm ON r.id = tm.registration_id
		LEFT JOIN competition.teams t ON tm.team_id = t.id AND t.competition_id = r.competition_id
		WHERE r.competition_id = $1::uuid AND (
			r.participant_id = $2 OR r.participant_id IN (
				SELECT pi.participant_id FROM competition.participant_identities pi WHERE pi.core_user_id = $2 OR pi.username = $3
			)
		)
		LIMIT 1;
	`
	err = tx.QueryRow(ctx, regQuery, compUUID, userID, username).Scan(&regID, &participantID, &teamID, &teamName)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			// Auto-register user as individual if not registered
			now := time.Now().UTC()
			participantID = userID
			_, _ = tx.Exec(ctx, `
				INSERT INTO competition.participants (id, full_name, display_name, country_code, created_at, updated_at)
				VALUES ($1, $2, $2, 'US', $3, $3)
				ON CONFLICT (id) DO NOTHING;
			`, participantID, username, now)

			regID = uuid.NewString()
			_, err = tx.Exec(ctx, `
				INSERT INTO competition.registrations (id, competition_id, participant_id, registration_type, status, registered_at)
				VALUES ($1, $2::uuid, $3, 'individual', 'confirmed', $4);
			`, regID, compUUID, participantID, now)
			if err != nil {
				return nil, fmt.Errorf("failed to auto-register participant: %w", err)
			}
		} else {
			return nil, err
		}
	}

	// 4. Check if already solved by this user or this team
	var alreadySolvedCount int
	solveCheckQuery := `
		SELECT COUNT(*)
		FROM competition.solves
		WHERE competition_id = $1::uuid AND challenge_id = $2::uuid AND (
			registration_id = $3::uuid OR ($4 IS NOT NULL AND team_id = $4::uuid)
		);
	`
	_ = tx.QueryRow(ctx, solveCheckQuery, compUUID, chalUUID, regID, teamID).Scan(&alreadySolvedCount)
	if alreadySolvedCount > 0 {
		return nil, ErrAlreadySolved
	}

	// 5. Check Flag Against Challenge Flags
	cleanSubmitted := strings.TrimSpace(submittedFlag)
	submittedSHA := sha256.Sum256([]byte(cleanSubmitted))
	submittedHex := hex.EncodeToString(submittedSHA[:])

	flagsQuery := `
		SELECT flag_type, flag_hash
		FROM competition.challenge_flags
		WHERE challenge_id = $1::uuid AND is_active = true;
	`
	flagRows, err := tx.Query(ctx, flagsQuery, chalUUID)
	if err != nil {
		return nil, err
	}

	type chalFlag struct {
		fType string
		fHash string
	}
	var flags []chalFlag
	for flagRows.Next() {
		var cf chalFlag
		if err := flagRows.Scan(&cf.fType, &cf.fHash); err == nil {
			flags = append(flags, cf)
		}
	}
	flagRows.Close()

	isCorrect := false
	for _, cf := range flags {
		if strings.EqualFold(cf.fType, "STATIC") {
			if strings.EqualFold(cleanSubmitted, cf.fHash) || cleanSubmitted == cf.fHash || submittedHex == strings.ToLower(cf.fHash) {
				isCorrect = true
				break
			}
		} else if strings.EqualFold(cf.fType, "REGEX") {
			if matched, _ := regexp.MatchString(cf.fHash, cleanSubmitted); matched {
				isCorrect = true
				break
			}
		}
	}

	now := time.Now().UTC()
	subID := uuid.NewString()

	// Record submission attempt
	resultCode := "WRONG_FLAG"
	if isCorrect {
		resultCode = "CORRECT"
	}

	insertSubQuery := `
		INSERT INTO competition.submissions (
			id, competition_id, challenge_id, registration_id, team_id,
			submitted_flag_hash, is_correct, result_code, submitted_at
		) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9);
	`
	_, err = tx.Exec(ctx, insertSubQuery, subID, compUUID, chalUUID, regID, teamID, submittedHex, isCorrect, resultCode, now)
	if err != nil {
		return nil, fmt.Errorf("failed to record submission: %w", err)
	}

	if !isCorrect {
		_ = tx.Commit(ctx)
		return &SubmitResult{
			Correct: false,
			Message: "Incorrect flag. Keep trying!",
		}, nil
	}

	// 6. Calculate dynamic points & First Blood
	var existingSolvesCount int
	_ = tx.QueryRow(ctx, `SELECT COUNT(*) FROM competition.solves WHERE competition_id = $1::uuid AND challenge_id = $2::uuid;`, compUUID, chalUUID).Scan(&existingSolvesCount)
	isFirstBlood := (existingSolvesCount == 0)

	// Dynamic decay: points = max(minPoints, basePoints - decayRate * existingSolves)
	awardedPoints := basePoints - (decayRate * existingSolvesCount)
	if awardedPoints < minPoints {
		awardedPoints = minPoints
	}

	// 7. Insert Solve
	solveID := uuid.NewString()
	insertSolveQuery := `
		INSERT INTO competition.solves (
			id, competition_id, challenge_id, registration_id, team_id,
			submission_id, points_awarded, is_first_blood, solved_at
		) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9);
	`
	_, err = tx.Exec(ctx, insertSolveQuery, solveID, compUUID, chalUUID, regID, teamID, subID, awardedPoints, isFirstBlood, now)
	if err != nil {
		return nil, fmt.Errorf("failed to record solve: %w", err)
	}

	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}

	// 9. Real-time WebSocket Broadcast
	actualTeamID := ""
	actualTeamName := ""
	if teamID != nil {
		actualTeamID = *teamID
	}
	if teamName != nil {
		actualTeamName = *teamName
	}

	// Anti-Cheat: Fast solve detection (< 30s from challenge release/creation)
	if pool != nil && !chalCreatedAt.IsZero() && now.Sub(chalCreatedAt) < 30*time.Second {
		go func(cID, chID, title, uID, uName, tID, tName string, solveSec float64) {
			bgCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
			defer cancel()
			_ = database.LogCheatSuspicion(bgCtx, cID, chID, title, uID, uName, tID, tName, "FAST_SOLVE_SUSPICION", "high", fmt.Sprintf("Challenge solved within %.1fs of launch (< 30s threshold)", solveSec), "")
		}(compUUID, chalUUID, chalTitle, userID, username, actualTeamID, actualTeamName, now.Sub(chalCreatedAt).Seconds())
	}

	room := "competition:" + compUUID
	nowISO := now.Format(time.RFC3339)
	solveEvent := fiber.Map{
		"challengeId":    chalUUID,
		"challengeTitle": chalTitle,
		"userId":         userID,
		"username":       username,
		"teamId":         actualTeamID,
		"teamName":       actualTeamName,
		"points":         awardedPoints,
		"solvedAt":       nowISO,
	}
	ws.GlobalHub.BroadcastToRoom(room, "competition:solve", solveEvent)

	if isFirstBlood {
		firstBloodEvent := fiber.Map{
			"challengeId":    chalUUID,
			"challengeTitle": chalTitle,
			"userId":         userID,
			"username":       username,
			"teamId":         actualTeamID,
			"teamName":       actualTeamName,
			"points":         awardedPoints,
			"timestamp":      nowISO,
		}
		ws.GlobalHub.BroadcastToRoom(room, "competition:first-blood", firstBloodEvent)
	}

	// Broadcast freshly updated scoreboard to all spectators in the competition room
	go func(cID string) {
		bgCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		ranked, _, err := r.ComputeScoreboard(bgCtx, cID)
		if err == nil {
			ws.GlobalHub.BroadcastToRoom("competition:"+cID, "competition:scoreboard", ranked)
		}
	}(compUUID)

	return &SubmitResult{
		Correct:      true,
		Message:      "Flag accepted!",
		Points:       awardedPoints,
		IsFirstBlood: isFirstBlood,
	}, nil
}

// GetCompetitionParticipants returns registered users and teams
func (r *CompetitionRepository) GetCompetitionParticipants(ctx context.Context, compIDOrSlug string) ([]any, []any, error) {
	pool := database.CompPool
	if pool == nil {
		return nil, nil, errors.New("competition database not connected")
	}

	query := `
		SELECT
			r.id, r.participant_id, r.registration_type, r.status, r.registered_at,
			COALESCE(pi.username, p.display_name, p.full_name, 'Player') AS username,
			COALESCE(p.country_code, 'US') AS country_code,
			p.profile_image_url
		FROM competition.registrations r
		JOIN competition.participants p ON r.participant_id = p.id
		LEFT JOIN competition.participant_identities pi ON p.id = pi.participant_id
		WHERE r.competition_id IN (SELECT id FROM competition.competitions WHERE id::text = $1 OR slug = $1);
	`

	rows, err := pool.Query(ctx, query, compIDOrSlug)
	if err != nil {
		return nil, nil, err
	}
	defer rows.Close()

	users := make([]any, 0)
	for rows.Next() {
		var regID, partID, regType, status string
		var regAt time.Time
		var username, countryCode string
		var avatarURL *string

		if err := rows.Scan(&regID, &partID, &regType, &status, &regAt, &username, &countryCode, &avatarURL); err != nil {
			return nil, nil, err
		}

		users = append(users, fiber.Map{
			"userId":       partID,
			"username":     username,
			"countryCode":  countryCode,
			"avatarUrl":    avatarURL,
			"registeredAt": regAt.Format(time.RFC3339),
			"status":       status,
		})
	}

	// Fetch teams
	teamsList := make([]any, 0)
	teamRows, err := pool.Query(ctx, `
		SELECT id, team_name, slug, status, created_at
		FROM competition.teams
		WHERE competition_id IN (SELECT id FROM competition.competitions WHERE id::text = $1 OR slug = $1);
	`, compIDOrSlug)
	if err == nil {
		defer teamRows.Close()
		for teamRows.Next() {
			var tID, tName, tSlug, tStatus string
			var tCreatedAt time.Time
			if err := teamRows.Scan(&tID, &tName, &tSlug, &tStatus, &tCreatedAt); err == nil {
				teamsList = append(teamsList, fiber.Map{
					"teamId":    tID,
					"name":      tName,
					"slug":      tSlug,
					"status":    tStatus,
					"createdAt": tCreatedAt.Format(time.RFC3339),
				})
			}
		}
	}

	return users, teamsList, nil
}

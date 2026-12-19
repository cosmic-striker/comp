package models

import (
	"time"
)

// ─── Organizers & Workspaces ──────────────────────────────────────────

type Organizer struct {
	ID                 string    `json:"id"`
	Name               string    `json:"name"`
	Slug               string    `json:"slug"`
	Description        string    `json:"description,omitempty"`
	ContactEmail       string    `json:"contactEmail"`
	WebsiteURL         string    `json:"websiteUrl,omitempty"`
	VerificationStatus string    `json:"verificationStatus"` // pending | verified | rejected
	CreatedAt          time.Time `json:"createdAt"`
	UpdatedAt          time.Time `json:"updatedAt,omitempty"`
}

type OrganizerMember struct {
	ID             string    `json:"id"`
	OrganizerID    string    `json:"organizerId"`
	CoreUserID     string    `json:"coreUserId"`
	MembershipRole string    `json:"membershipRole"` // owner | manager | member
	Status         string    `json:"status"`         // invited | active | suspended
	CreatedAt      time.Time `json:"createdAt"`
}

// ─── Staff & Granular Scoping ─────────────────────────────────────────

type CompetitionStaff struct {
	ID            string    `json:"id"`
	CompetitionID string    `json:"competitionId"`
	CoreUserID    string    `json:"coreUserId"`
	Username      string    `json:"username,omitempty"`
	Email         string    `json:"email,omitempty"`
	Role          string    `json:"role"`   // organizer | warden | event_moderator
	Status        string    `json:"status"` // invited | active | suspended | removed
	AssignedBy    string    `json:"assignedBy,omitempty"`
	AssignedAt    time.Time `json:"assignedAt"`
	UpdatedAt     time.Time `json:"updatedAt,omitempty"`
}

// ─── Dedicated Competition Organizer Credentials ──────────────────────

type CompetitionOrganizer struct {
	ID                string     `json:"id"`
	CompetitionID     string     `json:"competitionId"`
	Username          string     `json:"username"`
	Email             string     `json:"email"`
	PasswordHash      string     `json:"-"`
	Role              string     `json:"role"` // organizer | warden | event_moderator | moderator
	OneTimeLoginToken string     `json:"-"`
	TokenExpiresAt    *time.Time `json:"-"`
	Status            string     `json:"status"` // active | suspended
	LastLoginAt       *time.Time `json:"lastLoginAt,omitempty"`
	CreatedAt         time.Time  `json:"createdAt"`
	UpdatedAt         time.Time  `json:"updatedAt,omitempty"`
}

// ─── Reusable Participant Identity & Standalone Accounts ──────────────

type Participant struct {
	ID              string    `json:"id"`
	FullName        string    `json:"fullName"`
	DisplayName     string    `json:"displayName,omitempty"`
	CountryCode     string    `json:"countryCode"`
	ProfileImageURL string    `json:"profileImageUrl,omitempty"`
	Institution     string    `json:"institution,omitempty"`
	PhoneNumber     string    `json:"phoneNumber,omitempty"`
	SocialLinks     any       `json:"socialLinks,omitempty"`
	CreatedAt       time.Time `json:"createdAt"`
	UpdatedAt       time.Time `json:"updatedAt,omitempty"`
}

type ParticipantIdentity struct {
	ID              string     `json:"id"`
	ParticipantID   string     `json:"participantId"`
	IdentityType    string     `json:"identityType"` // exoquest | standalone
	CoreUserID      string     `json:"coreUserId,omitempty"`
	Username        string     `json:"username,omitempty"`
	Email           string     `json:"email"`
	PasswordHash    string     `json:"-"`
	EmailVerifiedAt *time.Time `json:"emailVerifiedAt,omitempty"`
	Status          string     `json:"status"` // pending_verification | active | suspended | disabled
	LastLoginAt     *time.Time `json:"lastLoginAt,omitempty"`
	CreatedAt       time.Time  `json:"createdAt"`
	UpdatedAt       time.Time  `json:"updatedAt,omitempty"`
}

type EmailVerificationToken struct {
	ID         string     `json:"id"`
	IdentityID string     `json:"identityId"`
	TokenHash  string     `json:"-"`
	ExpiresAt  time.Time  `json:"expiresAt"`
	ConsumedAt *time.Time `json:"consumedAt,omitempty"`
	CreatedAt  time.Time  `json:"createdAt"`
}

type Registration struct {
	ID                 string     `json:"id"`
	CompetitionID      string     `json:"competitionId"`
	ParticipantID      string     `json:"participantId"`
	RegistrationStatus string     `json:"registrationStatus"` // pending | confirmed | waitlisted | rejected | banned
	RegisteredAt       time.Time  `json:"registeredAt"`
	ApprovedAt         *time.Time `json:"approvedAt,omitempty"`
	ApprovedBy         string     `json:"approvedBy,omitempty"`
	CustomAnswers      any        `json:"customAnswers,omitempty"`
	CreatedAt          time.Time  `json:"createdAt"`
	UpdatedAt          time.Time  `json:"updatedAt,omitempty"`
}

// ─── Competitions ─────────────────────────────────────────────────────

type Competition struct {
	ID                     string           `json:"id"`
	OrganizerID            string           `json:"organizerId,omitempty"`
	OwnershipType          string           `json:"ownershipType,omitempty"` // exoquest | external
	Title                  string           `json:"title"`
	Slug                   string           `json:"slug"`
	Description            string           `json:"description"`
	ShortDescription       string           `json:"shortDescription,omitempty"`
	PrimaryDomain          string           `json:"primaryDomain,omitempty"`
	StartTime              time.Time        `json:"startTime"`
	EndTime                time.Time        `json:"endTime"`
	Status                 string           `json:"status"`         // draft | published | registration_open | active | ended | archived
	Plan                   string           `json:"plan,omitempty"` // basic | pro | enterprise
	IsPremium              bool             `json:"isPremium,omitempty"`
	ParticipationType      string           `json:"participationType,omitempty"` // individual | team
	TeamSize               int              `json:"teamSize,omitempty"`
	TeamMinSize            int              `json:"teamMinSize,omitempty"`
	TeamMaxSize            int              `json:"teamMaxSize,omitempty"`
	WardenID               string           `json:"wardenId,omitempty"`
	WardenEmail            string           `json:"wardenEmail,omitempty"`
	OrganizerName          string           `json:"organizerName,omitempty"`
	OrganizerEmail         string           `json:"organizerEmail,omitempty"`
	Organization           string           `json:"organization,omitempty"`
	ContactPhone           string           `json:"contactPhone,omitempty"`
	ApprovalStatus         string           `json:"approvalStatus,omitempty"` // pending | approved | rejected
	RejectionReason        string           `json:"rejectionReason,omitempty"`
	MaxWaves               int              `json:"maxWaves,omitempty"`
	MaxInstances           int              `json:"maxInstances,omitempty"`
	CheatDetectionEnabled  bool             `json:"cheatDetectionEnabled"`
	WebhookEnabled         bool             `json:"webhookEnabled"`
	DataExportEnabled      bool             `json:"dataExportEnabled"`
	MailServiceEnabled     bool             `json:"mailServiceEnabled"`
	CustomThemeAccess      bool             `json:"customThemeAccess"`
	IPRestrictionEnabled   bool             `json:"ipRestrictionEnabled"`
	Banner                 string           `json:"banner,omitempty"`
	FaviconURL             string           `json:"faviconUrl,omitempty"`
	FlagFormat             string           `json:"flagFormat,omitempty"`
	Rules                  string           `json:"rules,omitempty"`
	DynamicScoring         bool             `json:"dynamicScoring,omitempty"`
	Visibility             string           `json:"visibility,omitempty"`
	Tags                   []string         `json:"tags,omitempty"`
	RegisteredUsers        []RegisteredUser `json:"registeredUsers,omitempty"`
	RegisteredTeams        []RegisteredTeam `json:"registeredTeams,omitempty"`
	CreatedAt              time.Time        `json:"createdAt"`
	UpdatedAt              time.Time        `json:"updatedAt,omitempty"`
	EmailVerified          bool             `json:"emailVerified"`
	EmailVerificationToken string           `json:"-"`
	TokenExpiresAt         time.Time        `json:"tokenExpiresAt,omitempty"`
}

type RegisteredUser struct {
	UserID       string    `json:"userId"`
	Username     string    `json:"username"`
	Email        string    `json:"email,omitempty"`
	RegisteredAt time.Time `json:"registeredAt,omitempty"`
}

type RegisteredTeam struct {
	TeamID       string    `json:"teamId"`
	RegisteredBy string    `json:"registeredBy,omitempty"`
	RegisteredAt time.Time `json:"registeredAt,omitempty"`
}

// ─── Challenges, Versions & Flags ─────────────────────────────────────

type ChallengeAttachment struct {
	Name    string `json:"name"`
	Size    any    `json:"size"`
	URL     string `json:"url,omitempty"`
	DataURL string `json:"dataUrl,omitempty"`
}

type Challenge = CompetitionChallenge

type CompetitionChallenge struct {
	ID              string                `json:"id"`
	CompetitionID   string                `json:"competitionId"`
	Title           string                `json:"title"`
	Slug            string                `json:"slug,omitempty"`
	Description     string                `json:"description"`
	Category        string                `json:"category"`
	Difficulty      string                `json:"difficulty,omitempty"`
	Points          int                   `json:"points"`
	InitialPoints   int                   `json:"initialPoints,omitempty"`
	MinPoints       int                   `json:"minPoints,omitempty"`
	Decay           int                   `json:"decay,omitempty"`
	Flag            string                `json:"-"`
	Flags           []string              `json:"-"`
	IsCaseSensitive bool                  `json:"-"`
	Wave            int                   `json:"wave"`
	Author          string                `json:"author,omitempty"`
	Hints           []string              `json:"hints,omitempty"`
	Attachments     []ChallengeAttachment `json:"attachments,omitempty"`
	Active          bool                  `json:"active"`
	DockerImage     string                `json:"dockerImage,omitempty"`
	CurrentVersion  int                   `json:"currentVersion,omitempty"`
	CreatedAt       time.Time             `json:"createdAt"`
	UpdatedAt       time.Time             `json:"updatedAt,omitempty"`
}

type ChallengeVersion struct {
	ID          string                `json:"id"`
	ChallengeID string                `json:"challengeId"`
	Version     int                   `json:"version"`
	Title       string                `json:"title"`
	Description string                `json:"description"`
	Points      int                   `json:"points"`
	FlagHash    string                `json:"-"`
	Hints       []string              `json:"hints,omitempty"`
	Attachments []ChallengeAttachment `json:"attachments,omitempty"`
	DockerImage string                `json:"dockerImage,omitempty"`
	CreatedBy   string                `json:"createdBy,omitempty"`
	CreatedAt   time.Time             `json:"createdAt"`
}

// ─── Score Ledger & Solves ────────────────────────────────────────────

type Solve struct {
	ID            string    `json:"id,omitempty"`
	CompetitionID string    `json:"competitionId"`
	ChallengeID   string    `json:"challengeId"`
	UserID        string    `json:"userId"`
	Username      string    `json:"username"`
	TeamID        string    `json:"teamId,omitempty"`
	TeamName      string    `json:"teamName,omitempty"`
	Points        int       `json:"points"`
	FirstBlood    bool      `json:"firstBlood,omitempty"`
	SolvedAt      time.Time `json:"solvedAt"`
}

func (s *Solve) GetTime() time.Time {
	return s.SolvedAt
}

type ScoreEvent struct {
	ID             string    `json:"id"`
	CompetitionID  string    `json:"competitionId"`
	RegistrationID string    `json:"registrationId,omitempty"`
	UserID         string    `json:"userId"`
	Username       string    `json:"username"`
	TeamID         string    `json:"teamId,omitempty"`
	TeamName       string    `json:"teamName,omitempty"`
	SourceType     string    `json:"sourceType"` // solve | hint | penalty | bonus | manual_adjustment
	SourceID       string    `json:"sourceId,omitempty"`
	PointsDelta    int       `json:"pointsDelta"`
	Reason         string    `json:"reason,omitempty"`
	CreatedBy      string    `json:"createdBy,omitempty"`
	CreatedAt      time.Time `json:"createdAt"`
}

// ─── Teams ────────────────────────────────────────────────────────────

type TeamMember struct {
	UserID    string `json:"userId"`
	Username  string `json:"username"`
	Role      string `json:"role"` // owner | member
	JoinedAt  string `json:"joinedAt,omitempty"`
	AvatarURL string `json:"avatarUrl,omitempty"`
}

type Team struct {
	ID            string       `json:"id"`
	CompetitionID string       `json:"competitionId,omitempty"`
	Name          string       `json:"name"`
	Slug          string       `json:"slug,omitempty"`
	Status        string       `json:"status,omitempty"`
	Description   string       `json:"description,omitempty"`
	Logo          string       `json:"logo,omitempty"`
	OwnerID       string       `json:"ownerId"`
	OwnerUsername string       `json:"ownerUsername"`
	PasswordHash  string       `json:"-"`
	InviteCode    string       `json:"inviteCode,omitempty"`
	Members       []TeamMember `json:"members"`
	CreatedAt     string       `json:"createdAt"`
	XP            int          `json:"xp"`
	Wins          int          `json:"wins,omitempty"`
	Season        string       `json:"season,omitempty"`
	Score         int          `json:"score,omitempty"`
}

// ─── Waves, Announcements & Scoreboard ────────────────────────────────

type CompetitionWave struct {
	ID            string    `json:"id"`
	CompetitionID string    `json:"competitionId"`
	WaveNumber    int       `json:"waveNumber"`
	Title         string    `json:"title"`
	UnlockTime    time.Time `json:"unlockTime"`
	IsUnlocked    bool      `json:"isUnlocked"`
	CreatedAt     time.Time `json:"createdAt"`
}

type CompetitionAnnouncement struct {
	ID            string    `json:"id"`
	CompetitionID string    `json:"competitionId"`
	Title         string    `json:"title"`
	Content       string    `json:"content"`
	IsUrgent      bool      `json:"isUrgent"`
	CreatedAt     time.Time `json:"createdAt"`
}

type CompetitionIssue struct {
	ID            string    `json:"id"`
	CompetitionID string    `json:"competitionId"`
	ReportedBy    string    `json:"reportedBy"`
	Role          string    `json:"role"` // moderator | warden | organizer
	Title         string    `json:"title"`
	Description   string    `json:"description"`
	Category      string    `json:"category"` // challenge_glitch | suspected_cheating | platform_error | dispute | other
	Severity      string    `json:"severity"` // low | medium | high | critical
	Status        string    `json:"status"`   // open | investigating | resolved | dismissed
	Resolution    string    `json:"resolution,omitempty"`
	ResolvedBy    string    `json:"resolvedBy,omitempty"`
	CreatedAt     time.Time `json:"createdAt"`
	UpdatedAt     time.Time `json:"updatedAt,omitempty"`
}

type ScoreboardEntry struct {
	UserID    string `json:"userId"`
	Username  string `json:"username"`
	Score     int    `json:"score"`
	Solves    int    `json:"solves"`
	Rank      int    `json:"rank,omitempty"`
	LastSolve string `json:"lastSolve,omitempty"`
	TeamName  string `json:"teamName,omitempty"`
	TeamID    string `json:"teamId,omitempty"`
}

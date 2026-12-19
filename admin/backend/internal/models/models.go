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

// ─── Dedicated Competition Organizer Credentials ──────────────────────

type CompetitionOrganizer struct {
	ID                 string     `json:"id"`
	CompetitionID      string     `json:"competitionId"`
	Username           string     `json:"username"`
	Email              string     `json:"email"`
	PasswordHash       string     `json:"-"`
	Role               string     `json:"role"` // organizer | warden | moderator
	OneTimeLoginToken  string     `json:"-"`
	TokenExpiresAt     *time.Time `json:"-"`
	Status             string     `json:"status"` // active | suspended
	MustChangePassword bool       `json:"mustChangePassword"`
	PasswordChangedAt  *time.Time `json:"passwordChangedAt,omitempty"`
	LastLoginAt        *time.Time `json:"lastLoginAt,omitempty"`
	CreatedAt          time.Time  `json:"createdAt"`
	UpdatedAt          time.Time  `json:"updatedAt,omitempty"`
}

type CompetitionIssue struct {
	ID                string     `json:"id"`
	CompetitionID     string     `json:"competitionId"`
	ReportedBy        string     `json:"reportedBy"`
	Role              string     `json:"role"` // moderator | warden | organizer
	Title             string     `json:"title"`
	Description       string     `json:"description"`
	Category          string     `json:"category"` // challenge_glitch | suspected_cheating | platform_error | dispute | other
	Severity          string     `json:"severity"` // low | medium | high | critical
	Status            string     `json:"status"`   // open | investigating | resolved | dismissed
	Resolution        string     `json:"resolution,omitempty"`
	ResolvedBy        string     `json:"resolvedBy,omitempty"`
	RepliedBy         string     `json:"repliedBy,omitempty"`
	EscalatedToWarden bool       `json:"escalatedToWarden"`
	EscalatedAt       *time.Time `json:"escalatedAt,omitempty"`
	CreatedAt         time.Time  `json:"createdAt"`
	UpdatedAt         time.Time  `json:"updatedAt,omitempty"`
}

// ─── Staff & Granular Scoping ─────────────────────────────────────────

type CompetitionStaff struct {
	ID            string    `json:"id"`
	CompetitionID string    `json:"competitionId"`
	CoreUserID    string    `json:"coreUserId"`
	Username      string    `json:"username,omitempty"`
	Email         string    `json:"email,omitempty"`
	Role          string    `json:"role"` // organizer | warden | event_moderator
	PasswordHash  string    `json:"-"`
	Status        string    `json:"status"` // invited | active | suspended | removed
	AssignedBy    string    `json:"assignedBy,omitempty"`
	AssignedAt    time.Time `json:"assignedAt"`
	UpdatedAt     time.Time `json:"updatedAt,omitempty"`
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
	ID                     string    `json:"id"`
	OrganizerID            string    `json:"organizerId,omitempty"`
	OwnershipType          string    `json:"ownershipType,omitempty"` // exoquest | external
	Title                  string    `json:"title"`
	Slug                   string    `json:"slug"`
	Description            string    `json:"description"`
	ShortDescription       string    `json:"shortDescription,omitempty"`
	PrimaryDomain          string    `json:"primaryDomain,omitempty"`
	StartTime              time.Time `json:"startTime"`
	EndTime                time.Time `json:"endTime"`
	Status                 string    `json:"status"`         // draft | published | registration_open | active | ended | archived
	Plan                   string    `json:"plan,omitempty"` // basic | pro | enterprise
	IsPremium              bool      `json:"isPremium,omitempty"`
	ParticipationType      string    `json:"participationType,omitempty"` // individual | team
	TeamSize               int       `json:"teamSize,omitempty"`
	TeamMinSize            int       `json:"teamMinSize,omitempty"`
	TeamMaxSize            int       `json:"teamMaxSize,omitempty"`
	WardenID               string    `json:"wardenId,omitempty"`
	WardenEmail            string    `json:"wardenEmail,omitempty"`
	OrganizerName          string    `json:"organizerName,omitempty"`
	OrganizerEmail         string    `json:"organizerEmail,omitempty"`
	Organization           string    `json:"organization,omitempty"`
	ContactPhone           string    `json:"contactPhone,omitempty"`
	ApprovalStatus         string    `json:"approvalStatus,omitempty"` // pending | approved | rejected
	RejectionReason        string    `json:"rejectionReason,omitempty"`
	MaxWaves               int       `json:"maxWaves,omitempty"`
	MaxInstances           int       `json:"maxInstances,omitempty"`
	CheatDetectionEnabled  bool      `json:"cheatDetectionEnabled"`
	WebhookEnabled         bool      `json:"webhookEnabled"`
	DataExportEnabled      bool      `json:"dataExportEnabled"`
	MailServiceEnabled     bool      `json:"mailServiceEnabled"`
	CustomThemeAccess      bool      `json:"customThemeAccess"`
	IPRestrictionEnabled   bool      `json:"ipRestrictionEnabled"`
	Banner                 string    `json:"banner,omitempty"`
	FaviconURL             string    `json:"faviconUrl,omitempty"`
	FlagFormat             string    `json:"flagFormat,omitempty"`
	Rules                  string    `json:"rules,omitempty"`
	DynamicScoring         bool      `json:"dynamicScoring,omitempty"`
	ScoreboardFrozen       bool      `json:"scoreboardFrozen,omitempty"`
	ScoreboardVisibility   string    `json:"scoreboardVisibility,omitempty"` // public | competitors | hidden
	DefaultInstanceTTL     int       `json:"defaultInstanceTtl,omitempty"`
	MaxInstanceRenews      int       `json:"maxInstanceRenews,omitempty"`
	MaxConcurrentInstances int       `json:"maxConcurrentInstances,omitempty"`
	InitialChallengePoints int       `json:"initialChallengePoints,omitempty"`
	MinChallengePoints     int       `json:"minChallengePoints,omitempty"`
	DecayLimit             int       `json:"decayLimit,omitempty"`
	Visibility             string    `json:"visibility,omitempty"`
	Tags                   []string  `json:"tags,omitempty"`
	CreatedAt              time.Time `json:"createdAt"`
	UpdatedAt              time.Time `json:"updatedAt,omitempty"`
	EmailVerified          bool      `json:"emailVerified"`
	EmailVerificationToken string    `json:"-"`
	TokenExpiresAt         time.Time `json:"tokenExpiresAt,omitempty"`
}

// ─── Challenges, Versions & Flags ─────────────────────────────────────

type ChallengeAttachment struct {
	Name    string `json:"name"`
	Size    any    `json:"size"`
	URL     string `json:"url,omitempty"`
	DataURL string `json:"dataUrl,omitempty"`
}

type ChallengeHintItem struct {
	ID   string `json:"id,omitempty"`
	Text string `json:"text"`
	Cost int    `json:"cost"`
}

type Challenge = CompetitionChallenge

type CompetitionChallenge struct {
	ID                 string                `json:"id"`
	CompetitionID      string                `json:"competitionId"`
	Title              string                `json:"title"`
	Slug               string                `json:"slug,omitempty"`
	Description        string                `json:"description"`
	Category           string                `json:"category"`
	Difficulty         string                `json:"difficulty,omitempty"`
	Points             int                   `json:"points"`
	InitialPoints      int                   `json:"initialPoints,omitempty"`
	MinPoints          int                   `json:"minPoints,omitempty"`
	Decay              int                   `json:"decay,omitempty"`
	Flag               string                `json:"flag,omitempty"`
	Flags              []string              `json:"flags,omitempty"`
	IsCaseSensitive    bool                  `json:"isCaseSensitive,omitempty"`
	Wave               int                   `json:"wave"`
	Author             string                `json:"author,omitempty"`
	Hints              []string              `json:"hints,omitempty"`
	DetailedHints      []ChallengeHintItem   `json:"detailedHints,omitempty"`
	Attachments        []ChallengeAttachment `json:"attachments,omitempty"`
	Active             bool                  `json:"active"`
	HasInstance        bool                  `json:"hasInstance,omitempty"`
	DockerImage        string                `json:"dockerImage,omitempty"`
	DockerTarUploadId  string                `json:"dockerTarUploadId,omitempty"`
	DockerPort         int                   `json:"dockerPort,omitempty"`
	ContainerProtocol  string                `json:"containerProtocol,omitempty"`
	ConnectionType     string                `json:"connectionType,omitempty"`
	SSHUser            string                `json:"sshUser,omitempty"`
	MemoryLimit        string                `json:"memoryLimit,omitempty"`
	CPULimit           float64               `json:"cpuLimit,omitempty"`
	StorageLimit       string                `json:"storageLimit,omitempty"`
	InstanceTtlMinutes int                   `json:"instanceTtlMinutes,omitempty"`
	MaxRenews          int                   `json:"maxRenews,omitempty"`
	Tags               []string              `json:"tags,omitempty"`
	CurrentVersion     int                   `json:"currentVersion,omitempty"`
	CreatedAt          time.Time             `json:"createdAt"`
	UpdatedAt          time.Time             `json:"updatedAt,omitempty"`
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
	Name          string    `json:"name,omitempty"`
	UnlockTime    time.Time `json:"unlockTime"`
	PublishAt     time.Time `json:"publishAt,omitempty"`
	IsUnlocked    bool      `json:"isUnlocked"`
	Published     bool      `json:"published,omitempty"`
	ChallengeIDs  []string  `json:"challengeIds,omitempty"`
	CreatedAt     time.Time `json:"createdAt"`
}

type CompetitionAnnouncement struct {
	ID            string     `json:"id"`
	CompetitionID string     `json:"competitionId"`
	Title         string     `json:"title"`
	Content       string     `json:"content,omitempty"`
	Message       string     `json:"message,omitempty"`
	Type          string     `json:"type,omitempty"` // toast | alert | background
	IsUrgent      bool       `json:"isUrgent"`
	ScheduledAt   *time.Time `json:"scheduledAt,omitempty"`
	CreatedAt     time.Time  `json:"createdAt"`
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

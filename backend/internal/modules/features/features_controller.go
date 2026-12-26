package features

import "github.com/gofiber/fiber/v2"

type FeatureToggles struct {
	SiteWide           bool `json:"site_wide"`
	Competitions       bool `json:"competitions"`
	Challenges         bool `json:"challenges"`
	LearningPaths      bool `json:"learning_paths"`
	Writeups           bool `json:"writeups"`
	Dashboard          bool `json:"dashboard"`
	Teams              bool `json:"teams"`
	SecureCoding       bool `json:"secure_coding"`
	SkillGap           bool `json:"skill_gap"`
	ChallengeInstances bool `json:"challenge_instances"`
	ChallengeSolves    bool `json:"challenge_solves"`
	TeamInvites        bool `json:"team_invites"`
	TeamManagement     bool `json:"team_management"`
	TeamScoreboard     bool `json:"team_scoreboard"`
	Notepad            bool `json:"notepad"`
	ProfileHeatmap     bool `json:"profile_heatmap"`
}

type MaintenanceConfig struct {
	Enabled          bool            `json:"enabled"`
	Template         string          `json:"template"`
	CustomTitle      string          `json:"customTitle"`
	CustomMessage    string          `json:"customMessage"`
	EstimatedEndTime string          `json:"estimatedEndTime"`
	DisabledPages    map[string]bool `json:"disabledPages,omitempty"`
}

type FeatureStatePayload struct {
	Features          FeatureToggles    `json:"features"`
	MaintenanceConfig MaintenanceConfig `json:"maintenanceConfig"`
}

var defaultState = FeatureStatePayload{
	Features: FeatureToggles{
		SiteWide:           true,
		Competitions:       true,
		Challenges:         true,
		LearningPaths:      true,
		Writeups:           true,
		Dashboard:          true,
		Teams:              true,
		SecureCoding:       true,
		SkillGap:           true,
		ChallengeInstances: false,
		ChallengeSolves:    false,
		TeamInvites:        false,
		TeamManagement:     false,
		TeamScoreboard:     false,
		Notepad:            false,
		ProfileHeatmap:     false,
	},
	MaintenanceConfig: MaintenanceConfig{
		Enabled:       false,
		Template:      "tactical",
		CustomTitle:   "The Site/Page is Under Construction",
		CustomMessage: "Our engineering team is carrying out scheduled upgrades to platform infrastructure. Access will be restored shortly.",
	},
}

// @Summary      List Platform Features
// @Tags         content
// @Produce      json
// @Success      200 {object} map[string]interface{} "Success response"
// @Router       /features [get]
func GetFeatures(c *fiber.Ctx) error {
	return c.JSON(defaultState)
}

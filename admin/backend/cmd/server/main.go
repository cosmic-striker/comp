package main

import (
	"context"
	"fmt"
	"log"
	"os"
	"os/signal"
	"syscall"
	"time"

	_ "github.com/ExoQuest/exoquest-competition-config-backend-go/docs"
	"github.com/ExoQuest/exoquest-competition-config-backend-go/internal/config"
	"github.com/ExoQuest/exoquest-competition-config-backend-go/internal/database"
	"github.com/ExoQuest/exoquest-competition-config-backend-go/internal/middleware"
	adminmod "github.com/ExoQuest/exoquest-competition-config-backend-go/internal/modules/admin"
	"github.com/ExoQuest/exoquest-competition-config-backend-go/internal/modules/warden"
	"github.com/gofiber/fiber/v2"
	"github.com/gofiber/fiber/v2/middleware/logger"
	"github.com/gofiber/fiber/v2/middleware/recover"
	"github.com/gofiber/swagger"
)

// @title                      ExoQuest Competition Config & Admin API
// @version                    1.0
// @description                REST API documentation for the ExoQuest Competition Warden and Platform Admin services.
// @host                       localhost:5006
// @BasePath                   /api
// @schemes                    http https
//
// @securityDefinitions.apikey BearerAuth
// @in                         header
// @name                       Authorization
// @description                Type "Bearer" followed by a space and your JWT token.

func main() {
	cfg := config.LoadConfig()

	// Connect PostgreSQL Database (CompPool)
	_, err := database.ConnectPostgres(cfg)
	if err != nil {
		log.Fatalf("[Config-Backend] Failed to connect to PostgreSQL: %v", err)
	}
	defer database.ClosePostgres()

	// Create the first platform administrator when none exists (env-bootstrapped).
	if err := adminmod.BootstrapPlatformAdmin(cfg); err != nil {
		log.Fatalf("[Config-Backend] Platform admin bootstrap failed: %v", err)
	}

	// Connect Redis for caching
	database.ConnectRedis(cfg)

	// Initialize Fiber App
	app := fiber.New(fiber.Config{
		AppName:               "ExoQuest Competition Config & Warden Service v1.0",
		DisableStartupMessage: false,
		BodyLimit:             20 * 1024 * 1024, // 20MB file upload limit
	})

	// Middlewares
	app.Use(recover.New())
	app.Use(logger.New(logger.Config{
		Format: "[${time}] ${status} - ${latency} ${method} ${path}\n",
	}))
	app.Use(middleware.CorsMiddleware(cfg))
	app.Use(middleware.SecurityHeaders())

	// Health check endpoint
	app.Get("/health", func(c *fiber.Ctx) error {
		dbStatus := "disconnected"
		if database.CompPool != nil {
			ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
			defer cancel()
			if err := database.CompPool.Ping(ctx); err == nil {
				dbStatus = "connected"
			}
		}

		redisStatus := "disabled"
		if database.RedisClient != nil {
			ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
			defer cancel()
			if err := database.RedisClient.Ping(ctx).Err(); err == nil {
				redisStatus = "connected"
			} else {
				redisStatus = "disconnected"
			}
		}

		return c.Status(fiber.StatusOK).JSON(fiber.Map{
			"status":      "ok",
			"service":     "exoquest-competition-config-backend",
			"timestamp":   time.Now().UTC().Format(time.RFC3339),
			"database":    dbStatus,
			"redis":       redisStatus,
			"port":        cfg.Port,
			"environment": cfg.NodeEnv,
		})
	})

	// Swagger UI
	app.Get("/swagger/*", swagger.HandlerDefault)

	// API Root Group
	api := app.Group("/api")

	// ─── Platform administrator API (Admin panel backend forwards the admin's own token) ───
	// Platform administrator authentication (public login/logout, protected me).
	api.Post("/admin/login", adminmod.AdminLogin)
	api.Post("/admin/logout", adminmod.AdminLogout)
	api.Get("/admin/me", middleware.AdminRequired, adminmod.AdminMe)

	adminAPI := api.Group("/admin", middleware.AdminRequired)
	adminAPI.Get("/competitions", adminmod.ListCompetitions)
	adminAPI.Post("/competitions", adminmod.CreateCompetition)
	adminAPI.Put("/competitions/:id", adminmod.UpdateCompetition)
	adminAPI.Patch("/competitions/:id", adminmod.UpdateCompetition)
	adminAPI.Delete("/competitions/:id", adminmod.DeleteCompetition)
	adminAPI.Post("/competitions/:id/approve", adminmod.ApproveCompetition)
	adminAPI.Post("/competitions/:id/reject", adminmod.RejectCompetition)
	adminAPI.Post("/competitions/:id/request-changes", adminmod.RequestCompetitionChanges)
	adminAPI.Post("/competitions/:id/confirm-payment", adminmod.ConfirmHostPayment)
	adminAPI.Post("/competitions/:id/host-event", adminmod.HostEvent)
	adminAPI.Get("/host-settings", adminmod.GetHostSettings)
	adminAPI.Post("/host-features", adminmod.CreateHostFeature)
	adminAPI.Put("/host-features/:id", adminmod.UpdateHostFeature)
	adminAPI.Post("/host-plans", adminmod.CreateHostPlan)
	adminAPI.Put("/host-plans/:id", adminmod.UpdateHostPlan)
	adminAPI.Put("/host-payment-settings", adminmod.UpdateHostPaymentSettings)
	adminAPI.Post("/host-payment-qr", adminmod.UploadHostPaymentQR)
	adminAPI.Get("/host-payment-qr", adminmod.GetAdminHostPaymentQR)
	adminAPI.Get("/competitions-cms", adminmod.GetCompetitionCms)
	adminAPI.Put("/competitions-cms", adminmod.UpdateCompetitionCms)

	// ─── Competition Creation & Hosting Requests ─────────────────────────
	compRoutes := api.Group("/competitions")
	compRoutes.Post("/request", warden.SubmitHostRequest)
	compRoutes.Get("/subdomain-check/:slug", warden.SubdomainCheck)
	compRoutes.Post("/resend-verification", warden.ResendCompetitionVerification)
	compRoutes.Post("/verify-email-token", warden.VerifyCompetitionEmailToken)
	compRoutes.Get("/verify-email-token", warden.VerifyCompetitionEmailToken)

	// ─── Competition Organizer & Staff Auth ──────────────────────────────
	compRoutes.Post("/organizer/login", warden.OrganizerLogin)
	compRoutes.Post("/organizer/logout", warden.OrganizerLogout)
	compRoutes.Get("/organizer/logout", warden.OrganizerLogout)
	compRoutes.Post("/organizer/verify-token", warden.VerifyOrganizerToken)
	compRoutes.Get("/organizer/verify-token", warden.VerifyOrganizerToken)
	compRoutes.Get("/organizer/me", middleware.ApprovedAuthRequired, warden.GetOrganizerMe)
	compRoutes.Post("/organizer/change-credentials", middleware.ApprovedAuthRequired, warden.ChangeOrganizerCredentials)
	compRoutes.Get("/:id/wardens", middleware.ApprovedAuthRequired, warden.ListCompetitionWardens)
	compRoutes.Post("/:id/wardens", middleware.ApprovedAuthRequired, warden.CreateCompetitionWarden)
	compRoutes.Delete("/:id/wardens/:wardenId", middleware.ApprovedAuthRequired, warden.DeleteCompetitionWarden)

	// ─── Competition Issues (Public / Moderator Reporting) ───────────────
	compRoutes.Post("/:id/issues", middleware.ApprovedAuthRequired, warden.ReportIssue)
	compRoutes.Get("/:id/issues", middleware.ApprovedAuthRequired, warden.GetCompetitionIssues)

	// ─── Challenge Handouts / Attachment Uploads ──────────────────────────
	api.Post("/warden/upload-attachment", middleware.ApprovedAuthRequired, warden.UploadChallengeAttachment)
	api.Get("/uploads/:competitionId/:filename", middleware.ApprovedAuthRequired, warden.GetChallengeAttachment)

	// ─── Warden & Competition Configuration Endpoints ───────────────────
	wardenRoutes := api.Group("/warden")
	wardenRoutes.Get("/subdomain-check/:slug", warden.SubdomainCheck)
	wardenRoutes.Post("/competitions", middleware.ApprovedAuthRequired, warden.CreateCompetition)
	wardenRoutes.Get("/my-competitions", middleware.ApprovedAuthRequired, warden.GetMyCompetitions)
	wardenRoutes.Get("/competitions/:id", middleware.ApprovedAuthRequired, warden.GetCompetition)
	wardenRoutes.Patch("/competitions/:id", middleware.ApprovedAuthRequired, warden.PatchCompetition)
	wardenRoutes.Get("/competitions/:id/challenges", middleware.ApprovedAuthRequired, warden.GetChallenges)
	wardenRoutes.Post("/competitions/:id/challenges", middleware.ApprovedAuthRequired, warden.CreateChallenge)
	wardenRoutes.Patch("/competitions/:id/challenges/:challengeId", middleware.ApprovedAuthRequired, warden.PatchChallenge)
	wardenRoutes.Delete("/competitions/:id/challenges/:challengeId", middleware.ApprovedAuthRequired, warden.DeleteChallenge)
	wardenRoutes.Get("/competitions/:id/waves", middleware.ApprovedAuthRequired, warden.GetWaves)
	wardenRoutes.Post("/competitions/:id/waves", middleware.ApprovedAuthRequired, warden.CreateWave)
	wardenRoutes.Delete("/competitions/:id/waves/:waveId", middleware.ApprovedAuthRequired, warden.DeleteWave)
	wardenRoutes.Post("/competitions/:id/waves/:waveId/release", middleware.ApprovedAuthRequired, warden.ReleaseWaveNow)
	wardenRoutes.Get("/competitions/:id/announcements", middleware.ApprovedAuthRequired, warden.GetAnnouncements)
	wardenRoutes.Post("/competitions/:id/announcements", middleware.ApprovedAuthRequired, warden.CreateAnnouncement)
	wardenRoutes.Get("/competitions/:id/anti-cheat", middleware.ApprovedAuthRequired, warden.GetAntiCheat)
	wardenRoutes.Get("/competitions/:id/staff", middleware.ApprovedAuthRequired, warden.GetCompetitionStaff)
	wardenRoutes.Post("/competitions/:id/staff", middleware.ApprovedAuthRequired, warden.AddCompetitionStaff)
	wardenRoutes.Delete("/competitions/:id/staff/:staffId", middleware.ApprovedAuthRequired, warden.RemoveCompetitionStaff)
	wardenRoutes.Get("/competitions/:id/export", middleware.ApprovedAuthRequired, warden.ExportCompetitionData)
	wardenRoutes.Get("/competitions/:id/issues", middleware.ApprovedAuthRequired, warden.GetCompetitionIssues)
	wardenRoutes.Patch("/competitions/:id/issues/:issueId", middleware.ApprovedAuthRequired, warden.UpdateCompetitionIssue)

	// ─── Media & Challenge File Upload Endpoints ──────────────────────────
	wardenRoutes.Post("/uploads/favicon", middleware.ApprovedAuthRequired, warden.UploadFavicon)
	wardenRoutes.Get("/media/:filename", middleware.ApprovedAuthRequired, warden.GetMedia)
	wardenRoutes.Get("/attachments/:filename", middleware.ApprovedAuthRequired, warden.GetAttachment)

	challengeUploadRoutes := api.Group("/challenges")
	challengeUploadRoutes.Post("/upload-docker-tar", middleware.ApprovedAuthRequired, warden.UploadDockerTar)
	challengeUploadRoutes.Delete("/upload-docker-tar/:uploadId", middleware.ApprovedAuthRequired, warden.DeleteDockerTar)
	challengeUploadRoutes.Post("/upload-attachment", middleware.ApprovedAuthRequired, warden.UploadAttachment)

	// Graceful shutdown
	sigChan := make(chan os.Signal, 1)
	signal.Notify(sigChan, os.Interrupt, syscall.SIGTERM)

	go func() {
		<-sigChan
		log.Println("[Config-Backend] Gracefully shutting down...")
		_ = app.Shutdown()
	}()

	// Launch background wave scheduler
	warden.StartWaveScheduler()

	addr := fmt.Sprintf(":%s", cfg.Port)
	log.Printf("[Config-Backend] ExoQuest Competition Config service listening on %s (Environment: %s)", addr, cfg.NodeEnv)
	if err := app.Listen(addr); err != nil {
		log.Printf("[Config-Backend] Server error: %v", err)
	}
}

package main

import (
	"context"
	"fmt"
	"log"
	"os"
	"os/signal"
	"syscall"
	"time"

	_ "github.com/ExoQuest/exoquest-competition-backend-go/docs"
	"github.com/ExoQuest/exoquest-competition-backend-go/internal/config"
	"github.com/ExoQuest/exoquest-competition-backend-go/internal/database"
	"github.com/ExoQuest/exoquest-competition-backend-go/internal/middleware"
	"github.com/ExoQuest/exoquest-competition-backend-go/internal/modules/auth"
	"github.com/ExoQuest/exoquest-competition-backend-go/internal/modules/competitions"
	"github.com/ExoQuest/exoquest-competition-backend-go/internal/modules/features"
	"github.com/ExoQuest/exoquest-competition-backend-go/internal/modules/notifications"
	"github.com/ExoQuest/exoquest-competition-backend-go/internal/modules/teams"
	ws "github.com/ExoQuest/exoquest-competition-backend-go/internal/websocket"
	"github.com/gofiber/fiber/v2"
	"github.com/gofiber/fiber/v2/middleware/logger"
	"github.com/gofiber/fiber/v2/middleware/recover"
	"github.com/gofiber/swagger"
	"github.com/gofiber/websocket/v2"
)

// @title                      ExoQuest Competition Arena API
// @version                    1.0
// @description                REST API documentation for the ExoQuest Competition Arena.
// @host                       localhost:5002
// @BasePath                   /api
// @schemes                    http https
//
// @securityDefinitions.apikey BearerAuth
// @in                         header
// @name                       Authorization
// @description                Type "Bearer" followed by a space and your JWT token.

func main() {
	cfg := config.LoadConfig()

	// 1. Primary Relational PostgreSQL Connection
	if err := database.ConnectPostgres(); err != nil {
		log.Fatalf("[Competition-Server] Failed to connect to PostgreSQL: %v", err)
	}
	defer database.ClosePostgres()

	// 2. Connect Redis for caching & pub/sub
	database.ConnectRedis(cfg)

	// 3. Initialize Real-time WebSocket Hub
	wsHub := ws.GlobalHub
	hubCtx, cancelHub := context.WithCancel(context.Background())
	defer cancelHub()
	go wsHub.RunRoomEventSubscriber(hubCtx)

	// 4. Initialize Fiber App
	app := fiber.New(fiber.Config{
		AppName:               "ExoQuest Competition Microservice v1.0",
		DisableStartupMessage: false,
		BodyLimit:             15 * 1024 * 1024, // 15MB upload limit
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
		pgStatus := "disconnected"
		if database.CompPool != nil {
			ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
			defer cancel()
			if err := database.CompPool.Ping(ctx); err == nil {
				pgStatus = "connected"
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
			"service":     "exoquest-competition-backend",
			"timestamp":   time.Now().UTC().Format(time.RFC3339),
			"database":    pgStatus,
			"postgres":    pgStatus,
			"redis":       redisStatus,
			"port":        cfg.Port,
			"environment": cfg.NodeEnv,
		})
	})

	// Swagger UI
	app.Get("/swagger/*", swagger.HandlerDefault)

	// WebSocket upgrades
	app.Use("/ws", middleware.WebSocketOriginMiddleware(cfg.CorsOrigin, cfg.NodeEnv))
	app.Get("/ws", middleware.AuthRequired, websocket.New(wsHub.HandleWebSocket))

	// API Root Group
	api := app.Group("/api")

	// Public competitions-homepage CMS content (admins edit it via the Config service)
	api.Get("/competitions-cms/homepage", competitions.GetHomepageCMS)
	api.Get("/features", features.GetFeatures)

	// Participant notifications
	notificationRoutes := api.Group("/notifications", middleware.AuthRequired)
	notificationRoutes.Get("/", notifications.ListNotifications)
	notificationRoutes.Get("/unread-count", notifications.GetUnreadCount)
	notificationRoutes.Patch("/read-all", notifications.MarkAllNotificationsRead)
	notificationRoutes.Patch("/:id/read", notifications.MarkNotificationRead)

	// Participant authentication, sessions, OAuth and legacy aliases
	authRepo := auth.NewRepository()
	authHandler := auth.NewHandler(authRepo)
	authHandler.RegisterRoutes(app)
	middleware.SetSessionValidator(auth.NewSessionValidator(authRepo))
	janitorCtx, cancelJanitor := context.WithCancel(context.Background())
	defer cancelJanitor()
	go auth.NewJanitor(authRepo, time.Hour)(janitorCtx)

	// â”€â”€â”€ Competitions Public & Player Endpoints â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
	compRoutes := api.Group("/competitions")
	compRoutes.Post("/request", competitions.SubmitHostRequest)
	compRoutes.Get("/subdomain-check/:slug", competitions.SubdomainCheck)
	api.Get("/warden/subdomain-check/:slug", competitions.SubdomainCheck)
	compRoutes.Post("/verify-email-token", competitions.VerifyCompetitionEmailToken)
	compRoutes.Get("/verify-email-token", competitions.VerifyCompetitionEmailToken)
	compRoutes.Post("/resend-verification", competitions.ResendCompetitionVerification)
	compRoutes.Get("/host/pricing", competitions.GetHostPricing)
	compRoutes.Get("/host/requests/:id", competitions.GetHostRequestStatus)
	compRoutes.Post("/host/requests/:id/payment-submitted", competitions.SubmitHostPayment)
	compRoutes.Get("/host/requests/:id/payment-qr", competitions.GetHostPaymentQR)
	compRoutes.Get("/", competitions.GetCompetitions)
	compRoutes.Get("/:id", middleware.OptionalAuth, competitions.GetCompetitionByID)
	compRoutes.Get("/:id/scoreboard", competitions.GetScoreboard)
	compRoutes.Post("/:id/register", middleware.AuthRequired, competitions.RegisterCompetition)
	compRoutes.Post("/:id/register-team", middleware.AuthRequired, competitions.RegisterCompetitionTeam)
	compRoutes.Post("/:id/submit", middleware.AuthRequired, competitions.SubmitCompetitionFlag)
	compRoutes.Get("/:id/participants", competitions.GetCompetitionParticipants)
	compRoutes.Get("/:id/teams", middleware.AuthRequired, competitions.GetCompetitionTeams)
	compRoutes.Get("/:id/teams/my", middleware.AuthRequired, competitions.GetMyCompetitionTeam)
	compRoutes.Post("/:id/teams", middleware.AuthRequired, teams.CreateCompetitionTeam)
	compRoutes.Post("/:id/teams/join", middleware.AuthRequired, teams.JoinCompetitionTeam)
	compRoutes.Post("/:id/teams/my/leave", middleware.AuthRequired, teams.LeaveMyCompetitionTeam)
	compRoutes.Post("/:id/teams/:teamId/leave", middleware.AuthRequired, teams.LeaveCompetitionTeam)

	// â”€â”€â”€ Competition Organizer & Warden Endpoints (CTFd-Style Auth) â”€â”€â”€â”€â”€
	compRoutes.Post("/organizer/login", competitions.OrganizerLogin)
	compRoutes.Post("/organizer/logout", competitions.OrganizerLogout)
	compRoutes.Get("/organizer/logout", competitions.OrganizerLogout)
	compRoutes.Post("/organizer/verify-token", competitions.VerifyOrganizerToken)
	compRoutes.Get("/organizer/verify-token", competitions.VerifyOrganizerToken)
	compRoutes.Get("/organizer/me", middleware.AuthRequired, competitions.GetOrganizerMe)
	compRoutes.Get("/:id/wardens", middleware.AuthRequired, competitions.ListCompetitionWardens)
	compRoutes.Post("/:id/wardens", middleware.AuthRequired, competitions.CreateCompetitionWarden)
	compRoutes.Delete("/:id/wardens/:wardenId", middleware.AuthRequired, competitions.DeleteCompetitionWarden)

	// â”€â”€â”€ Competition Issues & Moderator Reports â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
	compRoutes.Post("/:id/issues", middleware.OptionalAuth, competitions.ReportIssue)
	compRoutes.Get("/:id/issues", middleware.OptionalAuth, competitions.GetCompetitionIssues)
	compRoutes.Patch("/:id/issues/:issueId", middleware.AuthRequired, competitions.UpdateCompetitionIssue)

	// â”€â”€â”€ Squads / Teams Endpoints â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
	teamRoutes := api.Group("/teams", middleware.AuthRequired)
	teamRoutes.Get("/my", teams.GetMyTeam)
	teamRoutes.Get("/my/:competitionId", teams.GetMyTeam)
	teamRoutes.Get("/", teams.GetTeams)
	teamRoutes.Get("/:id", teams.GetTeamByID)
	teamRoutes.Post("/", teams.CreateTeam)
	teamRoutes.Post("/join-by-credentials", teams.JoinByCredentials)
	teamRoutes.Post("/:id/leave", teams.LeaveTeam)

	// Graceful shutdown
	sigChan := make(chan os.Signal, 1)
	signal.Notify(sigChan, os.Interrupt, syscall.SIGTERM)

	go func() {
		<-sigChan
		log.Println("[Competition-Server] Gracefully shutting down...")
		_ = app.Shutdown()
	}()

	addr := fmt.Sprintf(":%s", cfg.Port)
	log.Printf("[Competition-Server] ExoQuest Competition microservice listening on %s (Environment: %s)", addr, cfg.NodeEnv)
	if err := app.Listen(addr); err != nil {
		log.Printf("[Competition-Server] Server error: %v", err)
	}
}

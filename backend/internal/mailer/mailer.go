package mailer

import (
	"bytes"
	"fmt"
	"html/template"
	"log"
	"mime"
	"net/smtp"
	"net/url"
	"os"
	"strconv"
	"strings"

	"github.com/ExoQuest/exoquest-competition-backend-go/internal/config"
	"github.com/ExoQuest/exoquest-competition-backend-go/internal/models"
)

type MailConfig struct {
	Host     string
	Port     int
	Username string
	Password string
	From     string
}

func getMailConfig() *MailConfig {
	cfg := config.AppConfig

	host, user, pass, from := "", "", "", ""
	port := 587

	if cfg != nil {
		host = cfg.SMTPHost
		user = cfg.SMTPUser
		pass = cfg.SMTPPass
		from = cfg.EmailFrom

		if p, err := strconv.Atoi(cfg.SMTPPort); err == nil && p > 0 {
			port = p
		}
	}

	if host == "" {
		host = os.Getenv("SMTP_HOST")
	}
	if host == "" {
		host = "smtp.gmail.com"
	}
	if user == "" {
		user = os.Getenv("SMTP_USER")
	}
	if pass == "" {
		pass = os.Getenv("SMTP_PASS")
	}
	if from == "" {
		from = os.Getenv("EMAIL_FROM")
	}
	if from == "" {
		from = user
	}

	return &MailConfig{
		Host:     host,
		Port:     port,
		Username: user,
		Password: pass,
		From:     from,
	}
}

// SendEmail sends an HTML email through the configured SMTP server.
func SendEmail(to, subject, htmlBody string) error {
	cfg := getMailConfig()
	if cfg.Username == "" || cfg.Password == "" || cfg.From == "" {
		log.Printf("[MAILER NOTICE] SMTP credentials incomplete, simulating email to %s: %s", to, subject)
		return nil
	}

	addr := fmt.Sprintf("%s:%d", cfg.Host, cfg.Port)
	auth := smtp.PlainAuth("", cfg.Username, cfg.Password, cfg.Host)

	message := strings.Join([]string{
		fmt.Sprintf("From: ExoQuest Security <%s>", cfg.From),
		fmt.Sprintf("To: %s", to),
		fmt.Sprintf("Subject: %s", mime.QEncoding.Encode("UTF-8", subject)),
		"MIME-Version: 1.0",
		"Content-Type: text/html; charset=UTF-8",
		"Content-Transfer-Encoding: 8bit",
		"",
		htmlBody,
	}, "\r\n")

	if err := smtp.SendMail(addr, auth, cfg.From, []string{to}, []byte(message)); err != nil {
		log.Printf("[MAILER ERROR] Failed sending email to %s: %v", to, err)
		return err
	}

	log.Printf("[MAILER SUCCESS] Email sent to %s: %s", to, subject)
	return nil
}

// SendEmailAsync sends an email in a background goroutine.
func SendEmailAsync(to, subject, htmlBody string) {
	go func() {
		if err := SendEmail(to, subject, htmlBody); err != nil {
			log.Printf("[MAILER ERROR] Async delivery failed: %v", err)
		}
	}()
}

// renderEmail wraps the message in a clean, professional corporate layout
func renderEmail(body string) string {
	return `<!doctype html>
<html lang="en">
<head>
	<meta charset="utf-8">
	<meta name="viewport" content="width=device-width, initial-scale=1">
	<title>ExoQuest</title>
</head>
<body style="margin: 0; padding: 32px 16px; background-color: #f8fafc; color: #1e293b; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; font-size: 14px; line-height: 1.6;">
	<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
		<tr>
			<td align="center">
				<div style="max-width: 580px; width: 100%; background-color: #ffffff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 36px 32px; box-shadow: 0 4px 12px rgba(0, 0, 0, 0.03); text-align: left;">
					<!-- Brand Header -->
					<div style="border-bottom: 1px solid #edf2f7; padding-bottom: 20px; margin-bottom: 28px;">
						<table width="100%" cellspacing="0" cellpadding="0" border="0">
							<tr>
								<td>
									<span style="font-size: 20px; font-weight: 800; letter-spacing: 0.5px; color: #0284c7; text-transform: uppercase;">ExoQuest</span>
									<span style="display: block; font-size: 11px; font-weight: 600; color: #64748b; letter-spacing: 1px; text-transform: uppercase; margin-top: 2px;">Cyber Arena Infrastructure</span>
								</td>
							</tr>
						</table>
					</div>

					<!-- Body Content -->
					` + body + `

					<!-- Professional Footer -->
					<div style="border-top: 1px solid #edf2f7; margin-top: 36px; padding-top: 20px; color: #64748b; font-size: 12px; line-height: 1.5;">
						<p style="margin: 0 0 6px 0;">This is an automated message from <strong>ExoQuest Cyber Competitions Platform</strong>.</p>
						<p style="margin: 0; color: #94a3b8;">Chennai Institute of Technology &bull; exploitx@citchennai.net &bull; Automated Deployment System</p>
					</div>
				</div>
			</td>
		</tr>
	</table>
</body>
</html>`
}

func executeTemplate(source string, data any) (string, error) {
	tmpl, err := template.New("email").Parse(source)
	if err != nil {
		return "", err
	}

	var output bytes.Buffer
	if err := tmpl.Execute(&output, data); err != nil {
		return "", err
	}

	return renderEmail(output.String()), nil
}

type verificationEmailData struct {
	OrganizerName string
	Title         string
	VerifyURL     string
	Plan          string
	Slug          string
	StartTime     string
	EndTime       string
	Format        string
}

type adminAlertData struct {
	Title          string
	Plan           string
	Slug           string
	OrganizerName  string
	OrganizerEmail string
	Organization   string
	ReviewURL      string
}

type approvedEmailData struct {
	Title     string
	WardenURL string
	PublicURL string
	Slug      string
}

const verificationEmailTemplate = `
<h2 style="font-size: 18px; font-weight: 700; color: #0f172a; margin: 0 0 16px 0;">Verify Your Tournament Application</h2>

<p style="margin: 0 0 14px 0; color: #334155; font-size: 14px;">Hello <strong>{{.OrganizerName}}</strong>,</p>

<p style="margin: 0 0 20px 0; color: #334155; font-size: 14px;">
	Thank you for submitting a competition deployment application for <strong>{{.Title}}</strong> on ExoQuest. To authenticate your request and forward your application to the administrator review queue, please verify your email address:
</p>

<!-- Call to Action Button -->
<div style="margin: 24px 0; text-align: left;">
	<a href="{{.VerifyURL}}" style="display: inline-block; background-color: #0284c7; color: #ffffff; padding: 13px 28px; border-radius: 8px; text-decoration: none; font-weight: 700; font-size: 14px; letter-spacing: 0.3px; box-shadow: 0 2px 8px rgba(2, 132, 199, 0.25);">Verify Email Address &rarr;</a>
</div>

<!-- Specification Card -->
<div style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 18px 20px; margin: 24px 0;">
	<div style="font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.5px; color: #475569; margin-bottom: 12px;">Application Details</div>
	<table style="width: 100%; border-collapse: collapse; font-size: 13px;">
		<tr>
			<td style="padding: 6px 0; color: #64748b; width: 38%;">Competition:</td>
			<td style="padding: 6px 0; color: #0f172a; font-weight: 600;">{{.Title}}</td>
		</tr>
		<tr>
			<td style="padding: 6px 0; color: #64748b;">Hosting Plan:</td>
			<td style="padding: 6px 0; color: #0284c7; font-weight: 700;">{{.Plan}} PLAN</td>
		</tr>
		<tr>
			<td style="padding: 6px 0; color: #64748b;">Target Subdomain:</td>
			<td style="padding: 6px 0; color: #0f172a; font-family: monospace;">{{.Slug}}.exoquest.dev</td>
		</tr>
		<tr>
			<td style="padding: 6px 0; color: #64748b;">Scheduled Timeline:</td>
			<td style="padding: 6px 0; color: #0f172a;">{{.StartTime}} &ndash; {{.EndTime}}</td>
		</tr>
		<tr>
			<td style="padding: 6px 0; color: #64748b;">Participation Format:</td>
			<td style="padding: 6px 0; color: #0f172a; font-weight: 600;">{{.Format}}</td>
		</tr>
	</table>
</div>

<!-- Guidance Notice -->
<div style="border-left: 3px solid #0284c7; background-color: #f0f9ff; padding: 14px 18px; border-radius: 0 8px 8px 0; margin: 24px 0; font-size: 13px; color: #0369a1; line-height: 1.5;">
	<strong>Next Steps:</strong> Once verified, your request enters the Administrator Review Queue. Upon approval, your credentials will be generated and dispatched with direct access to your <strong>Organizer Command Center</strong> for this competition.
</div>

<p style="margin: 20px 0 6px 0; color: #64748b; font-size: 12px;">If the button above does not open, copy and paste this URL into your browser:</p>
<p style="margin: 0 0 20px 0; word-break: break-all; font-size: 12px;"><a href="{{.VerifyURL}}" style="color: #0284c7;">{{.VerifyURL}}</a></p>

<p style="margin: 0; color: #94a3b8; font-size: 11px;">Note: This verification link is valid for 24 hours.</p>
`

const adminAlertTemplate = `
<h2 style="font-size: 18px; font-weight: 700; color: #0f172a; margin: 0 0 16px 0;">New Verified Tournament Application</h2>

<p style="margin: 0 0 14px 0; color: #334155; font-size: 14px;">Hello Administrator,</p>

<p style="margin: 0 0 20px 0; color: #334155; font-size: 14px;">
	A tournament hosting request has completed email verification and is waiting in the review queue:
</p>

<div style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 18px 20px; margin: 20px 0;">
	<table style="width: 100%; border-collapse: collapse; font-size: 13px;">
		<tr>
			<td style="padding: 6px 0; color: #64748b; width: 38%;">Competition:</td>
			<td style="padding: 6px 0; color: #0f172a; font-weight: 600;">{{.Title}}</td>
		</tr>
		<tr>
			<td style="padding: 6px 0; color: #64748b;">Hosting Tier:</td>
			<td style="padding: 6px 0; color: #0284c7; font-weight: 700;">{{.Plan}}</td>
		</tr>
		<tr>
			<td style="padding: 6px 0; color: #64748b;">Subdomain Slug:</td>
			<td style="padding: 6px 0; color: #0f172a; font-family: monospace;">{{.Slug}}</td>
		</tr>
		<tr>
			<td style="padding: 6px 0; color: #64748b;">Organizer:</td>
			<td style="padding: 6px 0; color: #0f172a;">{{.OrganizerName}} ({{.OrganizerEmail}})</td>
		</tr>
		<tr>
			<td style="padding: 6px 0; color: #64748b;">Organization:</td>
			<td style="padding: 6px 0; color: #0f172a;">{{.Organization}}</td>
		</tr>
	</table>
</div>

<div style="margin: 24px 0;">
	<a href="{{.ReviewURL}}" style="display: inline-block; background-color: #0f172a; color: #ffffff; padding: 12px 24px; border-radius: 8px; text-decoration: none; font-weight: 600; font-size: 14px;">Open Admin Review Console &rarr;</a>
</div>

<p style="margin: 0; color: #64748b; font-size: 12px;">Please review the container quota allocations and approve or reject the request.</p>
`

const approvedEmailTemplate = `
<h2 style="font-size: 18px; font-weight: 700; color: #0f172a; margin: 0 0 16px 0;">Your Competition has been Approved!</h2>

<p style="margin: 0 0 14px 0; color: #334155; font-size: 14px;">Hello,</p>

<p style="margin: 0 0 20px 0; color: #334155; font-size: 14px;">
	Congratulations! Your tournament, <strong>{{.Title}}</strong>, has been reviewed and approved by the ExoQuest administrator team.
</p>

<p style="margin: 0 0 20px 0; color: #334155; font-size: 14px;">
	In the isolated competition registry, you have been assigned the <strong>Organizer</strong> role. You can now use your dedicated Organizer Command Center to manage your tournament, author challenges, schedule waves, broadcast live alerts, and provision co-wardens:
</p>

<!-- Action Button -->
<div style="margin: 24px 0;">
	<a href="{{.WardenURL}}" style="display: inline-block; background-color: #0284c7; color: #ffffff; padding: 13px 28px; border-radius: 8px; text-decoration: none; font-weight: 700; font-size: 14px; box-shadow: 0 2px 8px rgba(2, 132, 199, 0.25);">Open Organizer Console &rarr;</a>
</div>

<div style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 18px 20px; margin: 24px 0;">
	<div style="font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.5px; color: #475569; margin-bottom: 12px;">Provisioned Event Details</div>
	<table style="width: 100%; border-collapse: collapse; font-size: 13px;">
		<tr>
			<td style="padding: 6px 0; color: #64748b; width: 38%;">Competition:</td>
			<td style="padding: 6px 0; color: #0f172a; font-weight: 600;">{{.Title}}</td>
		</tr>
		<tr>
			<td style="padding: 6px 0; color: #64748b;">Public Event Arena:</td>
			<td style="padding: 6px 0;"><a href="{{.PublicURL}}" style="color: #0284c7; text-decoration: none;">{{.PublicURL}}</a></td>
		</tr>
		<tr>
			<td style="padding: 6px 0; color: #64748b;">Subdomain:</td>
			<td style="padding: 6px 0; color: #0f172a; font-family: monospace;">{{.Slug}}.exoquest.dev</td>
		</tr>
		<tr>
			<td style="padding: 6px 0; color: #64748b;">Assigned Role:</td>
			<td style="padding: 6px 0; color: #16a34a; font-weight: 700;">Competition Organizer</td>
		</tr>
	</table>
</div>

<div style="border-left: 3px solid #16a34a; background-color: #f0fdf4; padding: 12px 16px; border-radius: 0 8px 8px 0; font-size: 13px; color: #15803d; margin: 20px 0;">
	Your Organizer permissions are strictly scoped to this tournament and do not affect your standard platform profile.
</div>

<p style="margin: 20px 0 0 0; color: #64748b; font-size: 12px;">Regards,<br><strong>ExoQuest Engineering Team</strong></p>
`

const participantOTPEmailTemplate = `
<h2 style="font-size: 18px; font-weight: 700; color: #0f172a; margin: 0 0 16px 0;">Your ExoQuest verification code</h2>

<p style="margin: 0 0 14px 0; color: #334155; font-size: 14px;">Hello <strong>{{.Username}}</strong>,</p>

<p style="margin: 0 0 20px 0; color: #334155; font-size: 14px;">
	Use the code below to verify your email address and finish creating your Competition account:
</p>

<div style="margin: 24px 0; padding: 18px 20px; border-radius: 10px; background-color: #f0f9ff; border: 1px solid #bae6fd; text-align: center;">
	<span style="font-family: monospace; font-size: 32px; font-weight: 800; letter-spacing: 8px; color: #0369a1;">{{.Code}}</span>
</div>

<p style="margin: 0 0 14px 0; color: #334155; font-size: 14px;">
	This code is valid for 5 minutes. If you need another copy, use the resend option and the same code will be sent again.
</p>

<p style="margin: 0; color: #64748b; font-size: 12px;">
	If you did not create an ExoQuest Competition account, you can safely ignore this email.
</p>
`

type participantOTPEmailData struct {
	Username string
	Code     string
}

// SendParticipantOTPEmail delivers a participant registration OTP. In local
// development without SMTP credentials the code is logged so it can be tested.
func SendParticipantOTPEmail(to, username, code string) error {
	body, err := executeTemplate(participantOTPEmailTemplate, participantOTPEmailData{
		Username: username,
		Code:     code,
	})
	if err != nil {
		return err
	}

	cfg := config.AppConfig
	nodeEnv, smtpConfigured := "development", false
	if cfg != nil {
		if strings.TrimSpace(cfg.NodeEnv) != "" {
			nodeEnv = cfg.NodeEnv
		}
		smtpConfigured = cfg.SMTPUser != "" && cfg.SMTPPass != "" && cfg.EmailFrom != ""
	}
	if !smtpConfigured && !strings.EqualFold(strings.TrimSpace(nodeEnv), "production") {
		log.Printf("[MAILER NOTICE] Participant OTP for %s (%s): %s", to, username, code)
	}

	return SendEmail(to, "Your ExoQuest Competition verification code", body)
}

func competitionPublicURLs(slug string) (subdomainHost, subdomainURL, standardURL string) {
	mainURL := strings.TrimRight(os.Getenv("MAIN_SITE_URL"), "/")
	if mainURL == "" {
		mainURL = "http://localhost:3002"
	}
	standardURL = fmt.Sprintf("%s/competitions/%s", mainURL, slug)
	parsed, err := url.Parse(mainURL)
	if err != nil || parsed.Host == "" {
		subdomainHost = fmt.Sprintf("%s.localhost:3002", slug)
		subdomainURL = "http://" + subdomainHost
		return
	}
	hostname := parsed.Hostname()
	if hostname == "localhost" || hostname == "127.0.0.1" {
		hostname = "localhost"
	} else if strings.HasPrefix(hostname, "competitions.") {
		hostname = strings.TrimPrefix(hostname, "competitions.")
	}
	subdomainHost = fmt.Sprintf("%s.%s", slug, hostname)
	if port := parsed.Port(); port != "" {
		subdomainHost += ":" + port
	}
	subdomainURL = fmt.Sprintf("%s://%s", parsed.Scheme, subdomainHost)
	return
}

// SendCompetitionVerificationEmail sends the verification email to the organizer.
func SendCompetitionVerificationEmail(comp *models.Competition, token string) {
	if comp == nil || comp.OrganizerEmail == "" {
		return
	}

	mainURL := strings.TrimRight(os.Getenv("MAIN_SITE_URL"), "/")
	if mainURL == "" {
		mainURL = "http://localhost:3002"
	}
	verifyURL := fmt.Sprintf("%s/verify-competition-request?token=%s", mainURL, token)
	body, err := executeTemplate(verificationEmailTemplate, verificationEmailData{
		OrganizerName: comp.OrganizerName,
		Title:         comp.Title,
		VerifyURL:     verifyURL,
		Plan:          strings.ToUpper(comp.Plan),
		Slug:          comp.Slug,
		StartTime:     comp.StartTime.Format("Jan 02, 2006 15:04 MST"),
		EndTime:       comp.EndTime.Format("Jan 02, 2006 15:04 MST"),
		Format:        strings.ToUpper(comp.ParticipationType),
	})
	if err != nil {
		log.Printf("[MAILER ERROR] Could not render verification email: %v", err)
		return
	}

	subject := fmt.Sprintf("Verify your competition application: %s | ExoQuest", comp.Title)
	SendEmailAsync(comp.OrganizerEmail, subject, body)
}

// SendCompetitionVerifiedAdminAlert notifies administrators that an application awaits review.
func SendCompetitionVerifiedAdminAlert(comp *models.Competition) {
	if comp == nil {
		return
	}

	const adminEmail = "exploitx@citchennai.net"
	adminURL := strings.TrimRight(os.Getenv("ADMIN_URL"), "/")
	if adminURL == "" {
		adminURL = "http://localhost:3008"
	}
	reviewURL := adminURL + "/"

	body, err := executeTemplate(adminAlertTemplate, adminAlertData{
		Title:          comp.Title,
		Plan:           strings.ToUpper(comp.Plan),
		Slug:           comp.Slug,
		OrganizerName:  comp.OrganizerName,
		OrganizerEmail: comp.OrganizerEmail,
		Organization:   comp.Organization,
		ReviewURL:      reviewURL,
	})
	if err != nil {
		log.Printf("[MAILER ERROR] Could not render admin alert: %v", err)
		return
	}

	subject := fmt.Sprintf("Review required: %s (%s plan) | ExoQuest", comp.Title, strings.ToUpper(comp.Plan))
	SendEmailAsync(adminEmail, subject, body)
}

// SendCompetitionApprovedWardenNotification sends the approval confirmation to the organizer.
func SendCompetitionApprovedWardenNotification(comp *models.Competition, organizerEmail string) {
	if comp == nil {
		return
	}
	if organizerEmail == "" {
		organizerEmail = comp.OrganizerEmail
	}
	if organizerEmail == "" {
		organizerEmail = comp.WardenEmail
	}
	if organizerEmail == "" {
		return
	}

	isSubdomainPlan := strings.ToLower(comp.Plan) == "pro" || strings.ToLower(comp.Plan) == "enterprise"
	_, subdomainURL, standardURL := competitionPublicURLs(comp.Slug)
	publicURL := standardURL
	if isSubdomainPlan {
		publicURL = subdomainURL
	}
	organizerURL := strings.TrimRight(os.Getenv("ORGANIZER_PANEL_URL"), "/")
	if organizerURL == "" {
		organizerURL = "http://localhost:3006"
	}
	wardenURL := fmt.Sprintf("%s/organizer/%s", organizerURL, comp.Slug)

	body, err := executeTemplate(approvedEmailTemplate, approvedEmailData{
		Title:     comp.Title,
		WardenURL: wardenURL,
		PublicURL: publicURL,
		Slug:      comp.Slug,
	})
	if err != nil {
		log.Printf("[MAILER ERROR] Could not render approval email: %v", err)
		return
	}

	subject := fmt.Sprintf("Your competition is approved: %s | ExoQuest", comp.Title)
	SendEmailAsync(organizerEmail, subject, body)
}

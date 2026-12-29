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

	"github.com/ExoQuest/exoquest-competition-config-backend-go/internal/config"
	"github.com/ExoQuest/exoquest-competition-config-backend-go/internal/models"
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

// SendCompetitionRequestNotification alerts admins of a new competition submission
func SendCompetitionRequestNotification(comp *models.Competition) {
	SendCompetitionVerifiedAdminAlert(comp)
}

// SendCompetitionSubmissionConfirmation sends confirmation to organizer
func SendCompetitionSubmissionConfirmation(comp *models.Competition) {
	if comp == nil || comp.OrganizerEmail == "" {
		return
	}
	subject := fmt.Sprintf("Application Received: %s — ExoQuest Cyber Arena", comp.Title)
	body := fmt.Sprintf(`Hello %s,

Your competition hosting application for "%s" has been received and is currently under review by the Warden Security Team.

Slug: %s
Plan: %s

You will be notified once review completes.`, comp.OrganizerName, comp.Title, comp.Slug, strings.ToUpper(comp.Plan))
	SendEmailAsync(comp.OrganizerEmail, subject, renderEmail(body))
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

	mainURL := os.Getenv("MAIN_SITE_URL")
	if mainURL == "" {
		mainURL = os.Getenv("ARENA_FRONTEND_URL")
	}
	if mainURL == "" {
		mainURL = "http://localhost:3002"
	}
	verifyURL := fmt.Sprintf("%s/verify-competition-request?token=%s", strings.TrimRight(mainURL, "/"), token)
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
	configURL := os.Getenv("ORGANIZER_PANEL_URL")
	if configURL == "" {
		configURL = os.Getenv("CONFIG_PAGE_URL")
	}
	if configURL == "" {
		configURL = os.Getenv("APP_URL")
	}
	if configURL == "" {
		configURL = "http://localhost:3006"
	}
	wardenURL := fmt.Sprintf("%s/organizer/%s", strings.TrimRight(configURL, "/"), comp.Slug)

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

// Moved from the Admin backend (Admin migration phase D): approval now happens in this service.
// SendCompetitionApprovedOrganizerNotification sends organizer credentials and one-click access link
func SendCompetitionApprovedOrganizerNotification(comp *models.Competition, organizerEmail, username, password, oneTimeToken string) {
	if organizerEmail == "" {
		organizerEmail = comp.OrganizerEmail
	}
	if organizerEmail == "" {
		return
	}

	subject := fmt.Sprintf("[ExoQuest] Organizer Access & Credentials for \"%s\"", comp.Title)

	isSubdomainPlan := strings.ToLower(comp.Plan) == "pro" || strings.ToLower(comp.Plan) == "enterprise"

	// Dedicated Subdomain URLs (for Pro & Enterprise) and standard path URLs.
	subdomainHost, subdomainPublicUrl, standardPublicUrl := competitionPublicURLs(comp.Slug)

	// Organizer Config Portal URLs (Port 3006):
	configURL := os.Getenv("ORGANIZER_PANEL_URL")
	if configURL == "" {
		configURL = os.Getenv("CONFIG_PAGE_URL")
	}
	if configURL == "" {
		configURL = "http://localhost:3006"
	}
	organizerOneClickUrl := fmt.Sprintf("%s/auth/organizer-login?token=%s&comp=%s", strings.TrimRight(configURL, "/"), oneTimeToken, comp.Slug)

	var domainDisplay string
	var publicEventUrl string
	var organizerActionUrl string = organizerOneClickUrl
	var subdomainNoticeHtml string
	planBadge := strings.ToUpper(comp.Plan)
	if planBadge == "" {
		planBadge = "PRO"
	}

	if isSubdomainPlan {
		domainDisplay = subdomainHost
		publicEventUrl = subdomainPublicUrl
		subdomainNoticeHtml = fmt.Sprintf(`
    <div class="notice">
      <strong>Dedicated Subdomain Link:</strong> Your tournament arena is provisioned at <a href="%s" style="color: #38bdf8; font-weight: 700;">%s</a>.<br/>
      Share this direct subdomain link with your event participants!
    </div>`, subdomainPublicUrl, subdomainPublicUrl)
	} else {
		domainDisplay = fmt.Sprintf("%s (Standard Path)", standardPublicUrl)
		publicEventUrl = standardPublicUrl
		subdomainNoticeHtml = fmt.Sprintf(`
    <div class="notice">
      <strong>Standard Path Access:</strong> Your tournament arena is accessible at <a href="%s" style="color: #38bdf8; font-weight: 700;">%s</a>.<br/>
      (Dedicated subdomain links are included in Pro & Enterprise tiers).
    </div>`, standardPublicUrl, standardPublicUrl)
	}

	htmlBody := fmt.Sprintf(`<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #0b0f19; color: #e2e8f0; margin: 0; padding: 32px 16px; }
    .card { background: #111827; border: 1px solid rgba(14, 165, 233, 0.3); border-radius: 16px; padding: 36px 32px; max-width: 600px; margin: 0 auto; box-shadow: 0 10px 40px rgba(0, 0, 0, 0.5); }
    .header { border-bottom: 1px solid rgba(255, 255, 255, 0.08); padding-bottom: 18px; margin-bottom: 24px; }
    .brand { font-size: 20px; font-weight: 800; color: #0ea5e9; letter-spacing: 0.5px; text-transform: uppercase; }
    .badge { display: inline-block; padding: 4px 12px; border-radius: 9999px; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.5px; background: rgba(16, 185, 129, 0.15); color: #34d399; border: 1px solid rgba(16, 185, 129, 0.3); margin-bottom: 16px; }
    h1 { font-size: 22px; color: #ffffff; margin: 0 0 14px 0; }
    p { font-size: 14px; line-height: 1.6; color: #94a3b8; margin: 0 0 16px 0; }
    .creds-box { background: rgba(14, 165, 233, 0.06); border: 1px solid rgba(14, 165, 233, 0.3); border-radius: 12px; padding: 20px; margin: 24px 0; }
    .creds-title { font-size: 12px; font-weight: 700; color: #38bdf8; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 12px; }
    .creds-row { display: flex; justify-content: space-between; padding: 6px 0; font-size: 13px; font-family: monospace; }
    .creds-lbl { color: #94a3b8; }
    .creds-val { color: #ffffff; font-weight: 700; }
    .btn { display: inline-block; background: #0ea5e9; color: #ffffff; padding: 14px 32px; border-radius: 10px; text-decoration: none; font-weight: 700; font-size: 14px; text-align: center; box-shadow: 0 4px 16px rgba(14, 165, 233, 0.35); }
    .btn-container { text-align: center; margin: 28px 0; }
    .notice { font-size: 12px; color: #64748b; line-height: 1.5; border-left: 2px solid #0ea5e9; padding-left: 12px; margin: 20px 0; }
    .footer { font-size: 11px; color: #475569; margin-top: 32px; border-top: 1px solid rgba(255, 255, 255, 0.06); padding-top: 18px; text-align: center; }
  </style>
</head>
<body>
  <div class="card">
    <div class="header">
      <div class="brand">ExoQuest</div>
      <div style="font-size: 11px; color: #64748b; text-transform: uppercase; letter-spacing: 1px; margin-top: 2px;">Tournament Infrastructure</div>
    </div>

    <div class="badge">Approved & Provisioned</div>
    <h1>Welcome, Organizer!</h1>
    <p>Your competition application for <strong>%s</strong> has been officially approved by the ExoQuest Administrator team. Your dedicated tournament organizer credentials have been created.</p>

    <div class="creds-box">
      <div class="creds-title">Organizer Credentials</div>
      <table style="width: 100%%; border-collapse: collapse; font-size: 13px;">
        <tr>
          <td style="padding: 6px 0; color: #94a3b8; width: 35%%;">Tournament:</td>
          <td style="padding: 6px 0; color: #ffffff; font-weight: 600;">%s</td>
        </tr>
        <tr>
          <td style="padding: 6px 0; color: #94a3b8;">Plan Tier:</td>
          <td style="padding: 6px 0; color: #38bdf8; font-weight: 700;">%s PLAN</td>
        </tr>
        <tr>
          <td style="padding: 6px 0; color: #94a3b8;">Username:</td>
          <td style="padding: 6px 0; color: #38bdf8; font-weight: 700; font-family: monospace;">%s</td>
        </tr>
        <tr>
          <td style="padding: 6px 0; color: #94a3b8;">Password:</td>
          <td style="padding: 6px 0; color: #34d399; font-weight: 700; font-family: monospace;">%s</td>
        </tr>
        <tr>
          <td style="padding: 6px 0; color: #94a3b8;">Domain:</td>
          <td style="padding: 6px 0; color: #ffffff; font-family: monospace;">%s</td>
        </tr>
        <tr>
          <td style="padding: 6px 0; color: #94a3b8;">Public Arena:</td>
          <td style="padding: 6px 0; color: #38bdf8; font-family: monospace;"><a href="%s" style="color: #38bdf8; text-decoration: none;">%s</a></td>
        </tr>
      </table>
    </div>

    <div class="btn-container">
      <a href="%s" class="btn">Open Organizer Console →</a>
    </div>

    %s

    <div class="footer">
      ExoQuest CTF Platform &bull; Automated Deployment System &bull; exploitx@citchennai.net
    </div>
  </div>
</body>
</html>`,
		comp.Title,
		comp.Title,
		planBadge,
		username,
		password,
		domainDisplay,
		publicEventUrl,
		publicEventUrl,
		organizerActionUrl,
		subdomainNoticeHtml,
	)

	SendEmailAsync(organizerEmail, subject, htmlBody)
}

// SendCompetitionChangesRequested notifies an organizer that the review team needs changes.
func SendCompetitionChangesRequested(comp *models.Competition, message string) {
	if comp == nil || comp.OrganizerEmail == "" {
		return
	}
	mainURL := strings.TrimRight(os.Getenv("MAIN_SITE_URL"), "/")
	if mainURL == "" {
		mainURL = "http://localhost:3002"
	}
	body := fmt.Sprintf(`Hello %s,

The platform review team requested changes to your competition application for "%s":

%s

Please submit an updated application at %s/host.

Slug: %s`, comp.OrganizerName, comp.Title, message, mainURL, comp.Slug)
	SendEmailAsync(comp.OrganizerEmail, fmt.Sprintf("Changes requested for %s | ExoQuest", comp.Title), renderEmail(body))
}

// SendCompetitionRejected notifies an organizer that their competition application was rejected.
// It sends synchronously so the caller can keep the database transaction open until delivery succeeds.
func SendCompetitionRejected(comp *models.Competition, reason string) error {
	if comp == nil || strings.TrimSpace(comp.OrganizerEmail) == "" {
		return fmt.Errorf("organizer email is required")
	}
	mainURL := strings.TrimRight(os.Getenv("MAIN_SITE_URL"), "/")
	if mainURL == "" {
		mainURL = "http://localhost:3002"
	}
	organizerName := strings.TrimSpace(comp.OrganizerName)
	if organizerName == "" {
		organizerName = "Organizer"
	}
	escapedReason := template.HTMLEscapeString(strings.TrimSpace(reason))
	escapedTitle := template.HTMLEscapeString(comp.Title)
	body := fmt.Sprintf(`<p>Hello %s,</p>
<p>Your competition application for <strong>%s</strong> has been reviewed by the ExoQuest platform team and was not approved.</p>
<div style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 18px 20px; margin: 24px 0;">
  <div style="font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.5px; color: #475569; margin-bottom: 10px;">Reason for rejection</div>
  <p style="margin: 0; color: #0f172a; white-space: pre-wrap;">%s</p>
</div>
<p>You may review the requirements and submit a new application at <a href="%s/host">%s/host</a>.</p>
<p style="color: #64748b; font-size: 12px;">Slug: <span style="font-family: monospace;">%s</span></p>`,
		template.HTMLEscapeString(organizerName), escapedTitle, escapedReason, mainURL, mainURL, template.HTMLEscapeString(comp.Slug))
	return SendEmail(comp.OrganizerEmail, fmt.Sprintf("Competition application update for %s | ExoQuest", comp.Title), renderEmail(body))
}

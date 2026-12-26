package warden

import (
	"context"
	"fmt"
	"io"
	"mime"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/ExoQuest/exoquest-competition-config-backend-go/internal/database"
	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"
)

const dockerTarDir = "uploads/docker-tars"
const attachmentDir = "uploads/attachments"

// UploadDockerTar — POST /api/challenges/upload-docker-tar
// @Summary      Upload Challenge Docker Tar
// @Tags         warden uploads
// @Security     BearerAuth
// @Accept       multipart/form-data
// @Produce      json
// @Param        file formData file true "Uploaded file"
// @Success      200 {object} map[string]interface{} "Success response"
// @Router       /challenges/upload-docker-tar [post]
func UploadDockerTar(c *fiber.Ctx) error {
	file, err := c.FormFile("dockerTar")
	if err != nil {
		file, err = c.FormFile("file")
	}
	if err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "No Docker tar file uploaded"})
	}

	nameLower := strings.ToLower(file.Filename)
	if !strings.HasSuffix(nameLower, ".tar") && !strings.HasSuffix(nameLower, ".tar.gz") && !strings.HasSuffix(nameLower, ".tgz") {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Only .tar, .tar.gz, or .tgz Docker image archives are supported"})
	}

	if err := os.MkdirAll(dockerTarDir, 0755); err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Failed to prepare upload directory"})
	}

	uploadID := uuid.NewString()
	ext := ".tar"
	if strings.HasSuffix(nameLower, ".tar.gz") {
		ext = ".tar.gz"
	} else if strings.HasSuffix(nameLower, ".tgz") {
		ext = ".tgz"
	}
	dst := filepath.Join(dockerTarDir, uploadID+ext)
	if err := c.SaveFile(file, dst); err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Failed to save Docker tar: " + err.Error()})
	}

	return c.Status(fiber.StatusCreated).JSON(fiber.Map{
		"uploadId":          uploadID,
		"dockerTarUploadId": uploadID,
		"filename":          file.Filename,
		"originalFilename":  file.Filename,
		"sizeBytes":         file.Size,
		"size":              file.Size,
		"path":              dst,
	})
}

// DeleteDockerTar — DELETE /api/challenges/upload-docker-tar/:uploadId
// @Summary      Delete Challenge Docker Tar
// @Tags         warden uploads
// @Security     BearerAuth
// @Produce      json
// @Param        uploadId path string true "Upload ID"
// @Success      200 {object} map[string]interface{} "Success response"
// @Router       /challenges/upload-docker-tar/{uploadId} [delete]
func DeleteDockerTar(c *fiber.Ctx) error {
	uploadID := filepath.Base(strings.TrimSpace(c.Params("uploadId")))
	if uploadID == "" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Invalid upload ID"})
	}
	for _, ext := range []string{".tar", ".tar.gz", ".tgz"} {
		_ = os.Remove(filepath.Join(dockerTarDir, uploadID+ext))
	}
	return c.JSON(fiber.Map{"success": true, "message": "Docker tar removed"})
}

// resolveLegacyUploadCompetition authenticates and authorizes a legacy upload against its competition.
func resolveLegacyUploadCompetition(c *fiber.Ctx) (string, int, string) {
	userID, _ := c.Locals("userId").(string)
	if userID == "" {
		return "", fiber.StatusUnauthorized, "Authentication required"
	}
	compRef := strings.TrimSpace(c.FormValue("competitionId"))
	if compRef == "" {
		compRef = strings.TrimSpace(c.Query("competitionId"))
	}
	if compRef == "" {
		if v, _ := c.Locals("competitionId").(string); v != "" && strings.TrimSpace(v) != "*" {
			compRef = strings.TrimSpace(v)
		}
	}
	if compRef == "" {
		return "", fiber.StatusBadRequest, "competitionId is required"
	}
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	comp, err := loadPgCompetition(ctx, compRef)
	if err != nil {
		return "", fiber.StatusNotFound, "Competition not found"
	}
	hasAccess, _, err := CheckWardenOrStaffAccessWithContext(c, comp.ID, "organizer", "warden")
	if err != nil {
		return "", fiber.StatusNotFound, "Competition not found"
	}
	if !hasAccess {
		return "", fiber.StatusForbidden, "Access denied"
	}
	return comp.ID, 0, ""
}

func scopedCompetitionIDFromFilename(name string) string {
	candidate := strings.TrimPrefix(name, "favicon-")
	if len(candidate) > 36 && candidate[36] == '-' {
		id := candidate[:36]
		if _, err := uuid.Parse(id); err == nil {
			return id
		}
	}
	return ""
}

func authorizeLegacyMediaServe(c *fiber.Ctx, compID string) (int, string) {
	userID, _ := c.Locals("userId").(string)
	if userID == "" {
		return fiber.StatusUnauthorized, "Authentication required"
	}
	if compID == "" {
		return fiber.StatusForbidden, "Competition context required"
	}
	hasAccess, _, err := CheckWardenOrStaffAccessWithContext(c, compID, "organizer", "warden")
	if err != nil {
		return fiber.StatusNotFound, "Competition not found"
	}
	if !hasAccess {
		return fiber.StatusForbidden, "Access denied"
	}
	return 0, ""
}

// UploadAttachment — POST /api/challenges/upload-attachment
// @Summary      Upload Challenge Attachment
// @Tags         warden uploads
// @Security     BearerAuth
// @Accept       multipart/form-data
// @Produce      json
// @Param        file formData file true "Uploaded file"
// @Success      200 {object} map[string]interface{} "Success response"
// @Router       /challenges/upload-attachment [post]
func UploadAttachment(c *fiber.Ctx) error {
	compID, status, message := resolveLegacyUploadCompetition(c)
	if status != 0 {
		return c.Status(status).JSON(fiber.Map{"message": message})
	}
	file, err := c.FormFile("file")
	if err != nil {
		file, err = c.FormFile("attachment")
	}
	if err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "No attachment file uploaded"})
	}
	safeName := filepath.Base(file.Filename)
	src, err := file.Open()
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Failed to read attachment"})
	}
	defer src.Close()
	const maxAttachmentBytes = 50 * 1024 * 1024
	data, err := io.ReadAll(io.LimitReader(src, maxAttachmentBytes+1))
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Failed to read attachment"})
	}
	mimeType, err := ValidateAttachmentSecurity(safeName, data, maxAttachmentBytes)
	if err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": err.Error()})
	}

	uploadDir := filepath.Join("uploads", filepath.Base(compID))
	if err := os.MkdirAll(uploadDir, 0755); err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Failed to prepare attachment directory"})
	}
	storedName := fmt.Sprintf("%s-%s-%s", compID, uuid.NewString()[:8], safeName)
	dst := filepath.Join(uploadDir, storedName)
	if err := os.WriteFile(dst, data, 0644); err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Failed to save attachment: " + err.Error()})
	}

	return c.Status(fiber.StatusCreated).JSON(fiber.Map{
		"url":      "/api/warden/attachments/" + storedName,
		"filename": safeName,
		"name":     safeName,
		"size":     len(data),
		"mimeType": mimeType,
	})
}

// GetAttachment — GET /api/warden/attachments/:filename
// @Summary      Get Competition Attachment
// @Tags         warden uploads
// @Security     BearerAuth
// @Produce      json
// @Param        filename path string true "Attachment filename"
// @Success      200 {object} map[string]interface{} "Success response"
// @Router       /warden/attachments/{filename} [get]
func GetAttachment(c *fiber.Ctx) error {
	name := c.Params("filename")
	if name == "" || filepath.Base(name) != name || strings.ContainsAny(name, `/\`) || strings.ContainsRune(name, 0) {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Invalid attachment filename"})
	}
	if c.Locals("userId") == nil || c.Locals("userId") == "" {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"message": "Authentication required"})
	}
	compID := scopedCompetitionIDFromFilename(name)
	if compID == "" {
		compID = strings.TrimSpace(c.Query("competitionId"))
	}
	if status, message := authorizeLegacyMediaServe(c, compID); status != 0 {
		return c.Status(status).JSON(fiber.Map{"message": message})
	}
	full := filepath.Join("uploads", filepath.Base(compID), name)
	info, err := os.Stat(full)
	if err != nil || info.IsDir() {
		return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"message": "Attachment not found"})
	}
	const maxAttachmentBytes = 50 * 1024 * 1024
	if info.Size() > maxAttachmentBytes {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Attachment exceeds maximum allowed size"})
	}
	data, err := os.ReadFile(full)
	if err != nil {
		return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"message": "Attachment not found"})
	}
	mimeType, err := ValidateAttachmentSecurity(name, data, maxAttachmentBytes)
	if err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": err.Error()})
	}
	disposition := mime.FormatMediaType("attachment", map[string]string{"filename": name})
	if disposition == "" {
		disposition = "attachment"
	}
	c.Set("X-Content-Type-Options", "nosniff")
	c.Set("Content-Type", mimeType)
	c.Set("Content-Disposition", disposition)
	return c.Send(data)
}

// GetChallengeAttachment — GET /api/uploads/:competitionId/:filename
// @Summary      Download Challenge Attachment
// @Tags         warden uploads
// @Security     BearerAuth
// @Produce      json
// @Param        competitionId path string true "Competition ID"
// @Param        filename path string true "Attachment filename"
// @Success      200 {object} map[string]interface{} "Success response"
// @Router       /uploads/{competitionId}/{filename} [get]
func GetChallengeAttachment(c *fiber.Ctx) error {
	userID, _ := c.Locals("userId").(string)
	if userID == "" {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"message": "Authentication required"})
	}

	compID := strings.TrimSpace(c.Params("competitionId"))
	filename := c.Params("filename")
	if compID == "" || filename == "" || filename == "." || filename == ".." ||
		filepath.Base(filename) != filename || strings.ContainsAny(filename, `/\`) || strings.ContainsRune(filename, 0) {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Invalid upload path"})
	}

	hasAccess, comp, err := CheckWardenOrStaffAccessWithContext(c, compID, "organizer", "warden")
	if err != nil {
		return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"message": "Competition not found"})
	}
	if !hasAccess {
		return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"message": "Access denied"})
	}

	baseDir := filepath.Join("uploads", filepath.Base(comp.ID))
	cleanBase, err := filepath.Abs(baseDir)
	if err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Invalid upload path"})
	}
	fullPath := filepath.Join(cleanBase, filename)
	cleanFull, err := filepath.Abs(fullPath)
	if err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Invalid upload path"})
	}
	rel, err := filepath.Rel(cleanBase, cleanFull)
	if err != nil || rel == "." || rel == ".." || strings.HasPrefix(rel, ".."+string(os.PathSeparator)) {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Invalid upload path"})
	}
	info, err := os.Stat(cleanFull)
	if err != nil || info.IsDir() {
		return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"message": "Attachment not found"})
	}
	data, err := os.ReadFile(cleanFull)
	if err != nil {
		return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"message": "Attachment not found"})
	}
	mimeType, err := ValidateAttachmentSecurity(filename, data, 50*1024*1024)
	if err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": err.Error()})
	}

	c.Set("X-Content-Type-Options", "nosniff")
	c.Set("Content-Type", mimeType)
	disposition := mime.FormatMediaType("attachment", map[string]string{"filename": filename})
	if disposition == "" {
		disposition = "attachment"
	}
	c.Set("Content-Disposition", disposition)
	return c.Send(data)
}

// UploadFavicon — POST /api/warden/uploads/favicon
// @Summary      Upload Competition Favicon
// @Tags         warden uploads
// @Security     BearerAuth
// @Accept       multipart/form-data
// @Produce      json
// @Param        file formData file true "Uploaded file"
// @Success      200 {object} map[string]interface{} "Success response"
// @Router       /warden/uploads/favicon [post]
func UploadFavicon(c *fiber.Ctx) error {
	compID, status, message := resolveLegacyUploadCompetition(c)
	if status != 0 {
		return c.Status(status).JSON(fiber.Map{"message": message})
	}
	file, err := c.FormFile("file")
	if err != nil {
		file, err = c.FormFile("favicon")
	}
	if err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "No favicon file uploaded"})
	}
	const maxFaviconBytes = 5 * 1024 * 1024
	if file.Size > maxFaviconBytes {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Image exceeds maximum size of 5 MB"})
	}
	src, err := file.Open()
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Failed to read file"})
	}
	defer src.Close()
	data, err := io.ReadAll(io.LimitReader(src, maxFaviconBytes+1))
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Failed to read file"})
	}
	contentType, ext, err := ValidateFaviconSecurity(filepath.Base(file.Filename), data, maxFaviconBytes)
	if err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": err.Error()})
	}
	if database.CompPool == nil {
		return c.Status(fiber.StatusServiceUnavailable).JSON(fiber.Map{"message": "Database unavailable"})
	}

	filename := fmt.Sprintf("favicon-%s-%s.%s", compID, uuid.NewString()[:8], ext)
	userID, _ := c.Locals("userId").(string)

	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()

	_, err = database.CompPool.Exec(ctx, `
		INSERT INTO competition.media_uploads (filename, content_type, size_bytes, data, kind, uploaded_by)
		VALUES ($1, $2, $3, $4, 'competition_favicon', NULLIF($5, '')::uuid)
	`, filename, contentType, len(data), data, userID)
	if err != nil {
		_, err = database.CompPool.Exec(ctx, `
			INSERT INTO competition.media_uploads (filename, content_type, size_bytes, data, kind)
			VALUES ($1, $2, $3, $4, 'competition_favicon')
		`, filename, contentType, len(data), data)
	}
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Failed to store favicon: " + err.Error()})
	}

	return c.JSON(fiber.Map{
		"url":      "/api/warden/media/" + filename,
		"filename": filename,
	})
}

// GetMedia — GET /api/warden/media/:filename
// @Summary      Get Competition Media
// @Tags         warden uploads
// @Security     BearerAuth
// @Produce      json
// @Param        filename path string true "Media filename"
// @Success      200 {object} map[string]interface{} "Success response"
// @Router       /warden/media/{filename} [get]
func GetMedia(c *fiber.Ctx) error {
	filename := c.Params("filename")
	if filename == "" || filepath.Base(filename) != filename || strings.ContainsAny(filename, `/\`) || strings.ContainsRune(filename, 0) {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Invalid media filename"})
	}
	if c.Locals("userId") == nil || c.Locals("userId") == "" {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"message": "Authentication required"})
	}
	compID := scopedCompetitionIDFromFilename(filename)
	if compID == "" {
		compID = strings.TrimSpace(c.Query("competitionId"))
	}
	if status, message := authorizeLegacyMediaServe(c, compID); status != 0 {
		return c.Status(status).JSON(fiber.Map{"message": message})
	}
	if database.CompPool == nil {
		return c.Status(fiber.StatusServiceUnavailable).SendString("DB offline")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	var contentType string
	var data []byte
	err := database.CompPool.QueryRow(ctx, `
		SELECT content_type, data FROM competition.media_uploads WHERE filename = $1 LIMIT 1
	`, filename).Scan(&contentType, &data)
	if err != nil {
		return c.Status(fiber.StatusNotFound).SendString("Media not found")
	}
	safeMime, _, err := ValidateFaviconSecurity(filename, data, 5*1024*1024)
	if err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": err.Error()})
	}
	_ = contentType
	disposition := mime.FormatMediaType("attachment", map[string]string{"filename": filename})
	if disposition == "" {
		disposition = "attachment"
	}
	c.Set("X-Content-Type-Options", "nosniff")
	c.Set("Content-Type", safeMime)
	c.Set("Content-Disposition", disposition)
	c.Set("Cache-Control", "private, max-age=0")
	return c.Send(data)
}

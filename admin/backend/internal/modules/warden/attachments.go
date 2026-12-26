package warden

import (
	"bytes"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"

	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"
)

// Allowed safe extensions for downloadable challenge files
var safeAttachmentExtensions = map[string]bool{
	".zip":    true,
	".jpeg":   true,
	".jpg":    true,
	".png":    true,
	".pdf":    true,
	".txt":    true,
	".gif":    true,
	".webp":   true,
	".json":   true,
	".pcap":   true,
	".pcapng": true,
}

// Blocked dangerous extensions (executable, scripting, system files)
var blockedDangerousExtensions = map[string]bool{
	".exe":   true,
	".dll":   true,
	".so":    true,
	".elf":   true,
	".bin":   true,
	".bat":   true,
	".cmd":   true,
	".sh":    true,
	".bash":  true,
	".ps1":   true,
	".vbs":   true,
	".js":    true,
	".mjs":   true,
	".ts":    true,
	".php":   true,
	".phtml": true,
	".py":    true,
	".rb":    true,
	".pl":    true,
	".msi":   true,
	".scr":   true,
	".com":   true,
	".jar":   true,
	".apk":   true,
}

func FormatFileSize(bytes int64) string {
	const (
		kb = 1024
		mb = 1024 * kb
		gb = 1024 * mb
	)
	switch {
	case bytes >= gb:
		return fmt.Sprintf("%.2f GB", float64(bytes)/float64(gb))
	case bytes >= mb:
		return fmt.Sprintf("%.1f MB", float64(bytes)/float64(mb))
	case bytes >= kb:
		return fmt.Sprintf("%d KB", bytes/kb)
	default:
		return fmt.Sprintf("%d B", bytes)
	}
}

// ValidateAttachmentSecurity checks extension, mime, and magic bytes for safe file formats
func ValidateAttachmentSecurity(filename string, data []byte, maxSizeBytes int64) (string, error) {
	if len(data) == 0 {
		return "", fmt.Errorf("uploaded file is empty")
	}
	if maxSizeBytes > 0 && int64(len(data)) > maxSizeBytes {
		return "", fmt.Errorf("file size (%s) exceeds maximum allowed attachment limit of %s",
			FormatFileSize(int64(len(data))), FormatFileSize(maxSizeBytes))
	}

	ext := strings.ToLower(filepath.Ext(filename))
	if blockedDangerousExtensions[ext] {
		return "", fmt.Errorf("security violation: direct executable or script files (%s) are forbidden. Please package files inside a safe .zip archive", ext)
	}

	if !safeAttachmentExtensions[ext] {
		return "", fmt.Errorf("unsupported file format (%s). Allowed formats: .zip, .jpeg, .jpg, .png, .pdf, .txt, .gif, .webp, .json, .pcap, .pcapng", ext)
	}

	// Sniff MIME type from the first 512 bytes and reject markup/script content regardless of extension.
	sniffLen := 512
	if len(data) < sniffLen {
		sniffLen = len(data)
	}
	sniffed := strings.ToLower(http.DetectContentType(data[:sniffLen]))
	trimmedLower := strings.ToLower(strings.TrimSpace(string(data)))
	if strings.Contains(sniffed, "html") || strings.Contains(sniffed, "svg") || strings.Contains(sniffed, "xml") ||
		strings.HasPrefix(trimmedLower, "<svg") || strings.HasPrefix(trimmedLower, "<!doctype html") ||
		strings.HasPrefix(trimmedLower, "<html") || strings.Contains(trimmedLower, "xmlns=\"http://www.w3.org/2000/svg\"") {
		return "", fmt.Errorf("security violation: HTML, XML, and SVG markup is not allowed")
	}

	switch ext {
	case ".zip":
		if len(data) < 4 || data[0] != 'P' || data[1] != 'K' {
			return "", fmt.Errorf("invalid ZIP archive: missing ZIP magic header")
		}
		return "application/zip", nil
	case ".jpeg", ".jpg":
		if len(data) < 3 || data[0] != 0xFF || data[1] != 0xD8 || data[2] != 0xFF {
			return "", fmt.Errorf("invalid JPEG image: missing JPEG magic header")
		}
		return "image/jpeg", nil
	case ".png":
		pngMagic := []byte{0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A}
		if len(data) < 8 || !bytes.Equal(data[:8], pngMagic) {
			return "", fmt.Errorf("invalid PNG image: missing PNG magic header")
		}
		return "image/png", nil
	case ".gif":
		if len(data) < 6 || (string(data[:6]) != "GIF87a" && string(data[:6]) != "GIF89a") {
			return "", fmt.Errorf("invalid GIF image: missing GIF magic header")
		}
		return "image/gif", nil
	case ".webp":
		if len(data) < 12 || string(data[:4]) != "RIFF" || string(data[8:12]) != "WEBP" {
			return "", fmt.Errorf("invalid WebP image: missing WebP magic header")
		}
		return "image/webp", nil
	case ".pdf":
		if len(data) < 5 || !bytes.HasPrefix(data, []byte("%PDF-")) {
			return "", fmt.Errorf("invalid PDF document: missing PDF header")
		}
		return "application/pdf", nil
	case ".txt":
		return "text/plain", nil
	case ".json":
		if !json.Valid(data) {
			return "", fmt.Errorf("invalid JSON document")
		}
		return "application/json", nil
	case ".pcap":
		if len(data) < 4 {
			return "", fmt.Errorf("invalid PCAP capture: missing PCAP magic header")
		}
		if !(bytes.Equal(data[:4], []byte{0xd4, 0xc3, 0xb2, 0xa1}) ||
			bytes.Equal(data[:4], []byte{0xa1, 0xb2, 0xc3, 0xd4}) ||
			bytes.Equal(data[:4], []byte{0x4d, 0x3c, 0xb2, 0xa1}) ||
			bytes.Equal(data[:4], []byte{0xa1, 0xb2, 0x3c, 0x4d})) {
			return "", fmt.Errorf("invalid PCAP capture: missing PCAP magic header")
		}
		return "application/vnd.tcpdump.pcap", nil
	case ".pcapng":
		if len(data) < 4 || !bytes.Equal(data[:4], []byte{0x0a, 0x0d, 0x0d, 0x0a}) {
			return "", fmt.Errorf("invalid PCAPNG capture: missing PCAPNG magic header")
		}
		return "application/x-pcapng", nil
	default:
		return "", fmt.Errorf("unsupported file format (%s)", ext)
	}
}

var safeFaviconMIME = map[string]string{
	".png":  "image/png",
	".jpg":  "image/jpeg",
	".jpeg": "image/jpeg",
	".gif":  "image/gif",
	".webp": "image/webp",
	".ico":  "image/x-icon",
}

// ValidateFaviconSecurity strictly validates safe image types and magic bytes for favicons/banners.
func ValidateFaviconSecurity(filename string, data []byte, maxSizeBytes int64) (string, string, error) {
	if len(data) == 0 {
		return "", "", fmt.Errorf("uploaded image is empty")
	}
	if maxSizeBytes > 0 && int64(len(data)) > maxSizeBytes {
		return "", "", fmt.Errorf("image exceeds maximum size of %s", FormatFileSize(maxSizeBytes))
	}
	ext := strings.ToLower(filepath.Ext(filename))
	mimeType, ok := safeFaviconMIME[ext]
	if !ok {
		return "", "", fmt.Errorf("unsupported favicon image type (%s): only PNG, JPEG, GIF, WebP, and ICO are allowed", ext)
	}
	trimmedLower := strings.ToLower(strings.TrimSpace(string(data)))
	if strings.HasPrefix(trimmedLower, "<svg") || strings.HasPrefix(trimmedLower, "<html") ||
		strings.HasPrefix(trimmedLower, "<!doctype html") || strings.Contains(trimmedLower, "xmlns=\"http://www.w3.org/2000/svg\"") {
		return "", "", fmt.Errorf("security violation: HTML and SVG content is not allowed")
	}
	switch ext {
	case ".png":
		if len(data) < 8 || !bytes.Equal(data[:8], []byte{0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A}) {
			return "", "", fmt.Errorf("invalid PNG image: missing PNG magic header")
		}
	case ".jpg", ".jpeg":
		if len(data) < 3 || data[0] != 0xFF || data[1] != 0xD8 || data[2] != 0xFF {
			return "", "", fmt.Errorf("invalid JPEG image: missing JPEG magic header")
		}
	case ".gif":
		if len(data) < 6 || (string(data[:6]) != "GIF87a" && string(data[:6]) != "GIF89a") {
			return "", "", fmt.Errorf("invalid GIF image: missing GIF magic header")
		}
	case ".webp":
		if len(data) < 12 || string(data[:4]) != "RIFF" || string(data[8:12]) != "WEBP" {
			return "", "", fmt.Errorf("invalid WebP image: missing WebP magic header")
		}
	case ".ico":
		if len(data) < 4 || data[0] != 0 || data[1] != 0 || data[2] != 1 || data[3] != 0 {
			return "", "", fmt.Errorf("invalid ICO image: missing ICO magic header")
		}
	}
	if ext == ".jpeg" {
		ext = ".jpg"
	}
	return mimeType, ext, nil
}

// UploadChallengeAttachment handles attachment uploads for downloadable files
// @Summary      Upload Challenge Attachment
// @Tags         warden uploads
// @Security     BearerAuth
// @Accept       multipart/form-data
// @Produce      json
// @Param        file formData file true "Uploaded file"
// @Success      200 {object} map[string]interface{} "Success response"
// @Router       /warden/upload-attachment [post]
func UploadChallengeAttachment(c *fiber.Ctx) error {
	userID, _ := c.Locals("userId").(string)
	if userID == "" {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{
			"success": false,
			"message": "Authentication required",
		})
	}

	compID := strings.TrimSpace(c.FormValue("competitionId"))
	if compID == "" {
		compID = strings.TrimSpace(c.Query("competitionId"))
	}
	if compID == "" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{
			"success": false,
			"message": "competitionId is required",
		})
	}

	hasAccess, comp, err := CheckWardenOrStaffAccessWithContext(c, compID, "organizer", "warden")
	if err != nil {
		return c.Status(fiber.StatusNotFound).JSON(fiber.Map{
			"success": false,
			"message": "Competition not found",
		})
	}
	if !hasAccess {
		return c.Status(fiber.StatusForbidden).JSON(fiber.Map{
			"success": false,
			"message": "Access denied",
		})
	}

	fileHeader, err := c.FormFile("attachment")
	if err != nil {
		fileHeader, err = c.FormFile("file")
	}
	if err != nil || fileHeader == nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{
			"success": false,
			"message": "No attachment file provided",
		})
	}

	src, err := fileHeader.Open()
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{
			"success": false,
			"message": "Failed to read uploaded file",
		})
	}
	defer src.Close()

	const maxAttachmentBytes = 50 * 1024 * 1024 // 50 MB
	data, err := io.ReadAll(io.LimitReader(src, maxAttachmentBytes+1))
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{
			"success": false,
			"message": "Failed to process file stream",
		})
	}

	mimeType, err := ValidateAttachmentSecurity(fileHeader.Filename, data, maxAttachmentBytes)
	if err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{
			"success": false,
			"message": err.Error(),
		})
	}

	uploadDir := filepath.Join("uploads", filepath.Base(comp.ID))
	if err := os.MkdirAll(uploadDir, 0755); err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{
			"success": false,
			"message": "Failed to prepare storage directory",
		})
	}

	uploadID := uuid.NewString()
	sanitizedName := filepath.Base(fileHeader.Filename)
	storedFilename := fmt.Sprintf("%s-%s", uploadID[:8], sanitizedName)
	filePath := filepath.Join(uploadDir, storedFilename)

	if err := os.WriteFile(filePath, data, 0644); err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{
			"success": false,
			"message": "Failed to write file to storage",
		})
	}

	b64Content := base64.StdEncoding.EncodeToString(data)
	downloadURL := "/api/uploads/" + comp.ID + "/" + storedFilename
	dataURL := fmt.Sprintf("data:%s;base64,%s", mimeType, b64Content)
	formattedSize := FormatFileSize(int64(len(data)))

	return c.JSON(fiber.Map{
		"success":        true,
		"message":        "File validated and uploaded securely.",
		"name":           sanitizedName,
		"storedFilename": storedFilename,
		"size":           formattedSize,
		"sizeBytes":      len(data),
		"mimeType":       mimeType,
		"url":            downloadURL,
		"dataUrl":        dataURL,
		"attachment": fiber.Map{
			"name":    sanitizedName,
			"size":    formattedSize,
			"url":     downloadURL,
			"dataUrl": dataURL,
		},
	})
}

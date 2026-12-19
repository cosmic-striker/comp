const SAFE_URL_PROTOCOLS = new Set([
  "http:",
  "https:",
  "mailto:",
  "tel:",
]);

const BLOCKED_URL_PROTOCOLS = new Set([
  "javascript:",
  "data:",
  "vbscript:",
  "file:",
  "blob:",
]);

export function isSafeUrl(url: unknown): url is string {
  if (typeof url !== "string" || url.length === 0) return false;

  const trimmed = url.trim();
  if (trimmed.length === 0) return false;

  const lower = trimmed.toLowerCase();
  for (const proto of BLOCKED_URL_PROTOCOLS) {
    if (lower.startsWith(proto)) return false;
  }

  const colonIdx = trimmed.indexOf(":");
  const slashIdx = trimmed.indexOf("/");
  const questionIdx = trimmed.indexOf("?");
  const hashIdx = trimmed.indexOf("#");

  if (colonIdx > 0) {
    const endsBeforeProtocol =
      (slashIdx === -1 || slashIdx > colonIdx) &&
      (questionIdx === -1 || questionIdx > colonIdx) &&
      (hashIdx === -1 || hashIdx > colonIdx);
    if (endsBeforeProtocol) {
      const scheme = trimmed.slice(0, colonIdx).toLowerCase();
      if (!SAFE_URL_PROTOCOLS.has(`${scheme}:`)) return false;
    }
  }

  return true;
}

export function safeHref(url: unknown, fallback: string = "#"): string {
  return isSafeUrl(url) ? (url as string) : fallback;
}

export function getDownloadUrl(url?: unknown, name?: unknown): string {
  const u = typeof url === "string" ? url.trim() : "";
  const n = typeof name === "string" ? name.trim() : "";

  if (!u) return "#";
  if (u.startsWith("data:")) return u;

  // If already an absolute URL (e.g. Google Drive, external CDN)
  if (/^https?:\/\//i.test(u)) {
    try {
      const parsed = new URL(u);
      // Only rewrite if it's pointing to /api/uploads/ on our own local/platform hostname
      const matchUpload = parsed.pathname.match(/(?:\/api)?\/uploads\/(.+)$/);
      if (
        matchUpload &&
        matchUpload[1] &&
        (parsed.hostname === "localhost" ||
          parsed.hostname.endsWith("exoquest.dev") ||
          parsed.hostname.endsWith("exoquest.io"))
      ) {
        return `/api/uploads/${matchUpload[1]}`;
      }
    } catch {}
    return u;
  }

  // If relative path starting with /api/uploads/ or /uploads/
  const matchUpload = u.match(/(?:\/api)?\/uploads\/(.+)$/);
  if (matchUpload && matchUpload[1]) {
    return `/api/uploads/${matchUpload[1]}`;
  }

  // Fallback to filename/id
  const filename = u.split("/").pop() || n;
  if (!filename) return "#";
  return `/api/uploads/${encodeURIComponent(filename)}`;
}

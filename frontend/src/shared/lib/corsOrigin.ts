export interface ParsedOrigin {
  canonical: string;
  host: string;
}

export function parseOrigin(raw: string): ParsedOrigin | null {
  const value = raw.trim();
  if (!value) return null;

  // Require scheme://authority only. This rejects userinfo, paths, queries and fragments.
  const match = /^([a-zA-Z][a-zA-Z0-9+.-]*):\/\/([^/?#@]+)$/.exec(value);
  if (!match) return null;

  const scheme = match[1].toLowerCase();
  if (scheme !== "http" && scheme !== "https") return null;

  let url: URL;
  try {
    url = new URL(`${scheme}://${match[2]}`);
  } catch {
    return null;
  }
  if (url.username || url.password || url.pathname !== "/" || url.search || url.hash) {
    return null;
  }

  const host = url.hostname.toLowerCase();
  if (!host || host.endsWith(".")) return null;

  return { canonical: `${scheme}://${match[2].toLowerCase()}`, host };
}

export function isOriginAllowed(
  origin: string,
  allowedOrigins = "",
  nodeEnv = "production",
): boolean {
  const parsed = parseOrigin(origin);
  if (!parsed) return false;

  for (const entry of allowedOrigins.split(",")) {
    const configured = parseOrigin(entry);
    if (configured && configured.canonical === parsed.canonical) {
      return true;
    }
  }

  const host = parsed.host;
  if (
    host === "exoquest.dev" ||
    host.endsWith(".exoquest.dev") ||
    host === "nip.io" ||
    host.endsWith(".nip.io")
  ) {
    return true;
  }

  if (nodeEnv.trim().toLowerCase() === "development") {
    if (host === "localhost" || host.endsWith(".localhost") || host === "127.0.0.1") {
      return true;
    }
  }

  return false;
}

export function corsOriginAllowed(
  origin: string,
  allowedOrigins = "",
  nodeEnv = "production",
): boolean {
  if (!origin.trim()) return false;
  return isOriginAllowed(origin, allowedOrigins, nodeEnv);
}

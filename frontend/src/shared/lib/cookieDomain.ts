/**
 * Subdomain and Cookie Boundary Utilities
 * 
 * Defines official ExoQuest system domains that participate in cross-subdomain
 * cookie sharing, while strictly isolating hosted competition subdomains
 * (e.g., trailctf.exoquest.dev, <slug>.exoquest.dev) from receiving or setting
 * broad .exoquest.dev cookies.
 */

export const OFFICIAL_PLATFORM_DOMAINS: readonly string[] = [
  "exoquest.dev",
  "www.exoquest.dev",
  "competitions.exoquest.dev",
  "practices.exoquest.dev",
  "practice.exoquest.dev",
  "learn.exoquest.dev",
  "writeups.exoquest.dev",
  "writeup.exoquest.dev",
  "admin.exoquest.dev",
  "api.exoquest.dev",
  "admin-api.exoquest.dev",
];

/**
 * Returns true if the hostname is one of the verified official core platform domains.
 */
export function isOfficialPlatformDomain(hostname: string): boolean {
  if (!hostname) return false;
  const cleanHost = hostname.toLowerCase().split(":")[0].trim();
  if (cleanHost === "localhost" || cleanHost === "127.0.0.1") return true;
  return OFFICIAL_PLATFORM_DOMAINS.includes(cleanHost);
}

/**
 * Returns true if the current hostname is a hosted competition subdomain
 * (e.g., trailctf.exoquest.dev, ctf2026.exoquest.dev).
 */
export function isHostedCompetitionSubdomain(hostname: string): boolean {
  if (!hostname) return false;
  const cleanHost = hostname.toLowerCase().split(":")[0].trim();

  // Any subdomain of exoquest.dev that is NOT an official core domain is a hosted competition
  if (cleanHost.endsWith(".exoquest.dev") && !isOfficialPlatformDomain(cleanHost)) {
    return true;
  }
  return false;
}

/**
 * Returns the cookie domain suffix for document.cookie.
 * - For official core domains on exoquest.dev, returns "; domain=.exoquest.dev"
 * - For hosted competition subdomains (like trailctf.exoquest.dev) or localhost, returns ""
 *   ensuring the cookie remains strictly Host-Only.
 */
export function getSafeCookieDomainSuffix(hostname?: string): string {
  if (typeof window === "undefined" && !hostname) return "";
  const host = (hostname || (typeof window !== "undefined" ? window.location.hostname : "")).toLowerCase().split(":")[0].trim();

  // Hosted competitions must NEVER set a broad .exoquest.dev domain attribute!
  if (isHostedCompetitionSubdomain(host)) {
    return ""; // Host-only cookie
  }

  // Official core platform domains on production
  if (isOfficialPlatformDomain(host) && (host === "exoquest.dev" || host.endsWith(".exoquest.dev"))) {
    return "; domain=.exoquest.dev";
  }

  // Fallback for custom env domain (only if not a hosted competition)
  const envDomain = process.env.NEXT_PUBLIC_COOKIE_DOMAIN;
  if (envDomain && !isHostedCompetitionSubdomain(host)) {
    return `; domain=${envDomain}`;
  }

  return "";
}

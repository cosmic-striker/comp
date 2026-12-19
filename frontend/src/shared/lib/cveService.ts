/**
 * cveService.ts
 *
 * Service layer for fetching and selecting the "CVE of the Day" from the
 * NIST National Vulnerability Database (NVD) REST API v2.
 *
 * Design goals:
 *  - Deterministic: same CVE for everyone on the same calendar day (UTC).
 *  - Cached: results are revalidated at most once per 24 h via Next.js fetch cache.
 *  - Filtered: prefer recent (≤90 days), non-rejected, described, scored CVEs.
 *  - Strictly typed throughout.
 */

// ---------------------------------------------------------------------------
// Types — NVD API v2 response shapes
// ---------------------------------------------------------------------------

interface NvdCveItem {
  cve: {
    id: string;
    published: string;
    lastModified: string;
    vulnStatus: string;
    descriptions: { lang: string; value: string }[];
    metrics?: {
      cvssMetricV31?: CvssMetric[];
      cvssMetricV30?: CvssMetric[];
      cvssMetricV2?: CvssMetricV2[];
    };
    references: { url: string; source?: string }[];
  };
}

interface CvssMetric {
  type: string;
  cvssData: {
    version: string;
    baseScore: number;
    baseSeverity: string;
  };
}

interface CvssMetricV2 {
  type: string;
  cvssData: {
    version: string;
    baseScore: number;
  };
  baseSeverity?: string;
}

interface NvdResponse {
  totalResults: number;
  vulnerabilities: NvdCveItem[];
}

// ---------------------------------------------------------------------------
// Public response shape returned by this service
// ---------------------------------------------------------------------------

export interface CveOfTheDay {
  id: string;
  description: string;
  published: string;
  severity: string;
  score: number | null;
  difficulty: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL" | "UNKNOWN";
  references: string[];
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const NVD_BASE_URL = "https://services.nvd.nist.gov/rest/json/cves/2.0";

/**
 * How many CVEs to fetch per request.
 * NVD caps at 2000 per page; 100 is a safe, fast batch for our purposes.
 */
const FETCH_RESULTS_PER_PAGE = 100;

/** Prefer CVEs published within the last N days. */
const RECENT_DAYS = 90;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Build a simple numeric seed from a YYYY-MM-DD string.
 * Uses a djb2-style hash so that different dates produce well-spread seeds.
 */
function dateToSeed(dateStr: string): number {
  let hash = 5381;
  for (let i = 0; i < dateStr.length; i++) {
    hash = (hash * 33) ^ dateStr.charCodeAt(i);
    hash = hash >>> 0; // keep as unsigned 32-bit integer
  }
  return hash;
}

/**
 * Return today's date in UTC as YYYY-MM-DD.
 */
function todayUtc(): string {
  return new Date().toISOString().slice(0, 10);
}

/**
 * ISO-8601 date string N days ago (UTC).
 */
function daysAgoUtc(n: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
}

/**
 * Extract the best available CVSS score and severity from an NVD CVE item.
 * Priority: CVSS v3.1 → v3.0 → v2.
 */
function extractCvss(item: NvdCveItem): { score: number | null; severity: string } {
  const metrics = item.cve.metrics;

  if (!metrics) return { score: null, severity: "UNKNOWN" };

  // Try v3.1 first
  const v31 = metrics.cvssMetricV31?.[0];
  if (v31) {
    return {
      score: v31.cvssData.baseScore,
      severity: v31.cvssData.baseSeverity?.toUpperCase() ?? "UNKNOWN",
    };
  }

  // Try v3.0
  const v30 = metrics.cvssMetricV30?.[0];
  if (v30) {
    return {
      score: v30.cvssData.baseScore,
      severity: v30.cvssData.baseSeverity?.toUpperCase() ?? "UNKNOWN",
    };
  }

  // Fall back to v2
  const v2 = metrics.cvssMetricV2?.[0];
  if (v2) {
    const severity = v2.baseSeverity?.toUpperCase() ?? deriveSeverityFromScore(v2.cvssData.baseScore);
    return { score: v2.cvssData.baseScore, severity };
  }

  return { score: null, severity: "UNKNOWN" };
}

/**
 * Derive a severity label from a numeric CVSS score.
 */
function deriveSeverityFromScore(score: number): string {
  if (score < 4) return "LOW";
  if (score < 7) return "MEDIUM";
  if (score < 9) return "HIGH";
  return "CRITICAL";
}

/**
 * Map a CVSS score to a difficulty label used in the UI.
 */
function scoreToDifficulty(score: number | null): CveOfTheDay["difficulty"] {
  if (score === null) return "UNKNOWN";
  if (score < 4) return "LOW";
  if (score < 7) return "MEDIUM";
  if (score < 9) return "HIGH";
  return "CRITICAL";
}

/**
 * Return the English description from an NVD CVE item, or null if absent.
 */
function extractDescription(item: NvdCveItem): string | null {
  const desc = item.cve.descriptions.find((d) => d.lang === "en");
  return desc?.value?.trim() || null;
}

/**
 * Return true if this CVE should be excluded from consideration.
 * Filters: rejected status, missing English description.
 */
function shouldExclude(item: NvdCveItem): boolean {
  // Reject "REJECTED" CVEs
  if (item.cve.vulnStatus?.toUpperCase() === "REJECTED") return true;

  // Exclude if no English description
  const desc = extractDescription(item);
  if (!desc) return true;

  // Exclude "** REJECT **" style descriptions
  if (desc.toUpperCase().startsWith("** REJECT")) return true;

  return false;
}

/**
 * Format a raw NVD item into our public CveOfTheDay shape.
 */
function formatCve(item: NvdCveItem): CveOfTheDay {
  const { score, severity } = extractCvss(item);
  const description = extractDescription(item) ?? "No description available.";
  const references = item.cve.references.map((r) => r.url).filter(Boolean);

  return {
    id: item.cve.id,
    description,
    published: item.cve.published,
    severity,
    score,
    difficulty: scoreToDifficulty(score),
    references,
  };
}

// ---------------------------------------------------------------------------
// Scoring / ranking helpers
// ---------------------------------------------------------------------------

/**
 * Assign a preference score to a CVE item so we can prefer:
 *   1. CVEs published within the last RECENT_DAYS days
 *   2. CVEs that have CVSS metrics
 *
 * Higher score = more preferred.
 */
function preferenceScore(item: NvdCveItem): number {
  let score = 0;

  const pubDate = new Date(item.cve.published);
  const cutoff = new Date();
  cutoff.setUTCDate(cutoff.getUTCDate() - RECENT_DAYS);
  if (pubDate >= cutoff) score += 10;

  const hasMetrics =
    (item.cve.metrics?.cvssMetricV31?.length ?? 0) > 0 ||
    (item.cve.metrics?.cvssMetricV30?.length ?? 0) > 0 ||
    (item.cve.metrics?.cvssMetricV2?.length ?? 0) > 0;
  if (hasMetrics) score += 5;

  return score;
}

// ---------------------------------------------------------------------------
// NVD fetch
// ---------------------------------------------------------------------------

/**
 * Fetch a batch of CVEs from the NVD API.
 *
 * We query the last RECENT_DAYS days first. If that returns fewer than 10
 * eligible results we fall back to an unfiltered query so we always have
 * enough candidates to choose from.
 *
 * The `next: { revalidate: 86400 }` option instructs Next.js to cache the
 * fetch result for 24 hours, avoiding repeated NVD API calls.
 */
async function fetchCveCandidates(): Promise<NvdCveItem[]> {
  // --- Attempt 1: recent CVEs (last RECENT_DAYS days) ---
  const pubStartDate = `${daysAgoUtc(RECENT_DAYS)}T00:00:00.000`;
  const recentUrl = `${NVD_BASE_URL}?pubStartDate=${pubStartDate}&resultsPerPage=${FETCH_RESULTS_PER_PAGE}`;

  let candidates: NvdCveItem[] = [];

  try {
    const res = await fetch(recentUrl, {
      next: { revalidate: 86400 }, // cache for 24 h
      headers: { Accept: "application/json" },
    });

    if (res.ok) {
      const json: NvdResponse = await res.json();
      candidates = json.vulnerabilities ?? [];
    }
  } catch {
    // Network error on recent query — fall through to unfiltered fetch
  }

  // Filter out unsuitable entries
  const eligible = candidates.filter((v) => !shouldExclude(v));

  // If we got enough, return them
  if (eligible.length >= 10) return eligible;

  // --- Attempt 2: broader unfiltered query as fallback ---
  try {
    const broadUrl = `${NVD_BASE_URL}?resultsPerPage=${FETCH_RESULTS_PER_PAGE}`;
    const res = await fetch(broadUrl, {
      next: { revalidate: 86400 },
      headers: { Accept: "application/json" },
    });

    if (!res.ok) throw new Error(`NVD API responded with ${res.status}`);

    const json: NvdResponse = await res.json();
    const all = json.vulnerabilities ?? [];
    return all.filter((v) => !shouldExclude(v));
  } catch (err) {
    throw new Error(`Failed to fetch CVE data from NVD: ${(err as Error).message}`);
  }
}

// ---------------------------------------------------------------------------
// Main exported function
// ---------------------------------------------------------------------------

/**
 * Fetch and return the CVE of the day.
 *
 * Algorithm:
 *  1. Fetch a batch of eligible CVEs from NVD (cached for 24 h).
 *  2. Sort them by preference score (descending) so higher-quality CVEs
 *     appear earlier in the pool.
 *  3. Derive a seed from today's UTC date.
 *  4. Pick: index = seed % candidates.length
 *  5. Format and return.
 *
 * Because the seed is derived solely from the date, every caller on the same
 * calendar day will receive the same CVE.
 */
export async function getCveOfTheDay(): Promise<CveOfTheDay> {
  const candidates = await fetchCveCandidates();

  if (candidates.length === 0) {
    throw new Error("No eligible CVEs found from NVD API.");
  }

  // Sort: higher preference score first so the deterministic pick lands on
  // a quality CVE most days.
  const sorted = [...candidates].sort(
    (a, b) => preferenceScore(b) - preferenceScore(a)
  );

  // Deterministic daily selection
  const today = todayUtc();
  const seed = dateToSeed(today);
  const index = seed % sorted.length;

  return formatCve(sorted[index]);
}

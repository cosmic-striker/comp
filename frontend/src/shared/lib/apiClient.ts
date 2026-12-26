import axios from 'axios';
import { useAuthStore, getStoredToken } from "@/shared/modules/auth/authStore";

function isLoopbackHostname(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return host === "localhost" || host === "127.0.0.1" || host.endsWith(".localhost");
}

// Browser requests go through the same-origin nginx gateway so every
// frontend host (localhost, 127.0.0.1, event subdomains, LAN hosts) avoids
// cross-origin failures. Server-side rendering keeps using the build-time URL.
function resolveServiceUrl(rawEnvUrl: string | undefined, stripApiSuffix: boolean, serverFallback: string): string {
  let envUrl = rawEnvUrl || "";
  if (stripApiSuffix && envUrl.endsWith('/api')) {
    envUrl = envUrl.slice(0, -4);
  }
  if (typeof window === "undefined") {
    return envUrl || serverFallback;
  }
  if (!envUrl || isLoopbackHostname(window.location.hostname)) {
    return window.location.origin;
  }
  try {
    if (isLoopbackHostname(new URL(envUrl).hostname)) {
      return window.location.origin;
    }
  } catch {
    return window.location.origin;
  }
  return envUrl;
}

function resolveApiBaseUrl(): string {
  return resolveServiceUrl(
    process.env.NEXT_PUBLIC_COMPETITION_API_URL || process.env.NEXT_PUBLIC_API_URL,
    true,
    "http://localhost:5002",
  );
}

export const API_BASE_URL = resolveApiBaseUrl();
export const SOCKET_URL = resolveServiceUrl(
  process.env.NEXT_PUBLIC_COMPETITION_SOCKET_URL || process.env.NEXT_PUBLIC_SOCKET_URL,
  false,
  "http://localhost:5002",
);

export function getApiUrl(path: string) {
  let cleanPath = path;
  if (API_BASE_URL.endsWith('/api') && cleanPath.startsWith('/api/')) {
    cleanPath = cleanPath.substring(4);
  }
  return `${API_BASE_URL}${cleanPath.startsWith('/') ? '' : '/'}${cleanPath}`;
}

const appNamespace = process.env.NEXT_PUBLIC_APP_NAMESPACE || 'public';

const apiClient = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
    'x-auth-namespace': appNamespace,
  },
  withCredentials: true, // Send cookies with every request
});

/**
 * Read the value of a cookie by name. Used to copy the `XSRF-TOKEN`
 * cookie (issued by the backend) into the `X-XSRF-TOKEN` request
 * header on state-changing requests.
 */
function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  const match = document.cookie.match(new RegExp('(?:^|; )' + name + '=([^;]*)'));
  return match ? decodeURIComponent(match[1]) : null;
}

let activeCsrfToken: string | null = null;

export function setCsrfToken(token: string) {
  activeCsrfToken = token;
  if (typeof window !== 'undefined') {
    try {
      sessionStorage.setItem('XSRF-TOKEN', token);
    } catch {}
  }
}

export function getCsrfToken(): string | null {
  const fromCookie = readCookie('XSRF-TOKEN');
  if (fromCookie) {
    activeCsrfToken = fromCookie;
    return fromCookie;
  }
  if (activeCsrfToken) return activeCsrfToken;
  if (typeof window !== 'undefined') {
    try {
      const stored = sessionStorage.getItem('XSRF-TOKEN');
      if (stored) {
        activeCsrfToken = stored;
        return stored;
      }
    } catch {}
  }
  return null;
}

const SAFE_METHODS = new Set(['get', 'head', 'options']);

const NO_REFRESH_PATHS = [
  '/auth/me',
  '/auth/refresh',
  '/auth/logout',
  '/auth/login',
  '/auth/register',
  '/auth/verify-otp',
  '/auth/otp/resend',
  '/auth/oauth/complete',
  '/participant/login',
  '/participant/register',
  '/competitions/organizer/login',
];

const LOGIN_RESPONSE_PATHS = [
  '/auth/login',
  '/auth/verify-otp',
  '/auth/oauth/complete',
  '/participant/login',
];

function shouldAttemptRefresh(url?: string): boolean {
  if (!url) return true;
  return !NO_REFRESH_PATHS.some((path) => url.includes(path));
}

function clearCachedCsrfToken() {
  activeCsrfToken = null;
  if (typeof window !== 'undefined') {
    try {
      sessionStorage.removeItem('XSRF-TOKEN');
    } catch {}
  }
}

// Request interceptor: attach CSRF header
// Request interceptor: attach CSRF header & normalize duplicate /api/api
apiClient.interceptors.request.use((config) => {
  if (config.url && config.url.startsWith('/api/api/')) {
    config.url = config.url.replace(/^\/api\/api\//, '/api/');
  }
  // Attach Authorization header if a competition-scoped token exists.
  if (!config.headers.Authorization && typeof window !== "undefined") {
    const token = getStoredToken();
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
  }
  // Attach the double-submit CSRF token on state-changing requests.
  // Safe methods don't need it; the server doesn't require it.
  if (!SAFE_METHODS.has((config.method || 'get').toLowerCase())) {
    const csrf = getCsrfToken();
    if (csrf) {
      config.headers['X-XSRF-TOKEN'] = csrf;
      config.headers['X-CSRF-TOKEN'] = csrf;
    }
  }
  return config;
});

// Response interceptor: handle 401 by attempting token refresh
let isRefreshing = false;
let refreshFailed = false;
let failedQueue: Array<{
  resolve: (value: unknown) => void;
  reject: (reason?: unknown) => void;
}> = [];

export function resetRefreshCircuitBreaker() {
  refreshFailed = false;
}

function processQueue(error: unknown, token: string | null = null) {
  failedQueue.forEach((prom) => {
    if (error) {
      prom.reject(error);
    } else {
      prom.resolve(token);
    }
  });
  failedQueue = [];
}

apiClient.interceptors.response.use(
  (response) => {
    const url = response.config?.url || '';
    if (LOGIN_RESPONSE_PATHS.some((path) => url.includes(path))) {
      resetRefreshCircuitBreaker();
      clearCachedCsrfToken();
    } else if (url.includes('/auth/refresh')) {
      resetRefreshCircuitBreaker();
    }
    if (url.includes('/auth/logout') || url.includes('/competitions/organizer/logout')) {
      clearCachedCsrfToken();
    }
    const csrfHeader =
      typeof response.headers?.get === 'function'
        ? response.headers.get('x-csrf-token-value')
        : response.headers?.['x-csrf-token-value'];
    if (csrfHeader) {
      setCsrfToken(String(csrfHeader));
    }
    return response;
  },
  async (error) => {
    const originalRequest = error.config;

    const { isAuthenticated } = useAuthStore.getState();

    // If we get a 401 and haven't already retried, attempt token refresh
    if (error.response?.status === 401) {
      if (refreshFailed && shouldAttemptRefresh(originalRequest?.url)) {
        return Promise.reject(new Error("Session expired. Please log in again."));
      }

      if (
        isAuthenticated &&
        originalRequest &&
        !originalRequest._retry &&
        shouldAttemptRefresh(originalRequest.url)
      ) {
        if (isRefreshing) {
          // Queue this request until refresh completes
          return new Promise((resolve, reject) => {
            failedQueue.push({ resolve, reject });
          }).then(() => {
            return apiClient(originalRequest);
          });
        }

        originalRequest._retry = true;
        isRefreshing = true;

        try {
          const success = await useAuthStore.getState().refreshAccessToken();
          if (success) {
            refreshFailed = false;
            processQueue(null, null);
            return apiClient(originalRequest);
          } else {
            refreshFailed = true;
            processQueue(new Error('Refresh failed'), null);
            return Promise.reject(new Error('Session expired. Please log in again.'));
          }
        } catch (refreshError) {
          refreshFailed = true;
          processQueue(refreshError, null);
          return Promise.reject(new Error('Session expired. Please log in again.'));
        } finally {
          isRefreshing = false;
        }
      }
    }

    // Default error handling
    if (error.response) {
      let message = error.response.data?.message;
      if (!message && error.response.data?.errors) {
        if (Array.isArray(error.response.data.errors)) {
          message = error.response.data.errors.map((e: any) => e.message || e.msg || JSON.stringify(e)).join("; ");
        }
      }
      if (!message && typeof error.response.data === "string") {
        message = error.response.data;
      }
      if (!message) {
        message = error.response.data?.error || 'An unexpected error occurred (' + error.response.status + ')';
      }
      error.message = message;
      return Promise.reject(error);
    }

    return Promise.reject(new Error('Network error — please check your connection'));
  }
);

export default apiClient;


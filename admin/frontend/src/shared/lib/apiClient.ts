import axios from "axios";
import { useAuthStore, getStoredAdminToken } from "@/shared/modules/auth/authStore";

function resolveApiBaseUrl(): string {
  let envUrl = process.env.NEXT_PUBLIC_COMPETITION_CONFIG_API_URL || process.env.NEXT_PUBLIC_API_URL;
  if (envUrl) {
    if (envUrl.endsWith("/api")) {
      envUrl = envUrl.slice(0, -4);
    }
    return envUrl;
  }
  return "http://localhost:5006";
}

export const API_BASE_URL = resolveApiBaseUrl();

export function getApiUrl(path: string) {
  let cleanPath = path;
  if (API_BASE_URL.endsWith("/api") && cleanPath.startsWith("/api/")) {
    cleanPath = cleanPath.substring(4);
  }
  return `${API_BASE_URL}${cleanPath.startsWith("/") ? "" : "/"}${cleanPath}`;
}

const apiClient = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    "Content-Type": "application/json",
    "x-auth-namespace": "competition-config",
  },
  withCredentials: true,
});

apiClient.interceptors.request.use((config) => {
  if (config.url && config.url.startsWith("/api/api/")) {
    config.url = config.url.replace(/^\/api\/api\//, "/api/");
  }
  const token = useAuthStore.getState().token || getStoredAdminToken();
  if (token && !config.headers.Authorization) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;
    const { isAuthenticated } = useAuthStore.getState();

    if (
      error.response?.status === 401 &&
      isAuthenticated &&
      !originalRequest._retry &&
      !originalRequest.url?.includes("/admin/login") &&
      !originalRequest.url?.includes("/organizer/login") &&
      !originalRequest.url?.includes("/admin/me") &&
      !originalRequest.url?.includes("/organizer/me") &&
      !originalRequest.url?.includes("/logout")
    ) {
      originalRequest._retry = true;
      try {
        const success = await useAuthStore.getState().refreshAccessToken();
        if (success) {
          return apiClient(originalRequest);
        }
      } catch {}
    }

    if (error.response) {
      let message = error.response.data?.message;
      if (!message && error.response.data?.error) {
        message = error.response.data.error;
      }
      if (message) {
        error.message = message;
      }
      return Promise.reject(error);
    }
    return Promise.reject(error);
  }
);

export default apiClient;

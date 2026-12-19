import axios from "axios";
import { getStoredToken } from "@/shared/modules/auth/authStore";

function resolveConfigApiBaseUrl(): string {
  let envUrl =
    process.env.NEXT_PUBLIC_COMPETITION_CONFIG_API_URL ||
    process.env.NEXT_PUBLIC_CONFIG_API_URL;
  if (envUrl) {
    if (envUrl.endsWith("/api")) {
      envUrl = envUrl.slice(0, -4);
    }
    return envUrl;
  }
  return "http://localhost:5006";
}

export const CONFIG_API_BASE_URL = resolveConfigApiBaseUrl();

const configApiClient = axios.create({
  baseURL: CONFIG_API_BASE_URL,
  headers: {
    "Content-Type": "application/json",
    "x-auth-namespace": "competition-config",
  },
  withCredentials: true,
});

configApiClient.interceptors.request.use((config) => {
  if (config.url && config.url.startsWith("/api/api/")) {
    config.url = config.url.replace(/^\/api\/api\//, "/api/");
  }
  const token = getStoredToken();
  if (token && !config.headers.Authorization) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

export default configApiClient;

import axios, { AxiosRequestConfig } from "axios";
import { resolveBackendBaseUrl } from "@/lib/backend-url";

const api = axios.create({
  baseURL: resolveBackendBaseUrl(),
  headers: { "Content-Type": "application/json" },
  withCredentials: true,
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem("token");
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

const AUTH_PUBLIC_PATHS = [
  "/auth/login",
  "/auth/signup",
  "/auth/refresh",
  "/auth/logout",
  "/auth/forgot-password",
  "/auth/reset-password",
  "/auth/verify-reset-otp",
  "/auth/verify-email",
];

let refreshPromise: Promise<string | null> | null = null;

async function tryRefreshAccessToken(): Promise<string | null> {
  if (!refreshPromise) {
    refreshPromise = axios
      .post<{ access_token?: string }>(
        `${resolveBackendBaseUrl()}/auth/refresh`,
        {},
        { withCredentials: true },
      )
      .then((res) => {
        const nextToken = res.data?.access_token;
        if (nextToken && typeof nextToken === "string") {
          localStorage.setItem("token", nextToken);
          return nextToken;
        }
        return null;
      })
      .catch(() => null)
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
}

function redirectToLogin() {
  localStorage.removeItem("token");
  localStorage.removeItem("user");
  if (
    typeof window !== "undefined" &&
    !window.location.pathname.startsWith("/login") &&
    !window.location.pathname.startsWith("/signup") &&
    !window.location.pathname.startsWith("/forgot-password") &&
    !window.location.pathname.startsWith("/reset-password") &&
    !window.location.pathname.startsWith("/verify-email")
  ) {
    window.location.replace("/login");
  }
}

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const status = error?.response?.status;
    const originalConfig = error?.config as (AxiosRequestConfig & { _retry?: boolean }) | undefined;
    const requestUrl = String(originalConfig?.url || "");
    const isPublicAuthRequest = AUTH_PUBLIC_PATHS.some((path) =>
      requestUrl.includes(path),
    );

    if (status === 401 && !isPublicAuthRequest) {
      if (originalConfig && !originalConfig._retry) {
        originalConfig._retry = true;
        const nextToken = await tryRefreshAccessToken();
        if (nextToken) {
          originalConfig.headers = {
            ...(originalConfig.headers || {}),
            Authorization: `Bearer ${nextToken}`,
          };
          return api(originalConfig);
        }
      }
      redirectToLogin();
    }

    return Promise.reject(error);
  },
);

export default api;

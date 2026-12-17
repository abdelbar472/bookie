"use client";

import { createContext, useContext, useState, useEffect, type ReactNode } from "react";

export interface User {
  id: number;
  username: string;
  email: string;
  full_name: string;
  is_active: boolean;
  is_superuser: boolean;
  bio?: string | null;
  avatar_url?: string | null;
  location?: string | null;
  website?: string | null;
  created_at?: string;
  updated_at?: string;
  followers_count?: number;
  following_count?: number;
  is_following?: boolean;
  is_followed_by?: boolean;
}

interface AuthContextType {
  user: User | null;
  isLoading: boolean;
  isReady: boolean;
  login: (username: string, password: string) => Promise<void>;
  register: (data: {
    email: string;
    username: string;
    password: string;
    full_name?: string;
  }) => Promise<void>;
  logout: () => void;
  refreshUser: () => Promise<void>;
  authenticatedFetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

// Shared across provider instances so parallel 401s trigger one refresh only.
let refreshInFlight: Promise<string | null> | null = null;

async function requestNewAccessToken(): Promise<string | null> {
  const refreshToken = localStorage.getItem("bookie_refresh_token");
  if (!refreshToken) return null;

  try {
    const res = await fetch("/api/bff/core/refresh", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refresh_token: refreshToken }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (!data?.access_token) return null;
    localStorage.setItem("bookie_token", data.access_token);
    if (data.refresh_token) {
      localStorage.setItem("bookie_refresh_token", data.refresh_token);
    }
    return data.access_token as string;
  } catch {
    return null;
  }
}

function refreshAccessToken(): Promise<string | null> {
  if (!refreshInFlight) {
    refreshInFlight = requestNewAccessToken().finally(() => {
      refreshInFlight = null;
    });
  }
  return refreshInFlight;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isReady, setIsReady] = useState(false);

  useEffect(() => {
    const storedUser = localStorage.getItem("bookie_user");
    const storedToken = localStorage.getItem("bookie_token");
    if (storedUser && storedToken) {
      try {
        setUser(JSON.parse(storedUser));
      } catch {
        // ignore corrupt storage
      }
    }
    setIsReady(true);
  }, []);

  const getToken = () => {
    if (typeof localStorage === "undefined") return null;
    return localStorage.getItem("bookie_token");
  };

  const login = async (username: string, password: string) => {
    setIsLoading(true);
    try {
      const res = await fetch("/api/bff/core/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || "Login failed");
      }
      const data = await res.json();
      localStorage.setItem("bookie_token", data.access_token);
      localStorage.setItem("bookie_refresh_token", data.refresh_token);

      // Fetch full profile
      const meRes = await authenticatedFetch("/api/bff/core/me");
      if (meRes.ok) {
        const profile = await meRes.json();
        setUser(profile);
        localStorage.setItem("bookie_user", JSON.stringify(profile));
      }
    } finally {
      setIsLoading(false);
    }
  };

  const register = async (data: {
    email: string;
    username: string;
    password: string;
    full_name?: string;
  }) => {
    setIsLoading(true);
    try {
      const res = await fetch("/api/bff/core/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || "Registration failed");
      }
      await login(data.username, data.password);
    } finally {
      setIsLoading(false);
    }
  };

  const logout = () => {
    localStorage.removeItem("bookie_token");
    localStorage.removeItem("bookie_refresh_token");
    localStorage.removeItem("bookie_user");
    setUser(null);
  };

  // Access tokens expire after 30 minutes. When a request comes back 401 we
  // silently rotate tokens once using the longer-lived refresh token, then
  // replay the request. Concurrent 401s share a single refresh round-trip.
  const authenticatedFetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const token = getToken();
    const headers = new Headers(init?.headers);
    if (token) headers.set("Authorization", `Bearer ${token}`);
    const res = await fetch(input, { ...init, headers });

    if (res.status !== 401) return res;

    const freshToken = await refreshAccessToken();
    if (!freshToken) {
      logout();
      return res;
    }

    const retryHeaders = new Headers(init?.headers);
    retryHeaders.set("Authorization", `Bearer ${freshToken}`);
    return fetch(input, { ...init, headers: retryHeaders });
  };

  const refreshUser = async () => {
    const token = getToken();
    if (!token) return;
    const res = await authenticatedFetch("/api/bff/core/me");
    if (!res.ok) return;
    const profile = (await res.json()) as User;
    setUser(profile);
    localStorage.setItem("bookie_user", JSON.stringify(profile));
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        isReady,
        login,
        register,
        logout,
        refreshUser,
        authenticatedFetch,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}

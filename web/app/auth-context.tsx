"use client";

import { createContext, useContext, useState, useEffect, type ReactNode } from "react";

interface User {
  id: number;
  username: string;
  email: string;
  full_name: string;
  is_active: boolean;
  is_superuser: boolean;
}

interface AuthContextType {
  user: User | null;
  isLoading: boolean;
  login: (username: string, password: string) => Promise<void>;
  register: (data: {
    email: string;
    username: string;
    password: string;
    full_name?: string;
  }) => Promise<void>;
  logout: () => void;
  authenticatedFetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(false);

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
  }, []);

  const getToken = () => localStorage.getItem("bookie_token");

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

  const authenticatedFetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const token = getToken();
    const headers = new Headers(init?.headers);
    if (token) headers.set("Authorization", `Bearer ${token}`);
    return fetch(input, { ...init, headers });
  };

  return (
    <AuthContext.Provider
      value={{ user, isLoading, login, register, logout, authenticatedFetch }}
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

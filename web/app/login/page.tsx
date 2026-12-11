"use client";

import { useState } from "react";
import Link from "next/link";
import { useAuth } from "@/app/auth-context";

export default function LoginPage() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const { login } = useAuth();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      await login(username, password);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="wrap" style={{ maxWidth: 420, margin: "60px auto" }}>
      <Link href="/" className="brand" style={{ textDecoration: "none", color: "inherit", display: "block", marginBottom: 24 }}>
        Bookie
      </Link>
      <h1>Log in</h1>
      {error && (
        <div
          role="alert"
          style={{
            background: "#fdecea",
            border: "1px solid #c0392b",
            color: "#c0392b",
            padding: "10px",
            borderRadius: 6,
            marginBottom: 16,
            fontSize: 14,
          }}
        >
          {error}
        </div>
      )}
      <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 14, color: "#6b625b" }}>
          Email / Username
          <input
            name="username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            required
            autoComplete="username"
            style={{
              padding: "10px 12px",
              border: "1px solid #e7dfd6",
              borderRadius: 6,
              fontSize: 14,
              background: "#fff",
            }}
          />
        </label>
        <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 14, color: "#6b625b" }}>
          Password
          <input
            name="password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            autoComplete="current-password"
            style={{
              padding: "10px 12px",
              border: "1px solid #e7dfd6",
              borderRadius: 6,
              fontSize: 14,
              background: "#fff",
            }}
          />
        </label>
        <button
          type="submit"
          disabled={loading}
          className="btn"
          style={{ width: "100%" }}
        >
          {loading ? "Signing in…" : "Sign in"}
        </button>
      </form>
      <p className="muted" style={{ marginTop: 16, fontSize: 14 }}>
        Don't have an account?{" "}
        <Link href="/register" style={{ color: "#8b4e2f", fontWeight: 600 }}>
          Register
        </Link>
      </p>
    </div>
  );
}

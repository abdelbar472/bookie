"use client";

import { useState } from "react";
import Link from "next/link";
import { useAuth } from "@/app/auth-context";

export default function RegisterPage() {
  const [email, setEmail] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const { register } = useAuth();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      await register({ email, username, password, full_name: fullName || undefined });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Registration failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="wrap" style={{ maxWidth: 420, margin: "60px auto" }}>
      <Link href="/" className="brand" style={{ textDecoration: "none", color: "inherit", display: "block", marginBottom: 24 }}>
        Bookie
      </Link>
      <h1>Create an account</h1>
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
          Full name
          <input
            name="full_name"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            autoComplete="name"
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
          Email
          <input
            name="email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            autoComplete="email"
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
          Username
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
            minLength={6}
            autoComplete="new-password"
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
          {loading ? "Creating account…" : "Create account"}
        </button>
      </form>
      <p className="muted" style={{ marginTop: 16, fontSize: 14 }}>
        Already have an account?{" "}
        <Link href="/login" style={{ color: "#8b4e2f", fontWeight: 600 }}>
          Sign in
        </Link>
      </p>
    </div>
  );
}

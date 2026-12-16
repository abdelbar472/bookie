"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/app/auth-context";
import BrandMark from "@/components/brand-mark";

export default function LoginPage() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const { login } = useAuth();
  const router = useRouter();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      await login(username, password);
      router.push("/books");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-shell">
      <aside className="auth-brand-panel">
        <Link href="/" className="brand">
          <BrandMark />
          <span className="brand-wordmark">Bookie</span>
        </Link>

        <div>
          <span className="eyebrow">Welcome back</span>
          <h2>Your next great read is waiting.</h2>
          <p>
            Sign in to pick up where you left off, follow authors, and get
            recommendations tuned to what you love.
          </p>
        </div>

        <ul className="auth-features">
          <li>
            <span className="check" aria-hidden="true">
              ✓
            </span>
            Personalised book recommendations
          </li>
          <li>
            <span className="check" aria-hidden="true">
              ✓
            </span>
            Follow authors and series
          </li>
          <li>
            <span className="check" aria-hidden="true">
              ✓
            </span>
            One shelf for English and Arabic reading
          </li>
        </ul>

        <p className="auth-footnote">A calm place to find your next book.</p>
      </aside>

      <div className="auth-card">
        <div className="auth-card-head">
          <h1>Log in</h1>
          <p>Enter your email or username and password.</p>
        </div>

        {error ? (
          <div className="alert alert-error" role="alert" style={{ marginBottom: 18 }}>
            {error}
          </div>
        ) : null}

        <form className="form" onSubmit={handleSubmit}>
          <label className="field">
            <span>Email or username</span>
            <input
              className="input"
              name="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
              autoComplete="username"
              placeholder="you@example.com"
            />
          </label>

          <label className="field">
            <span>Password</span>
            <input
              className="input"
              name="password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              autoComplete="current-password"
              placeholder="••••••••"
            />
          </label>

          <button type="submit" disabled={loading} className="btn btn-block">
            {loading ? "Signing in…" : "Sign in"}
          </button>
        </form>

        <p className="auth-switch">
          New to Bookie? <Link href="/register">Create an account</Link>
        </p>
      </div>
    </div>
  );
}

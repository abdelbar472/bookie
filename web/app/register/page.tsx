"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/app/auth-context";
import BrandMark from "@/components/brand-mark";

export default function RegisterPage() {
  const [email, setEmail] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const { register } = useAuth();
  const router = useRouter();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      await register({ email, username, password, full_name: fullName || undefined });
      router.push("/books");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Registration failed");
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
          <span className="eyebrow">Join Bookie</span>
          <h2>Build a shelf that feels like yours.</h2>
          <p>
            Create a free account to save books, follow authors, and discover
            stories in English and Arabic.
          </p>
        </div>

        <ul className="auth-features">
          <li>
            <span className="check" aria-hidden="true">
              ✓
            </span>
            Free to join, no credit card
          </li>
          <li>
            <span className="check" aria-hidden="true">
              ✓
            </span>
            Smart recommendations from day one
          </li>
          <li>
            <span className="check" aria-hidden="true">
              ✓
            </span>
            English and Arabic catalogues
          </li>
        </ul>

        <p className="auth-footnote">Your reading life, thoughtfully organised.</p>
      </aside>

      <div className="auth-card">
        <div className="auth-card-head">
          <h1>Create an account</h1>
          <p>It takes less than a minute.</p>
        </div>

        {error ? (
          <div className="alert alert-error" role="alert" style={{ marginBottom: 18 }}>
            {error}
          </div>
        ) : null}

        <form className="form" onSubmit={handleSubmit}>
          <div className="form-row">
            <label className="field">
              <span>Full name</span>
              <input
                className="input"
                name="full_name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                autoComplete="name"
                placeholder="Ada Lovelace"
              />
            </label>
            <label className="field">
              <span>Username</span>
              <input
                className="input"
                name="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                required
                autoComplete="username"
                placeholder="ada_reads"
              />
            </label>
          </div>

          <label className="field">
            <span>Email</span>
            <input
              className="input"
              name="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              autoComplete="email"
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
              minLength={6}
              autoComplete="new-password"
              placeholder="At least 6 characters"
            />
          </label>
          <p className="form-help">Use at least 6 characters.</p>

          <button type="submit" disabled={loading} className="btn btn-block">
            {loading ? "Creating account…" : "Create account"}
          </button>
        </form>

        <p className="auth-switch">
          Already have an account? <Link href="/login">Sign in</Link>
        </p>
      </div>
    </div>
  );
}

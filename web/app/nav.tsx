"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "./auth-context";
import { useTheme } from "./theme-context";
import BrandMark from "@/components/brand-mark";

function SearchIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="11" cy="11" r="7" stroke="currentColor" strokeWidth="2" />
      <path d="m20 20-3.6-3.6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function SunIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="4.2" stroke="currentColor" strokeWidth="1.8" />
      <path
        d="M12 2.6v2.2M12 19.2v2.2M2.6 12h2.2M19.2 12h2.2M5.4 5.4l1.6 1.6M17 17l1.6 1.6M18.6 5.4 17 7M7 17l-1.6 1.6"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

function MoonIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M20.5 14.4A8.6 8.6 0 0 1 9.6 3.5a8.6 8.6 0 1 0 10.9 10.9Z"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function initials(value: string) {
  const clean = value.trim();
  if (!clean) return "?";
  const parts = clean.split(/[\s._-]+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

export default function Nav() {
  const pathname = usePathname();
  const router = useRouter();
  const { user, logout } = useAuth();
  const { resolvedTheme, setTheme } = useTheme();
  const [query, setQuery] = useState("");

  const isActive = (href: string) => pathname === href || pathname.startsWith(href + "/");

  function submitSearch(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const q = query.trim();
    router.push(q ? `/books?search=${encodeURIComponent(q)}` : "/books");
  }

  return (
    <>
      <Link href="/" className="brand" aria-label="Bookie home">
        <BrandMark />
        <span className="brand-wordmark">Bookie</span>
      </Link>

      <nav className="nav-links" aria-label="Main navigation">
        <Link href="/" className={`nav-link${isActive("/") ? " active" : ""}`}>
          Home
        </Link>
        <Link href="/books" className={`nav-link${isActive("/books") ? " active" : ""}`}>
          Books
        </Link>
        <Link href="/authors" className={`nav-link${isActive("/authors") ? " active" : ""}`}>
          Authors
        </Link>
        <Link href="/series" className={`nav-link${isActive("/series") ? " active" : ""}`}>
          Series
        </Link>
        <Link
          href="/books?language=ar"
          className={`nav-link${pathname.includes("language=ar") ? " active" : ""}`}
        >
          العربية
        </Link>
      </nav>

      <form className="header-search" role="search" onSubmit={submitSearch}>
        <span className="search-icon">
          <SearchIcon />
        </span>
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search books…"
          aria-label="Search books"
        />
      </form>

      <div className="header-actions">
        <button
          type="button"
          className="icon-btn"
          onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
          aria-label={resolvedTheme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
          title={resolvedTheme === "dark" ? "Light mode" : "Dark mode"}
        >
          {resolvedTheme === "dark" ? <SunIcon /> : <MoonIcon />}
        </button>

        {user ? (
          <div className="user-chip">
            <Link
              href="/profile"
              className="user-profile-link"
              title={`Open ${user.username}'s profile`}
              aria-label={`Open ${user.username}'s profile`}
            >
              <span className="user-name">{user.full_name || user.username}</span>
              <span
                className="avatar"
                aria-hidden="true"
                style={
                  user.avatar_url
                    ? {
                        backgroundImage: `url(${user.avatar_url})`,
                        backgroundSize: "cover",
                        backgroundPosition: "center",
                        color: "transparent",
                      }
                    : undefined
                }
              >
                {initials(user.full_name || user.username)}
              </span>
            </Link>
            <button type="button" className="nav-link" onClick={logout}>
              Log out
            </button>
          </div>
        ) : (
          <>
            <Link href="/login" className="btn btn-ghost btn-sm">
              Log in
            </Link>
            <Link href="/register" className="btn btn-sm">
              Sign up
            </Link>
          </>
        )}
      </div>
    </>
  );
}

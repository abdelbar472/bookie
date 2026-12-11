"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "./auth-context";
import { useTheme } from "./theme-context";

export default function Nav() {
  const pathname = usePathname();
  const { user, logout } = useAuth();
  const { theme, setTheme, resolvedTheme } = useTheme();

  const isActive = (href: string) => pathname === href || pathname.startsWith(href + "/");
  const themeIcon = resolvedTheme === "dark" ? "☀️" : "🌙";

  const authLinks = user ? (
    <>
      <span className="muted">{user.username}</span>
      <button
        onClick={logout}
        className="nav-link"
        style={{ background: "transparent", color: "inherit", cursor: "pointer", padding: 0 }}
      >
        Logout
      </button>
      <a href="http://localhost:3000" target="_blank" rel="noreferrer" className="nav-link">
        Grafana
      </a>
    </>
  ) : (
    <>
      <Link href="/login" className="nav-link">
        Login
      </Link>
      <Link href="/register" className="nav-link">
        Register
      </Link>
    </>
  );

  return (
    <nav aria-label="Main navigation">
      <Link href="/" className={`nav-link${isActive("/") ? " active" : ""}`}>
        Home
      </Link>
      <Link href="/books" className={`nav-link${isActive("/books") ? " active" : ""}`}>
        Books
      </Link>
      <Link href="/books?language=en" className={`nav-link${pathname.includes("language=en") ? " active" : ""}`}>
        English
      </Link>
      <Link href="/books?language=ar" className={`nav-link${pathname.includes("language=ar") ? " active" : ""}`}>
        Arabic
      </Link>
      <Link href="/books?language=" className={`nav-link${pathname === "/books" ? " active" : ""}`}>
        All
      </Link>
      <button
        onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
        className="nav-link"
        title="Toggle dark mode"
      >
        {themeIcon}
      </button>
      {authLinks}
    </nav>
  );
}

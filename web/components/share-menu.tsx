"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";

export default function ShareMenu({
  cardHref,
  label = "Share",
  dark = false,
  className = "",
}: {
  cardHref: string;
  label?: string;
  dark?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const flash = (message: string) => {
    setStatus(message);
    window.setTimeout(() => setStatus(""), 2500);
  };

  const copy = async (value: string, message: string) => {
    try {
      await navigator.clipboard.writeText(value);
      flash(message);
    } catch {
      flash("Could not copy — use the share card link.");
    }
  };

  const nativeShare = async () => {
    const url = window.location.href;
    if (navigator.share) {
      try {
        await navigator.share({ title: document.title, url });
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
      }
    }
    await copy(url, "Page link copied.");
  };

  return (
    <div ref={rootRef} className={`sa-root${dark ? " sa-dark" : ""} ${className}`.trim()}>
      <button
        type="button"
        className={`sa-trigger${open ? " active" : ""}`}
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-haspopup="menu"
      >
        <svg aria-hidden="true" viewBox="0 0 24 24" className="sa-icon" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="18" cy="5" r="3" />
          <circle cx="6" cy="12" r="3" />
          <circle cx="18" cy="19" r="3" />
          <path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4" />
        </svg>
        {label}
      </button>

      {open ? (
        <div className="sa-menu" role="menu" aria-label="Share options">
          <button type="button" role="menuitem" onClick={() => void nativeShare()}>
            Share this page
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => void copy(window.location.href, "Page link copied.")}
          >
            Copy page link
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => void copy(`${window.location.origin}${cardHref}`, "Share card link copied.")}
          >
            Copy share card link
          </button>
          <Link role="menuitem" href={cardHref} onClick={() => setOpen(false)}>
            Open share card →
          </Link>
        </div>
      ) : null}

      {status ? (
        <span className="sa-status" role="status">
          {status}
        </span>
      ) : null}
    </div>
  );
}

"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Icon } from "@/components/icons";

export default function ShareMenu({
  cardHref,
  ogUrl,
  label = "Share",
  dark = false,
  className = "",
}: {
  cardHref: string;
  /** Full URL to the SVG Open Graph image for one-tap download. */
  ogUrl?: string;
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
      flash("Could not copy.");
    }
  };

  const nativeShare = async () => {
    const url = window.location.href;
    if (navigator.share) {
      const sharePayload: any = { title: document.title, url };
      if (ogUrl) {
        try {
          const res = await fetch(ogUrl);
          if (res.ok) {
            const blob = await res.blob();
            const file = new File([blob], "bookie-card.svg", { type: "image/svg+xml" });
            sharePayload.files = [file];
            if (navigator.canShare && !navigator.canShare(sharePayload)) {
              delete sharePayload.files;
            }
          }
        } catch {
          // ignore; fall back to url-only share
        }
      }
      try {
        await navigator.share(sharePayload);
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
      }
    }
    await copy(url, "Page link copied.");
  };

  const downloadSvg = async () => {
    if (!ogUrl) return;
    try {
      const res = await fetch(ogUrl);
      if (!res.ok) throw new Error("Could not build the card image.");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "bookie-card.svg";
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      setOpen(false);
      flash("Card SVG downloaded.");
    } catch {
      flash("Could not download card SVG.");
    }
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
        <Icon name="share" className="sa-icon" />
        {label}
      </button>

      {open ? (
        <div className="sa-menu" role="menu" aria-label="Share options">
          <button type="button" role="menuitem" onClick={() => void nativeShare()}>
            Share this page
          </button>
          {ogUrl ? (
            <button
              type="button"
              role="menuitem"
              onClick={() => void downloadSvg()}
            >
              Download card SVG
            </button>
          ) : null}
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
            Open share card
          </Link>
        </div>
      ) : null}

      {status ? (
        <span className="sa-status" role="status">{status}</span>
      ) : null}
    </div>
  );
}

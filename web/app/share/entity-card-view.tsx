"use client";

import { useEffect, useState } from "react";

export type EntityShareParams = {
  variant: "shelf" | "profile";
  title?: string;
  username?: string;
  avatarUrl?: string | null;
  bio?: string;
  count?: string;
  booksRead?: string;
  readingNow?: string;
  pages?: string;
  reviews?: string;
  coverUrls?: string;
  coverTitles?: string;
  visibility?: string;
};

function getInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "B";
  return (words[0][0] + (words.length > 1 ? words[words.length - 1][0] : "")).toUpperCase();
}

function Avatar({ name, avatar }: { name: string; avatar?: string | null }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [avatar]);

  return (
    <span aria-hidden="true" className="rc-avatar">
      {avatar && !failed ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={avatar} alt="" onError={() => setFailed(true)} />
      ) : (
        getInitials(name)
      )}
    </span>
  );
}

function CoverTile({ url, label, index, max }: { url?: string; label: string; index: number; max: number }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [url]);

  return (
    <span className="rc-entity-cover" title={label}>
      {url && !failed ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt={label} onError={() => setFailed(true)} />
      ) : (
        <span className="rc-entity-cover-fallback" aria-hidden="true">
          <span>{label.trim().slice(0, 1).toUpperCase() || "?"}</span>
        </span>
      )}
      <span className="rc-entity-cover-index" aria-hidden="true">
        {index + 1} / {max}
      </span>
    </span>
  );
}

export default function EntityCardView({ params }: { params: EntityShareParams }) {
  const isShelf = params.variant === "shelf";
  const name = params.title || (isShelf ? "My bookshelf" : "A Bookie reader");
  const handle = params.username?.replace(/^@/, "") || "";
  const covers = (params.coverUrls || "")
    .split(",")
    .map((url) => url.trim())
    .filter(Boolean)
    .slice(0, isShelf ? 6 : 4);
  const titles = (params.coverTitles || "")
    .split(",")
    .map((title) => title.trim());
  const [copied, setCopied] = useState(false);

  const stats = isShelf
    ? []
    : [
        { value: params.booksRead || "0", label: "Books read" },
        { value: params.readingNow || "0", label: "Reading now" },
        { value: params.pages || "0", label: "Pages" },
        { value: params.reviews || "0", label: "Reviews" },
      ];

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="rc-only-shell">
      <link
        rel="stylesheet"
        href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700;800&family=Fraunces:opsz,wght@9..144,600&display=swap"
      />
      <article className="rc-card rc-entity-card" aria-label={isShelf ? "Shelf share card" : "Profile share card"}>
        <div className="rc-entity-main">
          <header className="rc-entity-header">
            <Avatar name={name} avatar={params.avatarUrl} />
            <div className="rc-person">
              <p className="rc-name">{isShelf ? (handle ? `@${handle}'s shelf` : "Bookie shelf") : name}</p>
              {!isShelf && handle ? <p className="rc-handle">@{handle}</p> : null}
            </div>
            <span className="rc-badge">{isShelf ? "Shelf" : "Reader profile"}</span>
          </header>

          <div className="rc-entity-body">
            <h1 className="rc-entity-title">{name}</h1>
            {isShelf ? (
              <p className="rc-entity-sub">
                {params.count || String(covers.length)} {Number(params.count || covers.length) === 1 ? "book" : "books"}
                {handle ? ` · Curated by @${handle}` : ""}
                {params.visibility === "private" ? " · Private" : ""}
              </p>
            ) : (
              <>
                {params.bio ? <p className="rc-entity-bio">“{params.bio}”</p> : null}
                <div className="rc-entity-stats" aria-label="Reading statistics">
                  {stats.map((stat) => (
                    <div key={stat.label} className="rc-entity-stat">
                      <strong>{stat.value}</strong>
                      <span>{stat.label}</span>
                    </div>
                  ))}
                </div>
              </>
            )}

            <div
              className={`rc-entity-covers${isShelf ? " rc-entity-covers-grid" : " rc-entity-covers-strip"}`}
              aria-label={isShelf ? "Books on this shelf" : "Featured books"}
            >
              {Array.from({ length: isShelf ? 6 : Math.max(4, covers.length) }, (_, i) => (
                <CoverTile
                  key={i}
                  url={covers[i]}
                  label={titles[i] || `${i + 1}`}
                  index={i}
                  max={isShelf ? 6 : Math.max(4, covers.length)}
                />
              ))}
            </div>
          </div>
        </div>

        <footer className="rc-footer">
          <div className="rc-stats">
            <span className="rc-stat">Shared from Bookie</span>
          </div>
          <div className="rc-footer-right">
            <button
              type="button"
              className="rc-like-btn"
              aria-label="Copy share link"
              onClick={() => void copyLink()}
            >
              {copied ? "Link copied" : "Copy link"}
            </button>
          </div>
        </footer>
      </article>
    </div>
  );
}

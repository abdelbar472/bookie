import { NextRequest, NextResponse } from "next/server";
import { ImageResponse } from "next/og";

export const runtime = "edge";

function escapeXml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function wrapText(text: string, maxChars: number, maxLines: number): string[] {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return [];
  const lines: string[] = [];
  let current = "";

  const pushWord = (word: string) => {
    if (word.length > maxChars) {
      for (let i = 0; i < word.length; i += maxChars) {
        const chunk = word.slice(i, i + maxChars);
        if (current) {
          lines.push(current);
          current = "";
        }
        if (lines.length < maxLines) lines.push(chunk);
      }
      return;
    }
    const next = current ? `${current} ${word}` : word;
    if (next.length <= maxChars) {
      current = next;
    } else {
      lines.push(current);
      current = word;
    }
  };

  for (const word of clean.split(" ")) {
    if (lines.length >= maxLines) break;
    pushWord(word);
  }
  if (current && lines.length < maxLines) lines.push(current);

  if (lines.length === maxLines) {
    const joined = clean.replace(/\s+/g, " ");
    const shown = lines.join(" ").replace(/\s+/g, " ").trim();
    if (shown.length < joined.length) {
      const last = lines[maxLines - 1];
      lines[maxLines - 1] = `${last.slice(0, Math.max(0, last.length - 3)).trimEnd()}…`;
    }
  }
  return lines;
}

function svgTextLines(
  lines: string[],
  x: number,
  y: number,
  lineHeight: number,
  attrs: string,
): string {
  return lines
    .map(
      (line, index) =>
        `<text x="${x}" y="${y + index * lineHeight}" ${attrs}>${escapeXml(line)}</text>`,
    )
    .join("\n");
}

/** Render text wrapped in an SVG <a> link when a URL is provided, otherwise plain text. */
function linkedText(
  x: number,
  y: number,
  text: string,
  href: string | null,
  attrs: string,
): string {
  const escaped = escapeXml(text);
  if (!href) return `<text x="${x}" y="${y}" ${attrs}>${escaped}</text>`;
  return `<a href="${escapeXml(href)}"><text x="${x}" y="${y}" ${attrs}>${escaped}</text></a>`;
}

/** Rough width estimate for a text string at a given font size (px). */
function measureText(text: string, fontSize: number): number {
  let width = 0;
  for (const ch of text) {
    width += /[\u4e00-\u9fff\u3040-\u30ff\u3400-\u4dbf\uac00-\ud7af]/.test(ch) ? fontSize * 0.72 : fontSize * 0.5;
  }
  return width;
}

/** Trim text with an ellipsis so it fits within maxWidth at fontSize (px). */
function fitText(text: string, fontSize: number, maxWidth: number): string {
  if (!text) return "";
  if (maxWidth <= 0) return "";
  if (measureText(text, fontSize) <= maxWidth) return text;
  const ellipsis = "…";
  if (measureText(ellipsis, fontSize) >= maxWidth) return ellipsis;
  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (measureText(text.slice(0, mid) + ellipsis, fontSize) <= maxWidth) lo = mid;
    else hi = mid - 1;
  }
  return text.slice(0, lo) + ellipsis;
}

/** Render "on “title” by author" with optional links on book title and author name. Truncates long title/author to fit. */
function linkedTitleLine(
  x: number,
  y: number,
  title: string,
  bookAuthor: string | null,
  bookUrl: string | null,
  authorUrl: string | null,
  maxWidth = 1000,
): string {
  const parts: string[] = [];
  const prefix = `on “`;
  const closer = `”`;
  const by = ` by `;
  const mutedFont = 'font-family="system-ui, sans-serif" font-size="17" fill="#94a3b8"';
  const titleFont = 'font-family="system-ui, sans-serif" font-size="17" font-weight="600" fill="#38bdf8"';

  let cx = x;
  const pw = measureText(prefix, 17);
  parts.push(`<text x="${cx}" y="${y}" ${mutedFont}>${escapeXml(prefix)}</text>`);
  cx += pw;

  const cw = measureText(closer, 17);
  const authorW = bookAuthor ? measureText(by, 17) + measureText(bookAuthor, 17) : 0;
  const titleBudget = maxWidth - pw - cw - authorW;

  let dispTitle = title;
  if (measureText(dispTitle, 17) > titleBudget && titleBudget > 10) {
    dispTitle = fitText(dispTitle, 17, titleBudget);
  }
  const tw = measureText(dispTitle, 17);

  const renderTitle = (tx: number) =>
    bookUrl
      ? `<a href="${escapeXml(bookUrl)}"><text x="${tx}" y="${y}" ${titleFont}>${escapeXml(dispTitle)}</text></a>`
      : `<text x="${tx}" y="${y}" ${titleFont}>${escapeXml(dispTitle)}</text>`;
  parts.push(renderTitle(cx));
  cx += tw;
  parts.push(`<text x="${cx}" y="${y}" ${mutedFont}>${escapeXml(closer)}</text>`);
  cx += cw;

  if (bookAuthor) {
    parts.push(`<text x="${cx}" y="${y}" ${mutedFont}>${escapeXml(by)}</text>`);
    cx += measureText(by, 17);
    let dispAuthor = bookAuthor;
    const authorBudget = maxWidth - cx;
    if (measureText(dispAuthor, 17) > authorBudget && authorBudget > 10) {
      dispAuthor = fitText(dispAuthor, 17, authorBudget);
    }
    const renderAuthor = (ax: number) =>
      authorUrl
        ? `<a href="${escapeXml(authorUrl)}"><text x="${ax}" y="${y}" ${titleFont}>${escapeXml(dispAuthor)}</text></a>`
        : `<text x="${ax}" y="${y}" ${titleFont}>${escapeXml(dispAuthor)}</text>`;
    parts.push(renderAuthor(cx));
  }
  return parts.join("\n");
}

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

/** Embed the cover image in the SVG so the shared/downloaded card is self-contained. */
async function resolveCoverHref(
  coverUrl: string | null,
  isbn: string | null,
  origin: string,
): Promise<string | null> {
  const normalizedCover = coverUrl
    ? coverUrl.startsWith("/")
      ? `${origin}${coverUrl}`
      : coverUrl
    : null;
  const candidates = [
    normalizedCover,
    isbn ? `https://covers.openlibrary.org/b/isbn/${encodeURIComponent(isbn)}-L.jpg?default=false` : null,
  ].filter((url): url is string => Boolean(url && /^https?:\/\//i.test(url)));

  for (const url of candidates) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await fetch(url, {
          signal: AbortSignal.timeout(6000),
          headers: { "User-Agent": "Bookie/1.0", Accept: "image/*" },
        });
        if (!res.ok) continue;
        const contentType = (res.headers.get("content-type") || "").split(";")[0].trim();
        if (!contentType.startsWith("image/")) continue;
        const bytes = new Uint8Array(await res.arrayBuffer());
        if (bytes.byteLength < 1000 || bytes.byteLength > 5_000_000) continue;
        return `data:${contentType};base64,${toBase64(bytes)}`;
      } catch {
        continue;
      }
    }
  }
  return null;
}

function coverPlaceholder(
  x: number,
  y: number,
  width: number,
  height: number,
  title: string,
  author: string,
): string {
  const inset = 8;
  const innerX = x + inset;
  const innerY = y + inset;
  const innerWidth = width - inset * 2;
  const innerHeight = height - inset * 2;
  const titleLines = wrapText(title, Math.floor(innerWidth / 13), 3);

  return `
    <defs>
      <linearGradient id="placeholderCover" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#155e75"/>
        <stop offset="100%" stop-color="#312e81"/>
      </linearGradient>
    </defs>
    <rect x="${x}" y="${y}" width="${width}" height="${height}" rx="22" fill="#1e293b" stroke="#38bdf8" stroke-opacity="0.35" stroke-width="2"/>
    <rect x="${innerX}" y="${innerY}" width="${innerWidth}" height="${innerHeight}" rx="15" fill="url(#placeholderCover)"/>
    <path d="M ${innerX + 16} ${innerY} V ${innerY + innerHeight}" stroke="#e0f2fe" stroke-opacity="0.22" stroke-width="2"/>
    <text x="${innerX + 22}" y="${innerY + 28}" font-family="system-ui, sans-serif" font-size="12" font-weight="700" fill="#bae6fd" letter-spacing="2">BOOKIE • NO COVER</text>
    <text x="${innerX + innerWidth - 14}" y="${innerY + 130}" font-family="Georgia, serif" font-size="104" font-weight="700" fill="#ffffff" fill-opacity="0.12" text-anchor="end">${escapeXml(title.trim().slice(0, 1).toUpperCase() || "?")}</text>
    ${svgTextLines(titleLines, innerX + 22, innerY + 205, 30, 'font-family="Georgia, serif" font-size="23" font-weight="700" fill="#f8fafc"')}
    <text x="${innerX + 22}" y="${innerY + innerHeight - 22}" font-family="system-ui, sans-serif" font-size="14" fill="#cbd5e1">${escapeXml(wrapText(author || "Unknown author", 27, 1)[0] || "")}</text>
  `;
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const type = searchParams.get("type") || "book-finish";
  const title = searchParams.get("title") || "A great book";
  const author = searchParams.get("author") || "Unknown author";
  const bookAuthor = searchParams.get("bookAuthor") || "";
  const username = searchParams.get("username") || "A Bookie reader";
  const rating = searchParams.get("rating") || null;
  const shelfName = searchParams.get("shelf") || "My shelf";
  const bookCount = searchParams.get("count") || null;
  const coverUrl = searchParams.get("cover") || null;
  const coverUrlsRaw = searchParams.get("coverUrls") || "";
  const isbn = searchParams.get("isbn") || null;
  const quote = searchParams.get("quote") || "";
  const date = searchParams.get("date") || "";
  const liked = searchParams.get("liked") === "1" || searchParams.get("liked") === "true";
  const isReply = searchParams.get("reply") === "1" || searchParams.get("reply") === "true";
  const replies = searchParams.get("replies") || null;
  const likes = searchParams.get("likes") || null;
  const usernameUrl = searchParams.get("usernameUrl") || null;
  const bookUrl = searchParams.get("bookUrl") || null;
  const authorUrl = searchParams.get("authorUrl") || null;
  const avatarUrl = searchParams.get("avatarUrl") || null;
  const wantsPng = searchParams.get("format") === "png" || searchParams.get("thumbnail") === "1";

  const origin = new URL(req.url).origin;
  const coverHref = await resolveCoverHref(coverUrl, isbn, origin);
  const hasCover = Boolean(coverHref);

  if (wantsPng) {
    const size = 500;
    const initial = (title || "B").trim().slice(0, 1).toUpperCase() || "B";
    return new ImageResponse(
      (
        <div
          style={{
            width: "100%",
            height: "100%",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            background: "linear-gradient(135deg, #0f172a 0%, #1e293b 100%)",
            overflow: "hidden",
            position: "relative",
          }}
        >
          {coverHref ? (
            <img
              src={coverHref}
              alt=""
              width={size}
              height={size}
              style={{
                width: "100%",
                height: "100%",
                objectFit: "cover",
                objectPosition: "center",
                display: "flex",
              }}
            />
          ) : (
            <div
              style={{
                width: "100%",
                height: "100%",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                background: "linear-gradient(135deg, #155e75 0%, #312e81 100%)",
                color: "#f8fafc",
                fontSize: 180,
                fontWeight: 700,
                fontFamily: "Georgia, serif",
              }}
            >
              {initial}
            </div>
          )}
        </div>
      ),
      { width: size, height: size }
    );
  }

  // Resolve up to 6 cover URLs for shelf cards (comma-separated list).
  const shelfCoverHrefs: string[] = [];
  if (coverUrlsRaw) {
    const urls = coverUrlsRaw.split(",").map((u) => u.trim()).filter(Boolean);
    const origin = new URL(req.url).origin;
    for (const url of urls.slice(0, 6)) {
      try {
        const normalized = url.startsWith("/") ? `${origin}${url}` : url;
        const res = await fetch(normalized, {
          signal: AbortSignal.timeout(6000),
          headers: { "User-Agent": "Bookie/1.0", Accept: "image/*" },
        });
        if (!res.ok) continue;
        const contentType = (res.headers.get("content-type") || "").split(";")[0].trim();
        if (!contentType.startsWith("image/")) continue;
        const bytes = new Uint8Array(await res.arrayBuffer());
        if (bytes.byteLength < 1000 || bytes.byteLength > 5_000_000) continue;
        shelfCoverHrefs.push(`data:${contentType};base64,${toBase64(bytes)}`);
      } catch {
        continue;
      }
    }
  }
  const hasShelfCovers = shelfCoverHrefs.length > 0;

  const ratingNum = rating ? parseFloat(rating) : NaN;
  const hasRating = !isNaN(ratingNum) && ratingNum >= 0 && ratingNum <= 5;
  const stars = hasRating
    ? "★".repeat(Math.floor(ratingNum)) + "☆".repeat(5 - Math.floor(ratingNum))
    : "";
  const starColor = "#fbbf24";

  let content = "";
  if (type === "shelf") {
    const shelfCoverSize = 110;
    const shelfCoverGap = 24;
    const cols = 3;
    const rows = 2;
    const gridW = cols * shelfCoverSize + (cols - 1) * shelfCoverGap;
    const gridX = 600 - gridW / 2;
    const gridY = 300;

    const coverBlocks: string[] = [];
    for (let i = 0; i < shelfCoverHrefs.length; i++) {
      const col = i % cols;
      const row = Math.floor(i / cols);
      if (row >= rows) break;
      const cx = gridX + col * (shelfCoverSize + shelfCoverGap);
      const cy = gridY + row * (shelfCoverSize + shelfCoverGap);
      coverBlocks.push(`
        <rect x="${cx}" y="${cy}" width="${shelfCoverSize}" height="${shelfCoverSize}" rx="12" fill="#1e293b"/>
        <image href="${shelfCoverHrefs[i]}" x="${cx + 6}" y="${cy + 6}" width="${shelfCoverSize - 12}" height="${shelfCoverSize - 12}" preserveAspectRatio="xMidYMid slice"/>
      `);
    }
    const emptySlots = Math.max(0, cols * rows - shelfCoverHrefs.length);
    for (let i = 0; i < emptySlots; i++) {
      const idx = shelfCoverHrefs.length + i;
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      if (row >= rows) break;
      const cx = gridX + col * (shelfCoverSize + shelfCoverGap);
      const cy = gridY + row * (shelfCoverSize + shelfCoverGap);
      coverBlocks.push(`
        <rect x="${cx}" y="${cy}" width="${shelfCoverSize}" height="${shelfCoverSize}" rx="12" fill="#1e293b" opacity="0.3"/>
        <text x="${cx + shelfCoverSize / 2}" y="${cy + shelfCoverSize / 2 + 4}" font-family="system-ui, sans-serif" font-size="12" fill="#64748b" text-anchor="middle">-</text>
      `);
    }

    content = `
      <rect width="1200" height="630" fill="#0f172a"/>
      <rect x="150" y="150" width="900" height="330" rx="24" fill="#1e293b"/>
      <text x="600" y="120" font-family="system-ui, sans-serif" font-size="32" font-weight="800" fill="#38bdf8" text-anchor="middle" letter-spacing="4">📚 Shelf</text>
      ${svgTextLines(wrapText(shelfName, 28, 2), 600, 180, 60, 'font-family="system-ui, sans-serif" font-size="56" font-weight="900" fill="#f8fafc" text-anchor="middle"')}
      ${coverBlocks.join("\n")}
      <text x="600" y="560" font-family="system-ui, sans-serif" font-size="28" fill="#94a3b8" text-anchor="middle">${bookCount ? escapeXml(bookCount) + " books" : shelfCoverHrefs.length + " books"} • @${escapeXml(username)}</text>
      <text x="600" y="595" font-family="system-ui, sans-serif" font-size="20" fill="#94a3b8" text-anchor="middle">Created on Bookie</text>
    `;
  } else if (type === "profile") {
    const displayName = fitText(author || username || "A Bookie reader", 44, 820);
    const bioLines = wrapText(quote || "", 78, 2);
    const profileStats = [
      { value: searchParams.get("booksRead") || "0", label: "BOOKS READ" },
      { value: searchParams.get("readingNow") || "0", label: "READING NOW" },
      { value: searchParams.get("pages") || "0", label: "PAGES" },
      { value: bookCount || "0", label: "REVIEWS" },
    ];
    const nameParts = (author || username || "Reader")
      .replace(/^@/, "")
      .split(/[\s_]+/)
      .filter(Boolean);
    const profileInitials =
      (nameParts[0]?.[0] || "") + (nameParts.length > 1 ? nameParts[nameParts.length - 1][0] : "");
    let avatarHref: string | null = null;
    if (avatarUrl && /^https?:\/\//i.test(avatarUrl)) {
      try {
        const res = await fetch(avatarUrl, { signal: AbortSignal.timeout(4000) });
        if (res.ok) {
          const ct = (res.headers.get("content-type") || "").split(";")[0].trim();
          if (ct.startsWith("image/")) {
            const bytes = new Uint8Array(await res.arrayBuffer());
            if (bytes.byteLength >= 100 && bytes.byteLength <= 2_000_000) {
              avatarHref = `data:${ct};base64,${toBase64(bytes)}`;
            }
          }
        }
      } catch {
        // fall back to initials
      }
    }
    const stripCovers = shelfCoverHrefs.slice(0, 4).map((href, index) => {
      const cx = 150 + index * 230;
      return `
        <rect x="${cx}" y="420" width="100" height="130" rx="10" fill="#1e293b"/>
        <image href="${href}" x="${cx + 5}" y="425" width="90" height="120" preserveAspectRatio="xMidYMid slice"/>
      `;
    });

    content = `
      <defs>
        <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#0f172a"/>
          <stop offset="100%" stop-color="#172554"/>
        </linearGradient>
        <clipPath id="avatarClipP"><circle cx="190" cy="185" r="52"/></clipPath>
      </defs>
      <rect width="1200" height="630" fill="url(#bg)"/>
      <circle cx="1080" cy="70" r="180" fill="#A855F7" opacity="0.08"/>
      <circle cx="60" cy="580" r="160" fill="#38bdf8" opacity="0.07"/>
      <rect x="90" y="70" width="1020" height="490" rx="32" fill="#111827" stroke="#334155" stroke-width="1.5"/>
      <circle cx="190" cy="185" r="52" fill="#1e293b" stroke="#FACC15" stroke-width="2"/>
      <text x="190" y="196" font-family="system-ui, sans-serif" font-size="30" font-weight="800" fill="#FACC15" text-anchor="middle">${escapeXml((profileInitials || "B").toUpperCase())}</text>
      ${avatarHref ? `<image href="${avatarHref}" x="138" y="133" width="104" height="104" clip-path="url(#avatarClipP)"/>` : ""}
      <text x="268" y="172" font-family="Georgia, serif" font-size="44" font-weight="700" fill="#f8fafc">${escapeXml(displayName)}</text>
      <text x="268" y="210" font-family="system-ui, sans-serif" font-size="20" fill="#94a3b8">@${escapeXml(username.replace(/^@/, "") || "reader")}</text>
      <rect x="920" y="152" width="150" height="32" rx="16" fill="#401f2c" stroke="#FDA4AF" stroke-width="1"/>
      <text x="995" y="173" font-family="system-ui, sans-serif" font-size="12" font-weight="700" fill="#FFC1C8" text-anchor="middle" letter-spacing="1.5">READER PROFILE</text>
      ${bioLines.length ? svgTextLines(bioLines, 150, 290, 38, 'font-family="Georgia, serif" font-size="28" font-style="italic" fill="#e2e8f0"') : ""}
      ${profileStats.map((stat, i) => {
        const sx = 150 + i * 230;
        return `
          <text x="${sx}" y="378" font-family="system-ui, sans-serif" font-size="36" font-weight="800" fill="#FACC15">${escapeXml(stat.value)}</text>
          <text x="${sx}" y="402" font-family="system-ui, sans-serif" font-size="12" font-weight="700" fill="#94a3b8" letter-spacing="2">${escapeXml(stat.label)}</text>
        `;
      }).join("\n")}
      ${stripCovers.join("\n")}
      <text x="1080" y="590" font-family="system-ui, sans-serif" font-size="20" font-weight="700" fill="#64748b" text-anchor="end">bookie</text>
    `;
  } else if (type === "goal") {
    content = `
      <rect width="1200" height="630" fill="#0f172a"/>
      <rect x="150" y="150" width="900" height="330" rx="24" fill="#1e293b"/>
      <text x="600" y="220" font-family="system-ui, sans-serif" font-size="32" font-weight="800" fill="#38bdf8" text-anchor="middle" letter-spacing="4">🎯 Reading Goal</text>
      <text x="600" y="320" font-family="system-ui, sans-serif" font-size="64" font-weight="900" fill="#f8fafc" text-anchor="middle">${escapeXml(bookCount || "12")} books</text>
      <text x="600" y="380" font-family="system-ui, sans-serif" font-size="28" fill="#94a3b8" text-anchor="middle">Completed by @${escapeXml(username)}</text>
      <text x="600" y="460" font-family="system-ui, sans-serif" font-size="20" fill="#94a3b8" text-anchor="middle">Tracked on Bookie</text>
    `;
  } else if (type === "comment" || type === "quote" || type === "reply") {
    const panelX = 60;
    const panelY = 60;
    const panelW = 1080;
    const panelH = 550;
    const textX = panelX + 34;

    // Cover on the right: centered 280x380 book cover with a framed shadow
    const coverX = 800;
    const coverY = 130;
    const coverW = 280;
    const coverH = 380;

    const quoteText = quote || title;
    const quoteFontSize = 38;
    const quoteLineHeight = 46;
    // Constrain the quote to the space between the left text column and the cover
    // so wrapped lines never run underneath the book cover on the right.
    const quoteAvailableWidth = coverX - textX - 34;
    const quoteMaxChars = Math.max(10, Math.floor(quoteAvailableWidth / (quoteFontSize * 0.4)));
    const quoteLines = wrapText(quoteText, quoteMaxChars, 3);
    const label = isReply || type === "reply" ? "Reply" : "Review";

    // Reviewer avatar + username (top-left branding / user context)
    const avatarX = 90;
    const avatarY = 120;
    const avatarSize = 64;
    const nameX = avatarX + avatarSize + 18;

    // Maroon badge directly under the username
    const badgeW = 150;
    const badgeH = 24;
    const badgeX = nameX;
    const badgeY = avatarY + avatarSize + 16;
    const statsY = badgeY + badgeH + 30;

    // Fixed bottom stack; quote grows upward from the title line
    const titleY = 495;
    const starsY = 525;
    const dateY = 565;
    const footerY = panelY + panelH - 25;
    const quoteY = titleY - 14 - (quoteLines.length - 1) * quoteLineHeight;
    const titleMaxWidth = coverX - textX - 34;

    const statsParts: string[] = [];
    if (replies) statsParts.push(`💬 ${escapeXml(replies)} replies`);
    if (likes) statsParts.push(`♥ ${escapeXml(likes)} likes`);
    const statsLine = statsParts.length ? statsParts.join("  •  ") : "";

    const parts = (username || author || "Reader").split(/[\s_]+/);
    const avatarInitials = parts.map((p) => p[0]).join("").toUpperCase().slice(0, 2) || "R";
    const avatarBlock = `
      <!-- Fallback initials always render first so a missing/failed avatar still shows something -->
      <circle cx="${avatarX + avatarSize / 2}" cy="${avatarY + avatarSize / 2}" r="${avatarSize / 2}" fill="#1e293b" stroke="#FACC15" stroke-width="2"/>
      <text x="${avatarX + avatarSize / 2}" y="${avatarY + avatarSize / 2 + 7}" font-family="system-ui, sans-serif" font-size="22" font-weight="800" fill="#FACC15" text-anchor="middle">${escapeXml(avatarInitials)}</text>
      ${avatarUrl ? `<image href="${avatarUrl}" x="${avatarX}" y="${avatarY}" width="${avatarSize}" height="${avatarSize}" clip-path="url(#avatarClipD)"/>` : ""}`;

    const maxNameWidth = coverX - 34 - nameX;
    const displayName = fitText(author || username || "A Bookie reader", 22, maxNameWidth);
    const nameBlock = linkedText(nameX, avatarY + 28, escapeXml(displayName), usernameUrl, 'font-family="system-ui, sans-serif" font-size="22" font-weight="700" fill="#f8fafc"');
    const usernameBlock = username ? linkedText(nameX, avatarY + 56, `@${fitText(username, 16, maxNameWidth)}`, usernameUrl, 'font-family="system-ui, sans-serif" font-size="16" fill="#94a3b8"') : "";

    // Maroon pill badge: REVIEW / REPLY — crisp #FDA4AF text on maroon with a subtle border
    const badgeBlock = `
      <rect x="${badgeX}" y="${badgeY}" width="${badgeW}" height="${badgeH}" rx="12" fill="#7f1d1d" stroke="#FDA4AF" stroke-width="1" stroke-opacity="0.9"/>
      <text x="${badgeX + badgeW / 2}" y="${badgeY + 18}" font-family="system-ui, sans-serif" font-size="13" font-weight="700" fill="#FDA4AF" text-anchor="middle" letter-spacing="1.2">${escapeXml(label.toUpperCase())}</text>
    `;

    const statsBlock = statsLine ? `<text x="${textX}" y="${statsY}" font-family="system-ui, sans-serif" font-size="16" fill="#94a3b8">${statsLine}</text>` : "";

    const quoteBlock = svgTextLines(quoteLines, textX, quoteY, quoteLineHeight, 'font-family="Georgia, \'Times New Roman\', serif" font-size="38" font-weight="700" fill="#f8fafc"');

    const ratingStars = hasRating
      ? "★".repeat(Math.floor(ratingNum)) + "☆".repeat(5 - Math.floor(ratingNum))
      : "";
    const likedBlock = liked
      ? `<rect x="${textX + 220}" y="${starsY - 22}" width="96" height="30" rx="15" fill="#7f1d1d"/><text x="${textX + 268}" y="${starsY}" font-family="system-ui, sans-serif" font-size="16" fill="#FDA4AF" font-weight="700" text-anchor="middle">♥ Liked</text>`
      : "";
    const starsBlock = hasRating
      ? `<g><text x="${textX}" y="${starsY}" font-family="system-ui, sans-serif" font-size="26" fill="#FACC15" font-weight="800">${ratingStars}</text><text x="${textX + 150}" y="${starsY}" font-family="system-ui, sans-serif" font-size="17" fill="#94a3b8">${escapeXml(rating!)}/5</text>${likedBlock}</g>`
      : "";
    const dateBlock = date ? `<text x="${textX}" y="${dateY}" font-family="system-ui, sans-serif" font-size="15" fill="#94a3b8">${escapeXml(date)}</text>` : "";

    const coverBlock = hasCover
      ? `
      <defs>
        <linearGradient id="coverBackdrop" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#38bdf8" stop-opacity="0"/>
          <stop offset="100%" stop-color="#A855F7" stop-opacity="0.12"/>
        </linearGradient>
        <filter id="coverShadowD" x="-20%" y="-20%" width="140%" height="140%">
          <feDropShadow dx="0" dy="8" stdDeviation="14" flood-opacity="0.45"/>
        </filter>
        <clipPath id="coverClipD">
          <rect x="${coverX}" y="${coverY}" width="${coverW}" height="${coverH}" rx="14"/>
        </clipPath>
      </defs>
      <rect x="${coverX - 10}" y="${coverY - 10}" width="${coverW + 20}" height="${coverH + 20}" rx="22" fill="#0f172a" filter="url(#coverShadowD)"/>
      <rect x="${coverX}" y="${coverY}" width="${coverW}" height="${coverH}" rx="14" fill="#1e293b"/>
      <image href="${coverHref!}" x="${coverX}" y="${coverY}" width="${coverW}" height="${coverH}" preserveAspectRatio="xMidYMid slice" clip-path="url(#coverClipD)"/>
      <rect x="${coverX}" y="${coverY}" width="${coverW}" height="${coverH}" rx="14" fill="url(#coverBackdrop)" opacity="0.6"/>`
      : coverPlaceholder(coverX, coverY, coverW, coverH, title, bookAuthor || author);

    content = `
      <defs>
        <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#0f172a"/>
          <stop offset="100%" stop-color="#172554"/>
        </linearGradient>
        <radialGradient id="glowTopLeft" cx="0%" cy="0%" r="70%">
          <stop offset="0%" stop-color="#A855F7" stop-opacity="0.18"/>
          <stop offset="100%" stop-color="#A855F7" stop-opacity="0"/>
        </radialGradient>
        <radialGradient id="glowBottomRight" cx="100%" cy="100%" r="70%">
          <stop offset="0%" stop-color="#38bdf8" stop-opacity="0.12"/>
          <stop offset="100%" stop-color="#38bdf8" stop-opacity="0"/>
        </radialGradient>
        <filter id="blur80" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="40"/>
        </filter>
        <clipPath id="avatarClipD"><circle cx="${avatarX + avatarSize / 2}" cy="${avatarY + avatarSize / 2}" r="${avatarSize / 2}"/></clipPath>
      </defs>
      <rect width="1200" height="630" fill="url(#bg)"/>
      <circle cx="1080" cy="70" r="180" fill="url(#glowTopLeft)" filter="url(#blur80)"/>
      <circle cx="60" cy="580" r="160" fill="url(#glowBottomRight)" filter="url(#blur80)"/>
      <rect x="${panelX}" y="${panelY}" width="${panelW}" height="${panelH}" rx="40" fill="#111827" fill-opacity="0.92" filter="url(#panelShadow)"/>
      <rect x="${panelX}" y="${panelY}" width="${panelW}" height="${panelH}" rx="40" fill="none" stroke="url(#panelBorder)" stroke-width="1.5"/>
      <defs>
        <linearGradient id="panelBorder" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="rgba(255,255,255,0.12)"/>
          <stop offset="60%" stop-color="rgba(255,255,255,0.02)"/>
          <stop offset="100%" stop-color="rgba(255,255,255,0)"/>
        </linearGradient>
      </defs>
      ${avatarBlock}
      ${nameBlock}
      ${usernameBlock}
      ${badgeBlock}
      ${statsBlock}
      ${quoteBlock}
      ${coverBlock}
      ${linkedTitleLine(textX, titleY, title, bookAuthor, bookUrl, authorUrl, titleMaxWidth)}
      ${starsBlock}
      ${dateBlock}
      <text x="${textX}" y="${footerY}" font-family="system-ui, sans-serif" font-size="14" fill="#64748b" letter-spacing="1">bookie.app</text>
      <text x="1110" y="590" font-family="system-ui, sans-serif" font-size="20" font-weight="700" fill="#64748b" text-anchor="end">bookie</text>
    `;

  } else {
    const panelX = 430;
    const panelW = 650;
    const centerX = panelX + panelW / 2;
    const titleLines = wrapText(title, 18, 2);
    const titleY = titleLines.length > 1 ? 300 : 325;
    const authorLine = bookAuthor || author;

    const coverBlock = hasCover
      ? `
      <defs>
        <clipPath id="coverClipBf">
          <rect x="110" y="115" width="270" height="400" rx="16"/>
        </clipPath>
      </defs>
      <rect x="102" y="107" width="286" height="416" rx="20" fill="#1e293b" stroke="#334155" stroke-width="2" filter="url(#coverShadow)"/>
      <image href="${coverHref!}" x="110" y="115" width="270" height="400" preserveAspectRatio="xMidYMid slice" clip-path="url(#coverClipBf)"/>`
      : coverPlaceholder(110, 115, 270, 400, title, authorLine);

    const badgesY = 425;
    const ratingBlock = hasRating
      ? `
      <text x="${centerX}" y="${badgesY}" font-family="system-ui, sans-serif" font-size="30" fill="${starColor}" font-weight="700" text-anchor="middle">${stars}</text>
      <text x="${centerX}" y="${badgesY + 28}" font-family="system-ui, sans-serif" font-size="18" fill="#cbd5e1" text-anchor="middle">${escapeXml(rating!)}/5</text>`
      : "";
    const likedBlock = liked
      ? `
      <rect x="${centerX - 52}" y="${badgesY + (hasRating ? 42 : -10)}" width="104" height="34" rx="17" fill="#3b1d2a"/>
      <text x="${centerX}" y="${badgesY + (hasRating ? 65 : 13)}" font-family="system-ui, sans-serif" font-size="18" fill="#fb7185" font-weight="700" text-anchor="middle">♥ Liked</text>`
      : "";

    content = `
      <defs>
        <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#0f172a"/>
          <stop offset="100%" stop-color="#172554"/>
        </linearGradient>
      </defs>
      <rect width="1200" height="630" fill="url(#bg)"/>
      <circle cx="1080" cy="70" r="180" fill="#38bdf8" opacity="0.05"/>
      <circle cx="60" cy="580" r="160" fill="#818cf8" opacity="0.05"/>
      ${coverBlock}
      <rect x="${panelX}" y="95" width="${panelW}" height="450" rx="28" fill="#111827" fill-opacity="0.75" stroke="#334155" stroke-width="1"/>
      <text x="${centerX}" y="165" font-family="system-ui, sans-serif" font-size="26" font-weight="800" fill="#38bdf8" text-anchor="middle" letter-spacing="4">✅ FINISHED READING</text>
      ${svgTextLines(titleLines, centerX, titleY, 56, 'font-family="Georgia, \'Times New Roman\', serif" font-size="48" font-weight="700" fill="#f8fafc" text-anchor="middle"')}
      <text x="${centerX}" y="385" font-family="system-ui, sans-serif" font-size="24" fill="#94a3b8" text-anchor="middle">by ${linkedText(centerX - measureText(authorLine, 24) / 2, 385, escapeXml(authorLine), authorUrl, 'font-size="24" fill="#94a3b8"')}</text>
      ${ratingBlock}
      ${likedBlock}
      <text x="${centerX}" y="525" font-family="system-ui, sans-serif" font-size="20" fill="#cbd5e1" text-anchor="middle">${linkedText(centerX - measureText(`@${username} on Bookie`, 20) / 2, 525, `@${escapeXml(username)} on Bookie`, usernameUrl, 'font-size="20" fill="#cbd5e1"')}</text>
      <text x="1110" y="590" font-family="system-ui, sans-serif" font-size="20" font-weight="700" fill="#64748b" text-anchor="end">bookie</text>
    `;
  }

  const svg = `
    <svg width="1200" height="630" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <filter id="coverShadow" x="-20%" y="-20%" width="140%" height="140%">
          <feDropShadow dx="0" dy="4" stdDeviation="6" flood-opacity="0.35"/>
        </filter>
        <filter id="panelShadow" x="-30%" y="-30%" width="160%" height="160%">
          <feDropShadow dx="0" dy="16" stdDeviation="24" flood-opacity="0.4"/>
        </filter>
      </defs>
      ${content}
    </svg>
  `;

  return new NextResponse(svg, {
    headers: {
      "content-type": "image/svg+xml",
      "cache-control": "no-store",
    },
  });
}

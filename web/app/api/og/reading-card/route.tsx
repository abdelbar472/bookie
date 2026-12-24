import { NextRequest, NextResponse } from "next/server";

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

/** Render "on “title” by author" with optional links on book title and author name. */
function linkedTitleLine(
  x: number,
  y: number,
  title: string,
  bookAuthor: string | null,
  bookUrl: string | null,
  authorUrl: string | null,
): string {
  const parts: string[] = [];
  const prefix = `on “`;
  parts.push(`<text x="${x}" y="${y}" font-family="system-ui, sans-serif" font-size="17" fill="#94a3b8">${escapeXml(prefix)}</text>`);
  let cx = x + measureText(prefix, 17);
  if (bookUrl) {
    parts.push(`<a href="${escapeXml(bookUrl)}"><text x="${cx}" y="${y}" font-family="system-ui, sans-serif" font-size="17" font-weight="600" fill="#38bdf8">${escapeXml(title)}</text></a>`);
  } else {
    parts.push(`<text x="${cx}" y="${y}" font-family="system-ui, sans-serif" font-size="17" font-weight="600" fill="#38bdf8">${escapeXml(title)}</text>`);
  }
  cx += measureText(title, 17);
  const closer = `”`;
  parts.push(`<text x="${cx}" y="${y}" font-family="system-ui, sans-serif" font-size="17" fill="#94a3b8">${escapeXml(closer)}</text>`);
  cx += measureText(closer, 17);
  if (bookAuthor) {
    const by = ` by `;
    parts.push(`<text x="${cx}" y="${y}" font-family="system-ui, sans-serif" font-size="17" fill="#94a3b8">${escapeXml(by)}</text>`);
    cx += measureText(by, 17);
    if (authorUrl) {
      parts.push(`<a href="${escapeXml(authorUrl)}"><text x="${cx}" y="${y}" font-family="system-ui, sans-serif" font-size="17" font-weight="600" fill="#38bdf8">${escapeXml(bookAuthor)}</text></a>`);
    } else {
      parts.push(`<text x="${cx}" y="${y}" font-family="system-ui, sans-serif" font-size="17" font-weight="600" fill="#38bdf8">${escapeXml(bookAuthor)}</text>`);
    }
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
  const coverHref = await resolveCoverHref(coverUrl, isbn, new URL(req.url).origin);
  const hasCover = Boolean(coverHref);

  const ratingNum = rating ? parseFloat(rating) : NaN;
  const hasRating = !isNaN(ratingNum) && ratingNum >= 0 && ratingNum <= 5;
  const stars = hasRating
    ? "★".repeat(Math.floor(ratingNum)) + "☆".repeat(5 - Math.floor(ratingNum))
    : "";
  const starColor = "#fbbf24";

  let content = "";
  if (type === "shelf") {
    content = `
      <rect width="1200" height="630" fill="#0f172a"/>
      <rect x="150" y="150" width="900" height="330" rx="24" fill="#1e293b"/>
      <text x="600" y="220" font-family="system-ui, sans-serif" font-size="32" font-weight="800" fill="#38bdf8" text-anchor="middle" letter-spacing="4">📚 Shelf</text>
      ${svgTextLines(wrapText(shelfName, 28, 2), 600, 320, 60, 'font-family="system-ui, sans-serif" font-size="56" font-weight="900" fill="#f8fafc" text-anchor="middle"')}
      <text x="600" y="390" font-family="system-ui, sans-serif" font-size="28" fill="#94a3b8" text-anchor="middle">${bookCount ? escapeXml(bookCount) + " books" : "books"} • @${escapeXml(username)}</text>
      <text x="600" y="460" font-family="system-ui, sans-serif" font-size="20" fill="#94a3b8" text-anchor="middle">Created on Bookie</text>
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
    const quoteLines = wrapText(quote || title, 44, 4);
    const label = isReply || type === "reply" ? "Reply" : "Review";
    const labelIcon = isReply || type === "reply" ? "↩" : "💬";

    const avatarX = 90;
    const avatarY = 120;
    const avatarSize = 64;
    const nameX = avatarX + avatarSize + 18;
    const coverX = panelX + panelW - 340;
    const coverY = 130;
    const coverW = 280;
    const coverH = 380;

    const statsParts: string[] = [];
    if (replies) statsParts.push(`💬 ${escapeXml(replies)} replies`);
    if (likes) statsParts.push(`♥ ${escapeXml(likes)} likes`);
    const statsLine = statsParts.length ? statsParts.join("  •  ") : "";

    const badgeY = panelY + panelH - 85;

    const badges: string[] = [];
    if (hasRating) {
      badges.push(`<text x="${textX}" y="${badgeY}" font-family="system-ui, sans-serif" font-size="26" fill="#FACC15" font-weight="800">${stars}</text>`);
      badges.push(`<text x="${textX + 150}" y="${badgeY}" font-family="system-ui, sans-serif" font-size="17" fill="#94a3b8">${escapeXml(rating!)}/5</text>`);
    }
    if (liked) {
      badges.push(`<rect x="${textX + 220}" y="${badgeY - 22}" width="96" height="30" rx="15" fill="#7f1d1d"/>`);
      badges.push(`<text x="${textX + 268}" y="${badgeY}" font-family="system-ui, sans-serif" font-size="16" fill="#FDA4AF" font-weight="700" text-anchor="middle">♥ Liked</text>`);
    }
    const badgeBlock = badges.length ? `<g>${badges.join("")}</g>` : "";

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

    const parts = (author || username || "Reader").split(/[\s_]+/);
    const avatarInitials = parts.map((p) => p[0]).join("").toUpperCase().slice(0, 2) || "R";
    const avatarBlock = avatarUrl
      ? `<image href="${avatarUrl}" x="${avatarX}" y="${avatarY}" width="${avatarSize}" height="${avatarSize}" clip-path="url(#avatarClipD)"/>`
      : `<circle cx="${avatarX + avatarSize / 2}" cy="${avatarY + avatarSize / 2}" r="${avatarSize / 2}" fill="#1e293b" stroke="#FACC15" stroke-width="2"/><text x="${avatarX + avatarSize / 2}" y="${avatarY + avatarSize / 2 + 7}" font-family="system-ui, sans-serif" font-size="22" font-weight="800" fill="#FACC15" text-anchor="middle">${escapeXml(avatarInitials)}</text>`;

    const titleY = panelY + panelH - 115;
    const dateY = panelY + panelH - 45;

    const quoteBlock = svgTextLines(quoteLines, textX, panelY + panelH - 175, 46, 'font-family="Georgia, \'Times New Roman\', serif" font-size="38" font-weight="700" fill="#f8fafc"');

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
      ${linkedText(nameX, avatarY + 28, escapeXml(author || username || "A Bookie reader"), usernameUrl, 'font-family="system-ui, sans-serif" font-size="22" font-weight="700" fill="#f8fafc"')}
      ${username ? `<text x="${nameX}" y="${avatarY + 56}" font-family="system-ui, sans-serif" font-size="16" fill="#94a3b8">@${escapeXml(username)}</text>` : ""}
      <rect x="${nameX}" y="${avatarY + avatarSize + 16}" width="150" height="24" rx="12" fill="#7f1d1d" stroke="#FDA4AF" stroke-width="1" stroke-opacity="0.9"/>
      <text x="${nameX + 75}" y="${avatarY + avatarSize + 34}" font-family="system-ui, sans-serif" font-size="13" font-weight="700" fill="#FDA4AF" text-anchor="middle" letter-spacing="1.2">${escapeXml(label.toUpperCase())}</text>
      ${statsLine ? `<text x="${textX}" y="${avatarY + avatarSize + 70}" font-family="system-ui, sans-serif" font-size="16" fill="#94a3b8">${statsLine}</text>` : ""}
      ${quoteBlock}
      ${coverBlock}
      ${linkedTitleLine(textX, titleY, title, bookAuthor, bookUrl, authorUrl)}
      ${badgeBlock.replace('y="${panelY + panelH - 74}"', 'y="${badgeY}"').replace('y="${panelY + panelH - 98}"', 'y="${badgeY - 22}"')}
      ${date ? `<text x="${textX}" y="${dateY}" font-family="system-ui, sans-serif" font-size="15" fill="#94a3b8">${escapeXml(date)}</text>` : ""}
      <text x="${textX}" y="${panelY + panelH - 25}" font-family="system-ui, sans-serif" font-size="14" fill="#64748b" letter-spacing="1">bookie.app</text>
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
      "cache-control": "public, max-age=3600",
    },
  });
}

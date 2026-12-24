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
  const quote = searchParams.get("quote") || "";
  const date = searchParams.get("date") || "";
  const liked = searchParams.get("liked") === "1" || searchParams.get("liked") === "true";
  const isReply = searchParams.get("reply") === "1" || searchParams.get("reply") === "true";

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
    const hasCover = Boolean(coverUrl);
    const panelX = hasCover ? 390 : 90;
    const panelW = hasCover ? 720 : 1020;
    const textX = panelX + 44;
    const maxChars = hasCover ? 28 : 42;
    const quoteLines = wrapText(quote || title, maxChars, hasCover ? 5 : 4);
    const label = isReply || type === "reply" ? "Reply on Bookie" : "Review on Bookie";
    const labelIcon = isReply || type === "reply" ? "↩" : "💬";
    const nameLine = author || (username ? `@${username}` : "A Bookie reader");
    const metaParts = [nameLine, username && nameLine !== `@${username}` ? `@${username}` : "", date].filter(Boolean);
    const byLine = metaParts.map(escapeXml).join("  •  ");
    const titleLine = wrapText(`on “${title}”${bookAuthor ? ` by ${bookAuthor}` : ""}`, hasCover ? 38 : 58, 1)[0] || "";

    const badges: string[] = [];
    if (hasRating) {
      badges.push(`<text x="${textX}" y="0" font-family="system-ui, sans-serif" font-size="28" fill="${starColor}" font-weight="700">${stars}</text>`);
      badges.push(`<text x="${textX + 170}" y="0" font-family="system-ui, sans-serif" font-size="20" fill="#cbd5e1">${escapeXml(rating!)}/5</text>`);
    }
    if (liked) {
      const likedX = hasRating ? textX + 245 : textX;
      badges.push(`<rect x="${likedX}" y="-24" width="96" height="34" rx="17" fill="#3b1d2a"/>`);
      badges.push(`<text x="${likedX + 48}" y="0" font-family="system-ui, sans-serif" font-size="18" fill="#fb7185" font-weight="700" text-anchor="middle">♥ Liked</text>`);
    }
    const badgeY = 455;
    const badgeBlock = badges.length
      ? `<g transform="translate(0, ${badgeY})">${badges.join("")}</g>`
      : "";

    const coverBlock = hasCover
      ? `
      <defs>
        <linearGradient id="coverFade" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#334155" stop-opacity="0.4"/>
          <stop offset="100%" stop-color="#020617" stop-opacity="0.8"/>
        </linearGradient>
        <clipPath id="coverClip">
          <rect x="90" y="115" width="250" height="370" rx="18"/>
        </clipPath>
      </defs>
      <rect x="82" y="107" width="266" height="386" rx="22" fill="#1e293b" stroke="#334155" stroke-width="2"/>
      <image href="${escapeXml(coverUrl!)}" x="90" y="115" width="250" height="370" preserveAspectRatio="xMidYMid slice" clip-path="url(#coverClip)"/>
      <rect x="90" y="115" width="250" height="370" rx="18" fill="url(#coverFade)" opacity="0.15"/>`
      : `
      <defs>
        <linearGradient id="accent" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#38bdf8" stop-opacity="0.28"/>
          <stop offset="100%" stop-color="#818cf8" stop-opacity="0.08"/>
        </linearGradient>
      </defs>
      <rect x="90" y="110" width="10" height="410" rx="5" fill="#38bdf8"/>
      <text x="1040" y="220" font-family="Georgia, serif" font-size="220" fill="url(#accent)" text-anchor="end">“</text>`;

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
      <rect x="${panelX}" y="95" width="${panelW}" height="430" rx="28" fill="#111827" fill-opacity="0.72" stroke="#334155" stroke-width="1"/>
      <text x="${textX}" y="150" font-family="system-ui, sans-serif" font-size="24" font-weight="800" fill="#38bdf8" letter-spacing="3">${labelIcon} ${escapeXml(label.toUpperCase())}</text>
      ${svgTextLines(quoteLines, textX, 225, 48, 'font-family="Georgia, \'Times New Roman\', serif" font-size="38" font-weight="600" fill="#f8fafc"')}
      <text x="${textX}" y="${badgeY + 55}" font-family="system-ui, sans-serif" font-size="20" fill="#cbd5e1">${byLine}</text>
      <text x="${textX}" y="${badgeY + 88}" font-family="system-ui, sans-serif" font-size="18" fill="#94a3b8">${escapeXml(titleLine)}</text>
      ${badgeBlock}
      <text x="1110" y="585" font-family="system-ui, sans-serif" font-size="20" font-weight="700" fill="#64748b" text-anchor="end">bookie</text>
    `;
  } else {
    const hasCover = Boolean(coverUrl);
    const panelX = hasCover ? 430 : 120;
    const panelW = hasCover ? 650 : 960;
    const centerX = panelX + panelW / 2;
    const titleLines = wrapText(title, hasCover ? 18 : 28, 2);
    const titleY = titleLines.length > 1 ? 300 : 325;
    const authorLine = bookAuthor || author;

    const coverBlock = hasCover
      ? `
      <defs>
        <clipPath id="coverClip">
          <rect x="110" y="115" width="270" height="400" rx="18"/>
        </clipPath>
      </defs>
      <rect x="102" y="107" width="286" height="416" rx="22" fill="#1e293b" stroke="#334155" stroke-width="2"/>
      <image href="${escapeXml(coverUrl!)}" x="110" y="115" width="270" height="400" preserveAspectRatio="xMidYMid slice" clip-path="url(#coverClip)"/>`
      : `
      <defs>
        <linearGradient id="accent" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#38bdf8" stop-opacity="0.28"/>
          <stop offset="100%" stop-color="#818cf8" stop-opacity="0.08"/>
        </linearGradient>
      </defs>
      <rect x="120" y="110" width="10" height="410" rx="5" fill="#38bdf8"/>
      <text x="1040" y="220" font-family="Georgia, serif" font-size="220" fill="url(#accent)" text-anchor="end">“</text>`;

    const badgesY = 440;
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
      <rect x="${panelX}" y="95" width="${panelW}" height="430" rx="28" fill="#111827" fill-opacity="0.72" stroke="#334155" stroke-width="1"/>
      <text x="${centerX}" y="165" font-family="system-ui, sans-serif" font-size="26" font-weight="800" fill="#38bdf8" text-anchor="middle" letter-spacing="4">✅ FINISHED READING</text>
      ${svgTextLines(titleLines, centerX, titleY, 56, 'font-family="Georgia, \'Times New Roman\', serif" font-size="48" font-weight="700" fill="#f8fafc" text-anchor="middle"')}
      <text x="${centerX}" y="385" font-family="system-ui, sans-serif" font-size="24" fill="#94a3b8" text-anchor="middle">by ${escapeXml(authorLine)}</text>
      ${ratingBlock}
      ${likedBlock}
      <text x="${centerX}" y="555" font-family="system-ui, sans-serif" font-size="20" fill="#cbd5e1" text-anchor="middle">@${escapeXml(username)} on Bookie</text>
      <text x="1110" y="585" font-family="system-ui, sans-serif" font-size="20" font-weight="700" fill="#64748b" text-anchor="end">bookie</text>
    `;
  }

  const svg = `
    <svg width="1200" height="630" xmlns="http://www.w3.org/2000/svg">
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

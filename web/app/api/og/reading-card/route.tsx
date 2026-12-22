import { NextRequest, NextResponse } from "next/server";

export const runtime = "edge";

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const type = searchParams.get("type") || "book-finish";
  const title = searchParams.get("title") || "A great book";
  const author = searchParams.get("author") || "Unknown author";
  const username = searchParams.get("username") || "A Bookie reader";
  const rating = searchParams.get("rating") || null;
  const shelfName = searchParams.get("shelf") || "My shelf";
  const bookCount = searchParams.get("count") || null;
  const coverUrl = searchParams.get("cover") || null;

  // Build a simple SVG image that works reliably without external dependencies
  const stars = rating ? "★".repeat(Math.floor(parseFloat(rating))) + "☆".repeat(5 - Math.floor(parseFloat(rating))) : "★★★★☆";
  const starColor = rating ? "#fbbf24" : "#94a3b8";

  let content = "";
  if (type === "shelf") {
    content = `
      <rect width="1200" height="630" fill="#0f172a"/>
      <rect x="150" y="150" width="900" height="330" rx="24" fill="#1e293b"/>
      <text x="600" y="220" font-family="system-ui, sans-serif" font-size="32" font-weight="800" fill="#38bdf8" text-anchor="middle" letter-spacing="4">📚 Shelf</text>
      <text x="600" y="320" font-family="system-ui, sans-serif" font-size="56" font-weight="900" fill="#f8fafc" text-anchor="middle">${escapeXml(shelfName)}</text>
      <text x="600" y="380" font-family="system-ui, sans-serif" font-size="28" fill="#94a3b8" text-anchor="middle">${bookCount ? bookCount + " books" : "books"} • @${escapeXml(username)}</text>
      <text x="600" y="460" font-family="system-ui, sans-serif" font-size="20" fill="#94a3b8" text-anchor="middle">Created on Bookie</text>
    `;
  } else if (type === "goal") {
    content = `
      <rect width="1200" height="630" fill="#0f172a"/>
      <rect x="150" y="150" width="900" height="330" rx="24" fill="#1e293b"/>
      <text x="600" y="220" font-family="system-ui, sans-serif" font-size="32" font-weight="800" fill="#38bdf8" text-anchor="middle" letter-spacing="4">🎯 Reading Goal</text>
      <text x="600" y="320" font-family="system-ui, sans-serif" font-size="64" font-weight="900" fill="#f8fafc" text-anchor="middle">${bookCount || "12"} books</text>
      <text x="600" y="380" font-family="system-ui, sans-serif" font-size="28" fill="#94a3b8" text-anchor="middle">Completed by @${escapeXml(username)}</text>
      <text x="600" y="460" font-family="system-ui, sans-serif" font-size="20" fill="#94a3b8" text-anchor="middle">Tracked on Bookie</text>
    `;
  } else {
    // book-finish
    content = `
      ${coverUrl ? `<image href="${escapeXml(coverUrl)}" x="150" y="150" width="300" height="450" preserveAspectRatio="cover"/>` : ""}
      <rect x="${coverUrl ? 490 : 150}" y="150" width="${coverUrl ? 560 : 900}" height="330" rx="24" fill="#1e293b"/>
      <text x="${coverUrl ? 770 : 450}" y="240" font-family="system-ui, sans-serif" font-size="32" font-weight="800" fill="#38bdf8" text-anchor="middle" letter-spacing="4">✅ Finished Reading</text>
      <text x="${coverUrl ? 770 : 450}" y="330" font-family="system-ui, sans-serif" font-size="48" font-weight="900" fill="#f8fafc" text-anchor="middle" dominant-baseline="middle">${escapeXml(title)}</text>
      <text x="${coverUrl ? 770 : 450}" y="390" font-family="system-ui, sans-serif" font-size="24" fill="#94a3b8" text-anchor="middle">by ${escapeXml(author)}</text>
      ${rating ? `
      <text x="${coverUrl ? 770 : 450}" y="440" font-family="system-ui, sans-serif" font-size="28" fill="${starColor}" font-weight="700" text-anchor="middle">${stars}</text>
      <text x="${coverUrl ? 770 : 450}" y="470" font-family="system-ui, sans-serif" font-size="20" fill="#94a3b8" text-anchor="middle">${rating}/5</text>
      ` : ""}
      <text x="${coverUrl ? 770 : 450}" y="${rating ? 520 : 480}" font-family="system-ui, sans-serif" font-size="22" fill="#94a3b8" text-anchor="middle">Finished by @${escapeXml(username)}</text>
      <text x="600" y="580" font-family="system-ui, sans-serif" font-size="18" fill="#94a3b8" text-anchor="middle">Share your reading on Bookie</text>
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

function escapeXml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

import { NextRequest, NextResponse } from "next/server";

const CORE_API_URL = (process.env.CORE_API_URL || "http://127.0.0.1:8000").replace(/\/$/, "");
const CATALOGUE_API_URL = (process.env.CATALOGUE_API_URL || "http://127.0.0.1:8001").replace(/\/$/, "");

interface GoodreadsRow {
  "Book Id"?: string;
  Title?: string;
  Author?: string;
  "Author l-f"?: string;
  ISBN?: string;
  ISBN13?: string;
  "My Rating"?: string;
  "Average Rating"?: string;
  Publisher?: string;
  Binding?: string;
  "Number of Pages"?: string;
  "Year Published"?: string;
  "Original Publication Year"?: string;
  "Date Read"?: string;
  "Date Added"?: string;
  Bookshelves?: string;
  "My Review"?: string;
}

function parseGoodreadsCsv(csvText: string): GoodreadsRow[] {
  const lines = csvText.split(/\r?\n/);
  if (lines.length < 2) return [];

  // Parse header
  const headerLine = lines[0];
  const headers = headerLine.split(",").map((h) => h.replace(/^"|"$/g, "").trim());

  const rows: GoodreadsRow[] = [];
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;

    // Simple CSV parser handling quoted fields
    const fields: string[] = [];
    let current = "";
    let inQuotes = false;
    for (let j = 0; j < line.length; j++) {
      const ch = line[j];
      if (ch === '"') {
        if (inQuotes && j + 1 < line.length && line[j + 1] === '"') {
          current += '"';
          j++; // skip escaped quote
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === "," && !inQuotes) {
        fields.push(current);
        current = "";
      } else {
        current += ch;
      }
    }
    fields.push(current);

    const row: GoodreadsRow = {};
    headers.forEach((h, idx) => {
      if (fields[idx] !== undefined) {
        (row as any)[h] = fields[idx].replace(/^"|"$/g, "").trim();
      }
    });
    rows.push(row);
  }

  return rows;
}

function cleanIsbn(isbn?: string): string | null {
  if (!isbn) return null;
  const cleaned = isbn.replace(/[^0-9Xx]/g, "");
  if (cleaned.length === 10 || cleaned.length === 13) return cleaned;
  return null;
}

export async function POST(req: NextRequest) {
  try {
    const auth = req.headers.get("authorization");
    if (!auth) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    }

    const formData = await req.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "No file uploaded" }, { status: 400 });
    }

    const csvText = await file.text();
    const rows = parseGoodreadsCsv(csvText);

    if (rows.length === 0) {
      return NextResponse.json({ error: "No valid rows found in CSV" }, { status: 400 });
    }

    const results: Array<{
      title: string;
      author: string;
      isbn: string | null;
      status: "imported" | "skipped" | "error";
      detail?: string;
    }> = [];

    // Create or find a "Goodreads Import" shelf for the user
    let shelfId: number | null = null;
    try {
      const shelfRes = await fetch(`${CORE_API_URL}/api/v1/social/shelves`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: auth,
        },
        body: JSON.stringify({
          name: "Goodreads Import",
          visibility: "private",
        }),
      });
      if (shelfRes.ok) {
        const shelf = await shelfRes.json();
        shelfId = shelf.id;
      } else {
        // Shelf might already exist; try to find it
        const shelvesRes = await fetch(`${CORE_API_URL}/api/v1/social/shelves/me`, {
          headers: { Authorization: auth },
        });
        if (shelvesRes.ok) {
          const shelves = await shelvesRes.json();
          const existing = (shelves as any[]).find((s: any) => s.name === "Goodreads Import");
          if (existing) shelfId = existing.id;
        }
      }
    } catch {}

    // Process each row
    for (const row of rows) {
      const title = row.Title || "";
      const author = row.Author || "";
      const isbn = cleanIsbn(row.ISBN13 || row.ISBN);

      if (!title) {
        results.push({ title, author, isbn: null, status: "skipped", detail: "No title" });
        continue;
      }

      // Try to find the book in the catalogue
      let bookId: string | null = null;
      let bookFound = false;

      if (isbn) {
        try {
          const bookRes = await fetch(
            `${CATALOGUE_API_URL}/api/v1/catalogue/books/${encodeURIComponent(isbn)}`,
            { cache: "no-store" },
          );
          if (bookRes.ok) {
            const book = await bookRes.json();
            bookId = book.id;
            bookFound = true;
          }
        } catch {}
      }

      if (!bookFound && title) {
        try {
          const searchRes = await fetch(
            `${CATALOGUE_API_URL}/api/v1/catalogue/books/search?q=${encodeURIComponent(title)}&limit=5`,
            { cache: "no-store" },
          );
          if (searchRes.ok) {
            const searchData = await searchRes.json();
            const match = (searchData.items || []).find(
              (b: any) =>
                b.title.toLowerCase() === title.toLowerCase() ||
                b.title.toLowerCase().includes(title.toLowerCase()),
            );
            if (match) {
              bookId = match.id;
              bookFound = true;
            }
          }
        } catch {}
      }

      if (!bookFound) {
        // Try to ingest the book via catalogue
        try {
          const ingestRes = await fetch(
            `${CATALOGUE_API_URL}/api/v1/catalogue/books/ingest`,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ query: `${title} ${author}`, limit: 5 }),
            },
          );
          if (ingestRes.ok) {
            const ingestData = await ingestRes.json();
            const match = (ingestData.items || []).find(
              (b: any) =>
                b.title.toLowerCase() === title.toLowerCase() ||
                b.title.toLowerCase().includes(title.toLowerCase()),
            );
            if (match) {
              bookId = match.id;
              bookFound = true;
            }
          }
        } catch {}
      }

      if (!bookId) {
        results.push({ title, author, isbn, status: "skipped", detail: "Book not found in catalogue" });
        continue;
      }

      // Add to shelf
      if (shelfId) {
        try {
          await fetch(`${CORE_API_URL}/api/v1/social/shelves/${shelfId}/items`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: auth,
            },
            body: JSON.stringify({
              isbn: isbn || bookId,
              position: 0,
            }),
          });
        } catch {}
      }

      // Add rating if present
      const myRating = parseFloat(row["My Rating"] || "0");
      if (!isNaN(myRating) && myRating > 0) {
        try {
          await fetch(`${CORE_API_URL}/api/v1/social/ratings/${encodeURIComponent(isbn || bookId)}`, {
            method: "PUT",
            headers: {
              "Content-Type": "application/json",
              Authorization: auth,
            },
            body: JSON.stringify({ rating: myRating }),
          });
        } catch {}
      }

      // Add review if present
      const myReview = row["My Review"];
      if (myReview && myReview.trim().length > 0) {
        try {
          await fetch(`${CORE_API_URL}/api/v1/social/reviews`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: auth,
            },
            body: JSON.stringify({
              isbn: isbn || bookId,
              title: `Review of ${title}`,
              content: myReview,
            }),
          });
        } catch {}
      }

      results.push({ title, author, isbn, status: "imported" });
    }

    const imported = results.filter((r) => r.status === "imported").length;
    return NextResponse.json({
      total: rows.length,
      imported,
      skipped: rows.length - imported,
      results,
    });
  } catch (err: any) {
    console.error("Goodreads import error:", err);
    return NextResponse.json(
      { error: err.message || "Import failed" },
      { status: 500 },
    );
  }
}

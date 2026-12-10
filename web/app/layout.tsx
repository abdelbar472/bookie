import type { Metadata } from "next";
import "./globals.css";

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "Bookie",
    template: "%s | Bookie",
  },
  description: "Discover books, authors, and series. Global and Arabic/MENA catalog.",
  alternates: {
    canonical: "/",
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <div className="wrap">
          <header>
            <a className="brand" href="/">Bookie</a>
            <p className="muted">Discover books in English and Arabic.</p>
          </header>
          <main>{children}</main>
        </div>
      </body>
    </html>
  );
}

import type { Metadata } from "next";
import "./globals.css";
import Nav from "./nav";
import BackToTop from "./back-to-top";
import { ThemeProvider } from "./theme-context";
import { AuthProvider } from "./auth-context";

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
    <html lang="en" suppressHydrationWarning>
      <body>
        <ThemeProvider>
          <AuthProvider>
            <div className="wrap">
              <header>
                <a className="brand" href="/">Bookie</a>
                <p className="tagline">Discover books in English and Arabic.</p>
                <Nav />
              </header>
              <main>{children}</main>
              <BackToTop />
            </div>
          </AuthProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}

import type { Metadata, Viewport } from "next";
import "./globals.css";
import Nav from "./nav";
import BackToTop from "./back-to-top";
import SiteFooter from "@/components/site-footer";
import { ThemeProvider } from "./theme-context";
import { AuthProvider } from "./auth-context";

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "Bookie — Discover your next favourite book",
    template: "%s | Bookie",
  },
  description:
    "Discover books, authors, and series in English and Arabic. Semantic search, smart recommendations, and a curated global catalogue.",
  applicationName: "Bookie",
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    siteName: "Bookie",
    title: "Bookie — Discover your next favourite book",
    description:
      "A book-first discovery platform for global English and Arabic readers.",
    locale: "en_US",
    alternateLocale: ["ar_AR"],
  },
  twitter: {
    card: "summary",
    title: "Bookie — Discover your next favourite book",
    description:
      "A book-first discovery platform for global English and Arabic readers.",
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#FAF6EE" },
    { media: "(prefers-color-scheme: dark)", color: "#14152B" },
  ],
};

const themeScript = `(function(){try{var t=localStorage.getItem('bookie-theme')||'light';var d=t==='dark'||(t==='system'&&window.matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.setAttribute('data-theme',d?'dark':'light');}catch(e){}})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        <ThemeProvider>
          <AuthProvider>
            <header className="site-header">
              <div className="container header-inner">
                <Nav />
              </div>
            </header>
            <main className="container page-main">{children}</main>
            <SiteFooter />
            <BackToTop />
          </AuthProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}

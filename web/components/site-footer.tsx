import Link from "next/link";
import BrandMark from "@/components/brand-mark";

export default function SiteFooter() {
  const year = new Date().getFullYear();

  return (
    <footer className="site-footer">
      <div className="container footer-inner">
        <div className="footer-brand">
          <Link className="brand" href="/">
            <BrandMark />
            <span className="brand-wordmark">Bookie</span>
          </Link>
          <p>
            A book-first discovery platform for global English and Arabic readers.
            Semantic search, recommendations, and a catalogue built to last.
          </p>
        </div>

        <div className="footer-col">
          <h4>Catalogue</h4>
          <div className="footer-links">
            <Link href="/books">All books</Link>
            <Link href="/authors">Authors</Link>
            <Link href="/series">Series</Link>
            <Link href="/books?language=en">English books</Link>
            <Link href="/books?language=ar">Arabic books</Link>
          </div>
        </div>

        <div className="footer-col">
          <h4>Account</h4>
          <div className="footer-links">
            <Link href="/login">Log in</Link>
            <Link href="/register">Create account</Link>
          </div>
        </div>

        <div className="footer-col">
          <h4>Platform</h4>
          <div className="footer-links">
            <a href="http://localhost:8001/docs" target="_blank" rel="noreferrer">
              Catalogue API
            </a>
            <a href="http://localhost:8002/docs" target="_blank" rel="noreferrer">
              Discovery API
            </a>
            <a href="http://localhost:3000" target="_blank" rel="noreferrer">
              Monitoring
            </a>
          </div>
        </div>
      </div>

      <div className="container footer-bottom">
        <span>© {year} Bookie. All rights reserved.</span>
        <span>Built with Next.js, FastAPI, MongoDB, Qdrant &amp; Kafka.</span>
      </div>
    </footer>
  );
}

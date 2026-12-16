import Link from "next/link";

export function EditionBadge({
  isbn,
  className,
}: {
  isbn: string;
  className?: string;
}) {
  return (
    <Link
      href={`/books/${encodeURIComponent(isbn)}/editions`}
      className={["edition-badge", className].filter(Boolean).join(" ")}
    >
      <span className="muted">Format</span>
      <span className="edition-select">Choose edition →</span>
    </Link>
  );
}

export default function Loading() {
  return (
    <div>
      <div className="page-head">
        <div className="skeleton skeleton-text" style={{ width: 110, height: 12 }} />
        <div className="skeleton skeleton-text" style={{ width: "44%", height: 38, marginTop: 16 }} />
        <div className="skeleton skeleton-text short" style={{ height: 15, marginTop: 12 }} />
      </div>

      <div className="book-grid" aria-hidden="true">
        {Array.from({ length: 8 }).map((_, index) => (
          <div key={index}>
            <div className="skeleton skeleton-cover" />
            <div className="skeleton skeleton-text" />
            <div className="skeleton skeleton-text short" />
          </div>
        ))}
      </div>
      <span className="sr-only">Loading…</span>
    </div>
  );
}

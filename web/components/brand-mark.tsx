export default function BrandMark({ className }: { className?: string }) {
  return (
    <span className={`brand-dots${className ? ` ${className}` : ""}`} aria-hidden="true">
      <span className="brand-dot brand-dot-orange" />
      <span className="brand-dot brand-dot-green" />
      <span className="brand-dot brand-dot-blue" />
    </span>
  );
}

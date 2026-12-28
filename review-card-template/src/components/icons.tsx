import type { ReactNode } from "react";

export type IconName = "book" | "heart" | "comment" | "copy" | "check" | "star";

const paths: Record<IconName, ReactNode> = {
  book: (
    <>
      <path d="M12 6.5C9 4.5 6 4 3 5v13c3-1 6-.5 9 1.5 3-2 6-2.5 9-1.5V5c-3-1-6-.5-9 1.5Z" />
      <path d="M12 6.5v13" />
    </>
  ),
  heart: <path d="M20.8 8.7c0 4-8.8 9.2-8.8 9.2S3.2 12.7 3.2 8.7A4.3 4.3 0 0 1 12 7.3a4.3 4.3 0 0 1 8.8 1.4Z" />,
  comment: <path d="M20 11.5a8 8 0 0 1-8 8 8.4 8.4 0 0 1-3.8-.9L4 20l1.4-4.2a8 8 0 1 1 14.6-4.3Z" />,
  copy: (
    <>
      <rect x="8" y="8" width="12" height="12" rx="2" />
      <path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" />
    </>
  ),
  check: <path d="m5 12 4 4L19 6" />,
  star: <path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9L12 3Z" />,
};

export function Icon({
  name,
  className = "size-[18px]",
  filled = false,
}: {
  name: IconName;
  className?: string;
  filled?: boolean;
}) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className={className}
      fill={filled ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {paths[name]}
    </svg>
  );
}

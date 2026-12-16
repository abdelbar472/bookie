import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Create an account",
  description: "Join Bookie to save books, follow authors, and discover your next read.",
  alternates: { canonical: "/register" },
};

export default function RegisterLayout({ children }: { children: React.ReactNode }) {
  return children;
}

import { useEffect, useState } from "react";
import { Icon } from "./components/icons";
import { ReviewCard } from "./components/ReviewCard";
import { formatCopyText } from "./lib/review";
import { sampleReview } from "./review-data";

type CopyStatus = "idle" | "copied" | "failed";

async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall back to the legacy copy path below (e.g. insecure origin).
  }

  try {
    const field = document.createElement("textarea");
    field.value = text;
    field.setAttribute("readonly", "");
    field.style.position = "fixed";
    field.style.opacity = "0";
    document.body.appendChild(field);
    field.select();
    const copied = document.execCommand("copy");
    document.body.removeChild(field);
    return copied;
  } catch {
    return false;
  }
}

export default function App() {
  const [copyStatus, setCopyStatus] = useState<CopyStatus>("idle");

  useEffect(() => {
    if (copyStatus === "idle") return;
    const timeout = window.setTimeout(() => setCopyStatus("idle"), 2600);
    return () => window.clearTimeout(timeout);
  }, [copyStatus]);

  async function copyReview() {
    const copied = await copyToClipboard(formatCopyText(sampleReview));
    setCopyStatus(copied ? "copied" : "failed");
  }

  return (
    <main className="grid min-h-screen items-center bg-[#0d1321] bg-[radial-gradient(ellipse_at_85%_12%,#1e2852_0%,transparent_62%),radial-gradient(ellipse_at_0%_100%,#18223e_0%,transparent_52%)] px-4 py-6 text-slate-50 sm:px-8 sm:py-9">
      <div className="mx-auto w-full max-w-[1100px]">
        <header className="mb-6 flex flex-wrap items-center justify-between gap-x-5 gap-y-3 sm:mb-7">
          <div className="flex items-center gap-3">
            <span className="grid size-10 place-items-center rounded-xl bg-amber-300 text-[#282109]">
              <Icon name="book" className="size-[22px]" />
            </span>
            <span className="text-[25px] leading-none font-extrabold tracking-[-0.055em]">
              bookie<span className="text-amber-300">.</span>
            </span>
          </div>
          <button
            type="button"
            onClick={copyReview}
            className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border border-[#3c4864] bg-[#161f34] px-4 text-sm font-semibold text-slate-100 transition-colors hover:bg-[#26314c]"
          >
            <Icon name={copyStatus === "copied" ? "check" : "copy"} />
            {copyStatus === "copied" ? "Copied" : "Copy review"}
          </button>
          <span role="status" className="sr-only">
            {copyStatus === "copied"
              ? "Review copied to clipboard."
              : copyStatus === "failed"
                ? "Could not copy the review."
                : ""}
          </span>
        </header>

        {copyStatus === "failed" && (
          <p className="mb-3 text-right text-sm text-rose-200">
            Couldn’t copy the review. You can still select and copy the text.
          </p>
        )}

        <ReviewCard review={sampleReview} />

        <footer className="mt-5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-1 text-sm text-slate-400">
          <span>bookie.app</span>
          <span>Reader review</span>
        </footer>
      </div>
    </main>
  );
}

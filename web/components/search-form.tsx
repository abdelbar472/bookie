"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

function SearchIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="11" cy="11" r="7" stroke="currentColor" strokeWidth="2" />
      <path d="m20 20-3.6-3.6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

export default function SearchForm({
  defaultValue = "",
  placeholder = "Search by title, author or ISBN…",
  param = "search",
  buttonLabel = "Search",
}: {
  defaultValue?: string;
  placeholder?: string;
  param?: string;
  buttonLabel?: string;
}) {
  const [value, setValue] = useState(defaultValue);
  const router = useRouter();

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const q = value.trim();
    router.push(q ? `/books?${param}=${encodeURIComponent(q)}` : "/books");
  }

  return (
    <form className="search-form" role="search" onSubmit={handleSubmit}>
      <span className="search-icon">
        <SearchIcon />
      </span>
      <input
        className="search-input"
        type="search"
        name={param}
        value={value}
        onChange={(event) => setValue(event.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
      />
      <button type="submit" className="btn">
        {buttonLabel}
      </button>
    </form>
  );
}

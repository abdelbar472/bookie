# Bookie review card template

A reusable React + Tailwind CSS review card based on the Bookie dark-navy design.

```bash
npm install
npm run dev       # local preview
npm run build     # TypeScript check + production build
```

## Customize

Edit the single `sampleReview` object in `src/review-data.ts` (type `Review`) and pass it to `<ReviewCard review={...} />` in `src/App.tsx`:

```ts
export const sampleReview: Review = {
  reviewer: "Alice Reader",
  handle: "alice_reader",
  avatar: null,                 // initials "AR" shown when missing or broken
  quote: "Totally agree — this one stayed with me after finishing.",
  bookTitle: "Batgirl",
  author: "Cameron Stewart",
  volume: "Vol. 1 · Batgirl of Burnside",
  cover: "/batgirl-cover.webp", // title placeholder shown if the image fails
  rating: 4.5,
  date: "2026-12-24",           // ISO date or display string
  likes: 12,
  replies: 3,
};
```

- Long quotes wrap naturally with no fixed height, line clamp, or decorative-mark overlap.
- Below `md`, the layout is one column with the cover stacked below the review.
- The Like button toggles its count in local state; Copy review copies the quote, attribution, and rating. Both are native buttons with visible keyboard focus states.

"use client";

export default function AppError({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="max-w-xl py-16">
      <h1 className="head-1">This page did not load.</h1>
      <p className="quiet mt-4 text-lg">Nothing was lost. It is usually a dropped connection to the database.</p>
      <button type="button" className="btn btn-main mt-8" onClick={reset}>Try again</button>
    </div>
  );
}

export default function Loading() {
  return (
    <div role="status" aria-label="Loading">
      <div className="media-skeleton relative h-12 w-2/3 max-w-xl" />
      <div className="media-skeleton relative mt-4 h-5 w-1/2 max-w-md" />
      <div className="mt-12 grid gap-4 sm:grid-cols-3">{[0, 1, 2].map((i) => <div key={i} className="media-skeleton relative aspect-square" />)}</div>
    </div>
  );
}

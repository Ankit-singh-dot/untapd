"use client";

import { useState } from "react";

/** One series, so the section title names it and no legend is needed. */
export function DayBars({ data, unit }: { data: { day: string; label: string; n: number }[]; unit: string }) {
  const [at, setAt] = useState<number | null>(null);
  const top = Math.max(4, ...data.map((d) => d.n));
  const total = data.reduce((s, d) => s + d.n, 0);
  const shown = at !== null ? data[at] : null;
  const say = (n: number) => `${n} ${n === 1 ? unit : `${unit}s`}`;
  return (
    <figure>
      <figcaption className="num mb-3 h-6 text-[0.9375rem]">{shown ? `${shown.label}: ${say(shown.n)}` : `${say(total)} in 30 days`}</figcaption>
      <div className="relative h-44 border-b border-ink/30" onPointerLeave={() => setAt(null)}>
        <span className="num quiet absolute right-0 top-1 text-xs">{top}</span>
        <div aria-hidden className="absolute inset-x-0 top-0 border-t border-ink/10" />
        <div className="absolute inset-0 flex items-end">
          {data.map((d, i) => (
            <button key={d.day} type="button" aria-label={`${d.label}: ${say(d.n)}`} onPointerEnter={() => setAt(i)} onFocus={() => setAt(i)} onBlur={() => setAt(null)} className="group flex h-full flex-1 items-end justify-center px-px">
              <span className="w-full max-w-5 rounded-t-[4px] bg-brand transition-opacity" style={{ height: `${(d.n / top) * 100}%`, opacity: at === null || at === i ? 1 : 0.4 }} />
            </button>
          ))}
        </div>
      </div>
      <div className="num quiet mt-1.5 flex justify-between text-sm"><span>{data[0].label}</span><span>{data[data.length - 1].label}</span></div>
    </figure>
  );
}

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function PageHead({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <header className="mb-10 flex flex-wrap items-end justify-between gap-x-8 gap-y-5">
      <div className="max-w-3xl">
        <h1 className="head-1">{title}</h1>
        {children && <p className="quiet mt-3 max-w-2xl text-[1.0625rem] leading-relaxed">{children}</p>}
      </div>
      {action && <div className="flex flex-wrap gap-2">{action}</div>}
    </header>
  );
}

export function Section({ title, aside, children, className }: { title: string; aside?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn("border-t border-ink/15 pt-5", className)}>
      <div className="mb-5 flex flex-wrap items-baseline justify-between gap-3">
        <h2 className="head-2">{title}</h2>
        {aside && <div className="quiet text-[0.9375rem]">{aside}</div>}
      </div>
      {children}
    </section>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="quiet border border-dashed border-ink/25 px-6 py-8 text-[0.9375rem] leading-relaxed">{children}</div>;
}

const DOT: Record<string, string> = { PENDING_REVIEW: "bg-[#d97706]", APPROVED: "bg-brand", SCHEDULED: "bg-brand", PUBLISHED: "bg-[#15803d]", DRAFT: "bg-ink/30", FAILED: "bg-[#b91c1c]" };
export function Dot({ status }: { status: string }) {
  return <span aria-hidden className={cn("inline-block size-2 shrink-0 rounded-full", DOT[status] ?? "bg-ink/30")} />;
}

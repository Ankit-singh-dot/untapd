"use client";

import { useRef, useState, useTransition, type ReactNode } from "react";
import type { Result } from "@/lib/actions";
import { cn } from "@/lib/utils";

export function useAct() {
  const [pending, start] = useTransition();
  const [result, setResult] = useState<Result | null>(null);
  const act = (work: () => Promise<Result>, after?: () => void) =>
    start(async () => {
      setResult(null);
      try {
        const r = await work();
        setResult(r ?? null);
        if (!r || r.ok) after?.();
      } catch (error) {
        // Redirects from actions arrive as errors and must carry on.
        if (error && typeof error === "object" && "digest" in error) throw error;
        setResult({ ok: false, error: "The connection dropped. Try again." });
      }
    });
  return { pending, result, act };
}

export function Note({ result }: { result: Result | null }) {
  if (!result) return null;
  if (!result.ok) return <p role="alert" className="text-[0.9375rem] text-[#b91c1c]">{result.error}</p>;
  return result.message ? <p role="status" className="text-[0.9375rem] text-[#15803d]">{result.message}</p> : null;
}

export function ActButton({ run, children, busy, className = "btn btn-line", confirm: ask }: { run: () => Promise<Result>; children: ReactNode; busy?: string; className?: string; confirm?: string }) {
  const { pending, result, act } = useAct();
  return (
    <>
      <button type="button" className={className} disabled={pending} onClick={() => (!ask || window.confirm(ask)) && act(run)}>
        {pending && busy ? busy : children}
      </button>
      {result && !result.ok && <Note result={result} />}
    </>
  );
}

export function ActForm({ action, children, submit, busy, className, main = true }: { action: (f: FormData) => Promise<Result>; children: ReactNode; submit: string; busy?: string; className?: string; main?: boolean }) {
  const { pending, result, act } = useAct();
  const ref = useRef<HTMLFormElement>(null);
  return (
    <form
      ref={ref}
      className={cn("space-y-4", className)}
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        act(() => action(data), () => ref.current?.reset());
      }}
    >
      {children}
      <div className="flex flex-wrap items-center gap-4">
        <button className={cn("btn", main ? "btn-main" : "btn-line")} disabled={pending}>{pending ? (busy ?? "Saving…") : submit}</button>
        <Note result={result} />
      </div>
    </form>
  );
}

export function Copy({ text, children, className = "btn btn-line" }: { text: string; children: ReactNode; className?: string }) {
  const [state, setState] = useState<"idle" | "done" | "failed">("idle");
  return (
    <button
      type="button"
      className={className}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setState("done");
        } catch {
          setState("failed");
        }
        setTimeout(() => setState("idle"), 1800);
      }}
    >
      {state === "done" ? "Copied" : state === "failed" ? "Could not copy" : children}
    </button>
  );
}

export function Reveal({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={className}>
      <button type="button" aria-expanded={open} className={cn("btn", open ? "btn-line" : "btn-main")} onClick={() => setOpen(!open)}>{open ? "Close" : label}</button>
      {open && <div className="sheet arrive mt-4 p-5 sm:p-6">{children}</div>}
    </div>
  );
}

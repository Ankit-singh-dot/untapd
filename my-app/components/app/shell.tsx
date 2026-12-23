"use client";

/* eslint-disable @next/next/no-img-element -- the logo comes from a signed-in route the image optimiser cannot reach */
import { UserButton } from "@clerk/nextjs";
import { Menu, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

const NAV: { group: string; items: { href: string; label: string; also?: string }[] }[] = [
  { group: "", items: [{ href: "/app", label: "Today" }, { href: "/app/strategy", label: "Brand strategy" }, { href: "/app/gtm", label: "GTM plan" }, { href: "/app/plan", label: "4-week tasks" }] },
  { group: "Diagnose", items: [{ href: "/app/audits", label: "Audits", also: "/app/seo" }, { href: "/app/competitors", label: "Competitors" }, { href: "/app/insights", label: "Results" }, { href: "/app/posted", label: "Posted" }] },
  { group: "Make", items: [{ href: "/app/calendar", label: "Calendar", also: "/app/posts" }, { href: "/app/approvals", label: "Review" }, { href: "/app/campaigns", label: "Campaigns and ads" }] },
  { group: "Sell", items: [{ href: "/app/leads", label: "Leads" }, { href: "/app/mail", label: "Email" }, { href: "/app/links", label: "Links" }] },
  { group: "Set up", items: [{ href: "/app/brand-kit", label: "Brand & branches" }, { href: "/app/content-preferences", label: "Writing rules" }, { href: "/app/integrations", label: "Accounts" }] },
];

export function Shell({ name, hasLogo, counts, children }: { name: string; hasLogo: boolean; counts: Record<string, number>; children: ReactNode }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const on = (item: { href: string; also?: string }) => (item.href === "/app" ? path === "/app" : path.startsWith(item.href) || (!!item.also && path.startsWith(item.also)));
  const mark = (
    <Link href="/app" className="flex min-w-0 items-center gap-3" onClick={() => setOpen(false)}>
      {hasLogo && <img src="/api/logo" alt="" className="size-9 shrink-0 rounded-[4px] border border-ink/10 bg-white object-contain p-0.5" />}
      <span className="truncate font-display text-lg font-medium tracking-[-0.02em]">{name}</span>
    </Link>
  );
  return (
    <div className="min-h-svh bg-paper text-ink lg:grid lg:grid-cols-[15rem_minmax(0,1fr)]">
      <div className="sticky top-0 z-40 flex h-16 items-center justify-between gap-4 border-b border-ink/15 bg-paper px-5 lg:hidden">
        {mark}
        <button type="button" aria-label={open ? "Close menu" : "Open menu"} aria-expanded={open} className="grid size-10 place-items-center" onClick={() => setOpen(!open)}>{open ? <X /> : <Menu />}</button>
      </div>
      <aside className={cn("border-r border-ink/15 bg-paper lg:sticky lg:top-0 lg:flex lg:h-svh lg:flex-col", open ? "fixed inset-x-0 bottom-0 top-16 z-30 flex flex-col overflow-y-auto" : "hidden")} data-lenis-prevent>
        <div className="hidden h-20 items-center px-6 lg:flex">{mark}</div>
        <nav aria-label="Workspace" className="flex-1 space-y-5 overflow-y-auto px-6 py-4 lg:py-2">
          {NAV.map(({ group, items }) => (
            <div key={group}>
              {group && <p className="quiet mb-1 text-sm">{group}</p>}
              <ul>
                {items.map((item) => (
                  <li key={item.href}>
                    <Link href={item.href} aria-current={on(item) ? "page" : undefined} onClick={() => setOpen(false)} className={cn("flex items-center justify-between py-1.5 text-[1.0625rem] transition-colors hover:text-brand lg:py-1", on(item) && "font-medium text-brand")}>
                      {item.label}
                      {!!counts[item.href] && <span className="num rounded-full bg-ink px-2 py-0.5 text-xs text-white">{counts[item.href]}</span>}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
        <div className="flex items-center justify-between border-t border-ink/15 px-6 py-4"><UserButton /><Link href="/" className="quiet text-sm hover:text-ink">Untapd</Link></div>
      </aside>
      <main className="min-w-0 px-5 py-10 sm:px-10 lg:px-14 lg:py-14">{children}</main>
    </div>
  );
}

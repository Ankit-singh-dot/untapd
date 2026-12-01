"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const TABS = [["/app/mail", "Campaigns"], ["/app/mail/replies", "Replies"], ["/app/mail/people", "People"], ["/app/mail/mailboxes", "Mailboxes"]] as const;

export function MailTabs() {
  const path = usePathname();
  const other = TABS.slice(1).some(([h]) => path.startsWith(h));
  return (
    <nav aria-label="Email" className="mb-10 flex flex-wrap gap-x-7 gap-y-1 border-b border-ink/15">
      {TABS.map(([href, label], i) => {
        const on = i ? path.startsWith(href) : !other;
        return <Link key={href} href={href} aria-current={on ? "page" : undefined} className={cn("-mb-px border-b-2 pb-2.5 text-[1.0625rem]", on ? "border-brand font-medium" : "quiet border-transparent hover:text-ink")}>{label}</Link>;
      })}
    </nav>
  );
}

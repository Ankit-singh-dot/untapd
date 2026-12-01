import Link from "next/link";
import { Reveal } from "@/components/app/act";
import { Dot, Empty, PageHead, Section } from "@/components/app/kit";
import { getWorkspace } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { capToday, TRIGGERS, type Step } from "@/lib/mail/providers";
import { sentToday } from "@/lib/mail/worker";
import { NewMail } from "./new-mail";

const STATE: Record<string, [string, string]> = { DRAFT: ["DRAFT", "Draft"], RUNNING: ["SCHEDULED", "Running"], PAUSED: ["PENDING_REVIEW", "Paused"], DONE: ["PUBLISHED", "Finished"] };

export default async function MailPage() {
  const w = await getWorkspace();
  const mine = { workspaceId: w.id };
  const [campaigns, lists, boxes, waiting, counts, replied, left] = await Promise.all([
    prisma.mailCampaign.findMany({ where: mine, orderBy: { createdAt: "desc" }, include: { list: { select: { name: true } }, _count: { select: { enrollments: true } } } }),
    prisma.mailList.findMany({ where: mine, orderBy: { createdAt: "desc" }, select: { id: true, name: true, _count: { select: { contacts: true } } } }),
    prisma.mailbox.findMany({ where: mine, orderBy: { createdAt: "asc" } }),
    prisma.mailReply.count({ where: { ...mine, handledAt: null } }),
    prisma.mailMessage.groupBy({ by: ["campaignId", "status"], where: mine, _count: true }),
    prisma.enrollment.groupBy({ by: ["campaignId"], where: { status: "REPLIED", campaign: mine }, _count: true }),
    prisma.contact.count({ where: { ...mine, status: "UNSUBSCRIBED" } }),
  ]);
  const of = (id: string | null, ...s: string[]) => counts.filter((c) => (id ? c.campaignId === id : true) && s.includes(c.status)).reduce((t, c) => t + c._count, 0);
  const total = of(null, "SENT", "BOUNCED");
  const answers = replied.reduce((t, r) => t + r._count, 0);
  const today = await Promise.all(boxes.map(async (b) => ({ b, sent: await sentToday(b) })));
  const title = !boxes.length ? "Email from your own address" : waiting ? `${waiting} ${waiting === 1 ? "reply is" : "replies are"} waiting.` : campaigns.some((c) => c.status === "RUNNING") ? "Email is going out." : "Email";

  return (
    <div className="space-y-14">
      <PageHead title={title} action={waiting > 0 && <Link className="btn btn-main" href="/app/mail/replies">Answer them</Link>}>
        {boxes.length ? today.map(({ b, sent }) => `${b.email}: ${sent} of ${capToday(b)} sent today${b.status === "ok" ? "" : ", paused"}`).join(". ") + "." : "Use your own company address, with GoDaddy, Hostinger or anyone else. Hand over a sheet of people. Messages go out one by one, as you."}
      </PageHead>
      {!boxes.length && (
        <ol className="grid gap-x-10 gap-y-8 sm:grid-cols-3">
          {([["Connect your address", "Add a few DNS records once to prove the domain is yours. No password.", "/app/mail/mailboxes", "Connect"], ["Add your people", "A CSV, an Excel file or a Google Sheet link.", "/app/mail/people", "Add people"], ["Write and start", "Say what you want. We draft it, check it and pace it.", "", ""]] as const).map(([h, t, href, label], i) => (
            <li key={h} className="border-t border-ink/15 pt-4"><h2 className="text-xl font-medium">{i + 1}. {h}</h2><p className="quiet mt-1.5 leading-relaxed">{t}</p>{href && <Link href={href} className={`btn mt-4 ${i ? "btn-line" : "btn-main"}`}>{label}</Link>}</li>
          ))}
        </ol>
      )}
      {total > 0 && (
        <dl className="grid grid-cols-2 gap-6 sm:grid-cols-4">
          {([["Sent", total], ["People who replied", answers], ["Bounced", of(null, "BOUNCED")], ["Asked to stop", left]] as const).map(([k, v]) => <div key={k}><dt className="quiet text-[0.9375rem]">{k}</dt><dd className="num font-display text-4xl font-medium tracking-[-0.03em]">{v.toLocaleString()}</dd></div>)}
        </dl>
      )}
      <Section title="Campaigns and automations">
        <Reveal label="New email" className="mb-8 max-w-4xl"><NewMail lists={lists.map((l) => ({ id: l.id, name: `${l.name} (${l._count.contacts})` }))} /></Reveal>
        {campaigns.length ? (
          <ul>
            {campaigns.map((c) => {
              const sent = of(c.id, "SENT", "BOUNCED");
              const r = replied.find((x) => x.campaignId === c.id)?._count ?? 0;
              const steps = (c.steps as unknown as Step[]).length;
              return (
                <li key={c.id} className="border-t border-ink/10">
                  <Link href={`/app/mail/${c.id}`} className="group grid items-center gap-x-8 gap-y-1 py-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1fr)]">
                    <span><span className="block text-lg font-medium group-hover:text-brand">{c.name}</span><span className="quiet text-[0.9375rem]">{c.trigger === "LIST" ? (c.list?.name ?? "List removed") : `When: ${TRIGGERS[c.trigger].label.toLowerCase()}`}, {steps} {steps === 1 ? "email" : "emails"}</span></span>
                    <span className="flex items-center gap-2 text-[0.9375rem]"><Dot status={STATE[c.status][0]} />{STATE[c.status][1]}</span>
                    <span className="num quiet text-[0.9375rem]">{c._count.enrollments} people, {sent} sent, {r} replied{sent > 0 && ` (${Math.round((r / Math.max(1, c._count.enrollments)) * 100)}%)`}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : <Empty>Nothing yet. The three that pay back first: a welcome when someone enquires, a nudge when a lead goes quiet, and a review request when one is won.</Empty>}
      </Section>
    </div>
  );
}

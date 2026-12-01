"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ActButton, Note, useAct } from "@/components/app/act";
import { pauseMailCampaign, previewMail, removeMailCampaign, saveMailCampaign, sendInboxTest, startMailCampaign } from "@/lib/mail/actions";
import { Openers } from "./openers";
import type { MailCheck } from "@/lib/mail/compose";
import type { Step } from "@/lib/mail/providers";
import type { OpenerRow } from "@/lib/mail/openers";
import { cn } from "@/lib/utils";

interface Props {
  campaign: { id: string; name: string; status: string; mailboxId: string; steps: Step[]; audience: string; fields: string[]; stranger: boolean };
  boxes: { id: string; email: string; ok: boolean; note: string | null }[];
  checks: MailCheck[];
  openers: { rows: OpenerRow[]; left: number } | null;
  pace: string;
  people: Record<string, number>;
  messages: { id: string; to: string; step: number; status: string; error: string | null; when: string }[];
}

const SENT: Record<string, string> = { SENT: "Sent", SENDING: "Sending", FAILED: "Not sent", BOUNCED: "Bounced" };

/** Puts the personal line straight after the greeting. */
const withOpener = (body: string) => (/^\s*(hi|hello|dear|hey)\b.*$/im.test(body.split("\n")[0]) ? body.replace(/^(.*)\n*/, "$1\n\n{{opener}}\n\n") : `{{opener}}\n\n${body}`);

export function Writer({ campaign: c, boxes, checks: firstChecks, openers, pace, people, messages }: Props) {
  const [name, setName] = useState(c.name);
  const [mailboxId, setMailboxId] = useState(c.mailboxId);
  const [steps, setSteps] = useState(c.steps);
  const [preview, setPreview] = useState<{ to: string; mails: { subject: string; body: string }[]; checks: MailCheck[] } | null>(null);
  const [to, setTo] = useState("");
  const save = useAct();
  const test = useAct();
  const start = useAct();
  const running = c.status === "RUNNING";
  const box = boxes.find((b) => b.id === mailboxId);
  const set = (i: number, patch: Partial<Step>) => setSteps((all) => all.map((s, n) => (n === i ? { ...s, ...patch } : s)));

  useEffect(() => {
    const t = setTimeout(() => { previewMail(c.id, steps).then((p) => p && setPreview(p), () => {}); }, 700);
    return () => clearTimeout(t);
  }, [c.id, steps]);

  const checks = preview?.checks ?? firstChecks;
  const stop = checks.some((x) => x.level === "stop");
  const saveAnd = (after: () => Promise<{ ok: true; message?: string } | { ok: false; error: string }>) => async () => {
    const r = await saveMailCampaign(c.id, { name, mailboxId, steps });
    return r.ok ? after() : r;
  };

  return (
    <div>
      <header className="mb-8 flex flex-wrap items-end justify-between gap-5">
        <div className="min-w-0 max-w-3xl flex-1">
          <input aria-label="Campaign name" disabled={running} value={name} onChange={(e) => setName(e.target.value)} className="line-input w-full font-display text-3xl font-medium tracking-[-0.03em] border-b-2 border-transparent bg-transparent focus:border-brand" />
          <p className="quiet mt-2">{c.audience}. {pace}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {running ? <ActButton run={() => pauseMailCampaign(c.id)} busy="Pausing…">Pause</ActButton> : (
            <>
              <button type="button" className="btn btn-line" disabled={save.pending} onClick={() => save.act(() => saveMailCampaign(c.id, { name, mailboxId, steps }))}>{save.pending ? "Saving…" : "Save"}</button>
              <button type="button" className="btn btn-main" disabled={start.pending || stop || !mailboxId || c.status === "DONE"} onClick={() => window.confirm("Start sending? Messages go out one by one in your sending hours.") && start.act(saveAnd(() => startMailCampaign(c.id)))}>{start.pending ? "Checking…" : c.status === "PAUSED" ? "Carry on" : "Start sending"}</button>
            </>
          )}
        </div>
      </header>
      <div className="mb-6 empty:hidden"><Note result={save.result} /><Note result={start.result} /></div>
      {box && !box.ok && <p role="alert" className="mb-6 border-l-4 border-[#d97706] bg-white px-4 py-3">{box.email} is paused. {box.note} <Link href="/app/mail/mailboxes" className="underline underline-offset-4">Open Mailboxes</Link></p>}

      <div className="grid grid-cols-1 items-start gap-12 xl:grid-cols-[minmax(0,1fr)_minmax(0,27rem)]">
        <div className="space-y-8">
          <label className="block max-w-md"><span className="label">Send from</span><select className="field" disabled={running} value={mailboxId} onChange={(e) => setMailboxId(e.target.value)}><option value="">Choose a mailbox</option>{boxes.map((b) => <option key={b.id} value={b.id}>{b.email}</option>)}</select>{!boxes.length && <Link href="/app/mail/mailboxes" className="mt-2 inline-block underline underline-offset-4">Connect one</Link>}</label>
          {steps.map((s, i) => (
            <fieldset key={i} disabled={running} className="border-t border-ink/15 pt-5">
              <legend className="sr-only">Email {i + 1}</legend>
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <h2 className="head-2">{i === 0 ? "First email" : <span className="flex flex-wrap items-center gap-2">If no reply after <input aria-label="Days to wait" inputMode="numeric" className="field num !w-16 text-center" value={s.waitDays} onChange={(e) => set(i, { waitDays: Math.min(30, Number(e.target.value.replace(/\D/g, "")) || 0) })} /> days</span>}</h2>
                {steps.length > 1 && !running && <button type="button" className="btn btn-text text-[0.9375rem]" onClick={() => setSteps(steps.filter((_, n) => n !== i))}>Remove</button>}
              </div>
              <label className="mb-3 block"><span className="label">Subject</span><input className="field" maxLength={150} value={s.subject} onChange={(e) => set(i, { subject: e.target.value })} /></label>
              <label className="block"><span className="label">Message</span><textarea className="field min-h-44" maxLength={6000} value={s.body} onChange={(e) => set(i, { body: e.target.value })} /></label>
            </fieldset>
          ))}
          {!running && <div className="flex flex-wrap items-center justify-between gap-4">
            {steps.length < 6 ? <button type="button" className="btn btn-line" onClick={() => setSteps([...steps, { subject: "", body: "Hi {{first_name|there}},\n\n", waitDays: 4 }])}>Add a follow-up</button> : <span />}
            <p className="quiet text-sm">Tags you can use: {["first_name", ...c.fields].map((f) => `{{${f}|fallback}}`).join("  ")}</p>
          </div>}
          {openers && <Openers campaignId={c.id} rows={openers.rows} left={openers.left} inMail={/\{\{\s*opener\b/.test(steps[0]?.body ?? "")} locked={running} onAdd={() => set(0, { body: withOpener(steps[0].body) })} prepare={() => (running ? Promise.resolve({ ok: true as const }) : saveMailCampaign(c.id, { name, mailboxId, steps }))} />}
          {!running && <div className="border-t border-ink/15 pt-5"><ActButton className="btn btn-text text-[#b91c1c]" confirm="Delete this campaign? This cannot be undone." run={() => removeMailCampaign(c.id)}>Delete campaign</ActButton></div>}
        </div>

        <aside className="space-y-8 xl:sticky xl:top-10">
          <section>
            <h2 className="head-2 mb-3">Before it goes</h2>
            <ul>{checks.map((x) => <li key={x.text} className="flex gap-3 border-t border-ink/10 py-2.5 leading-snug"><span aria-hidden className={cn("mt-2 size-2 shrink-0 rounded-full", x.level === "stop" ? "bg-[#b91c1c]" : x.level === "fix" ? "bg-[#d97706]" : "bg-[#15803d]")} /><span>{x.level === "stop" && <b className="font-medium">Must fix. </b>}{x.text}</span></li>)}</ul>
            <p className="quiet mt-3 text-[0.9375rem] leading-relaxed">No tracking pixel and no rewritten links are added, because both push mail towards Promotions. Opens are not counted. Replies are.</p>
            {c.stranger && <p className="mt-3 border-l-4 border-[#d97706] pl-3 text-[0.9375rem] leading-relaxed">These people do not know you yet. In the EU and UK you may need their consent first, and your mail company may limit this. Sending stays under 25 a day.</p>}
          </section>
          {preview && preview.mails.length > 0 && (
            <section>
              <h2 className="head-2 mb-3">As they will see it</h2>
              <div className="space-y-4">{preview.mails.map((m, i) => <div key={i} className="sheet p-5"><p className="quiet text-sm">To {preview.to}</p><p className="mt-1 font-semibold">{m.subject || "No subject"}</p><p className="mt-3 whitespace-pre-line break-words leading-relaxed">{m.body}</p></div>)}</div>
            </section>
          )}
          <section>
            <h2 className="head-2 mb-3">Try it first</h2>
            <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); test.act(running ? () => sendInboxTest(mailboxId, to, c.id) : saveAnd(() => sendInboxTest(mailboxId, to, c.id))); }}>
              <input type="email" required aria-label="Your own address" className="field !w-auto min-w-0 flex-1" placeholder="Your own Gmail" value={to} onChange={(e) => setTo(e.target.value)} />
              <button className="btn btn-line" disabled={test.pending || !mailboxId}>{test.pending ? "Sending…" : "Send test"}</button>
            </form>
            <div className="mt-2"><Note result={test.result} /></div>
          </section>
          {Object.keys(people).length > 0 && <section><h2 className="head-2 mb-3">People</h2><p className="num leading-relaxed">{[["ACTIVE", "in progress"], ["REPLIED", "replied"], ["DONE", "finished"], ["STOPPED", "stopped"]].filter(([k]) => people[k]).map(([k, l]) => `${people[k]} ${l}`).join(", ")}</p></section>}
          {messages.length > 0 && <section><h2 className="head-2 mb-3">Sent</h2><ul className="max-h-96 overflow-y-auto" data-lenis-prevent>{messages.map((m) => <li key={m.id} className="border-t border-ink/10 py-2 text-[0.9375rem]" title={m.error ?? undefined}><span className="font-medium">{m.to}</span><span className="quiet num">, email {m.step}, {SENT[m.status]?.toLowerCase()}, {m.when}</span></li>)}</ul></section>}
        </aside>
      </div>
    </div>
  );
}

"use client";

import { useState, useTransition } from "react";
import { ActButton, ActForm, Copy, Note, useAct } from "@/components/app/act";
import { connectMailbox, guessProvider, recheckDomain, recordTest, removeMailbox, sendInboxTest, setMailboxStatus, setWeeklyReport, updateMailbox } from "@/lib/mail/actions";
import type { Health } from "@/lib/mail/domain";
import { provider as find, PROVIDERS } from "@/lib/mail/providers";
import { cn } from "@/lib/utils";

export function ConnectForm() {
  const [provider, setProvider] = useState("godaddy");
  const [found, setFound] = useState("");
  const [looking, start] = useTransition();
  const p = find(provider);
  return (
    <ActForm action={connectMailbox} submit="Connect" busy="Signing in to your mail server…">
      <div className="grid gap-4 sm:grid-cols-2">
        <label><span className="label">Email address</span><input name="email" type="email" required autoComplete="off" className="field" placeholder="you@yourcompany.com" onBlur={(e) => { const v = e.target.value; if (v.includes("@")) start(async () => { const g = await guessProvider(v); setProvider(g); setFound(g === "other" ? "We could not tell who hosts this, so choose below." : `Found: ${find(g).label}.`); }); }} /></label>
        <label><span className="label">Name people see</span><input name="fromName" required maxLength={80} className="field" placeholder="Priya from Northlight" /></label>
        <label><span className="label">Hosted by</span><select name="provider" className="field" value={provider} onChange={(e) => { setProvider(e.target.value); setFound(""); }}>{PROVIDERS.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select><span role="status" className="quiet mt-1 block text-sm">{looking ? "Looking it up…" : found}</span></label>
        <label><span className="label">Mailbox password or app password</span><input name="password" type="password" required autoComplete="new-password" className="field" /><span className="quiet mt-1 block text-sm">Stored encrypted, and used only to send and read replies.</span></label>
      </div>
      <p className="border-l-4 border-brand pl-3 text-[0.9375rem] leading-relaxed">{p.help}</p>
      {provider === "other" && (
        <div className="grid gap-4 sm:grid-cols-4">
          <label className="sm:col-span-2"><span className="label">Sending server (SMTP)</span><input name="smtpHost" required className="field" placeholder="smtp.yourhost.com" /></label>
          <label><span className="label">Port</span><select name="smtpPort" className="field"><option>465</option><option>587</option><option>2525</option></select></label>
          <label><span className="label">Username</span><input name="username" className="field" placeholder="Same as email" /></label>
          <label className="sm:col-span-2"><span className="label">Reading server (IMAP), port 993</span><input name="imapHost" className="field" placeholder="imap.yourhost.com" /></label>
        </div>
      )}
      <label className="block"><span className="label">Postal address</span><input name="address" required maxLength={300} className="field" placeholder="14 Link Road, Andheri West, Mumbai 400053" /><span className="quiet mt-1 block text-sm">Shown small at the bottom. The law in many countries asks for it.</span></label>
    </ActForm>
  );
}

interface BoxData { id: string; kind: string; email: string; fromName: string; status: string; note: string | null; reads: boolean; dailyCap: number; cap: number; sent: number; startHour: number; endHour: number; weekdaysOnly: boolean; signature: string; address: string; timeZone: string; health: Health | null; tests: { id: string; to: string; landed: string | null; when: string }[] }

const LANDED = [["primary", "Primary"], ["promotions", "Promotions"], ["spam", "Spam"], ["missing", "Never came"]] as const;
const ADVICE: Record<string, string> = {
  promotions: "Shorten it, take links out, and ask a question. Drag that message to Primary and reply to it once, so Gmail learns from you.",
  spam: "Stop sending for now. Fix everything marked below, mark that message as not spam, and test again tomorrow with a plainer message.",
  missing: "Check the address and look in spam. If it never arrives, the domain may be blocked, so ask your mail company.",
};

export function Box({ box: b }: { box: BoxData }) {
  const [f, setF] = useState({ fromName: b.fromName, signature: b.signature, address: b.address, dailyCap: String(b.dailyCap), startHour: String(b.startHour), endHour: String(b.endHour), weekdaysOnly: b.weekdaysOnly });
  const [to, setTo] = useState("");
  const save = useAct();
  const test = useAct();
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }));
  const known = b.tests.filter((t) => t.landed);
  const primary = known.filter((t) => t.landed === "primary").length;
  const worst = known[0]?.landed && known[0].landed !== "primary" ? ADVICE[known[0].landed] : "";
  return (
    <section className="border-t border-ink/15 py-8">
      <div className="flex flex-wrap items-baseline justify-between gap-4">
        <div className="min-w-0"><h2 className="break-all font-display text-2xl font-medium tracking-[-0.03em] sm:text-3xl">{b.email}</h2><p className="quiet num mt-1">{b.sent} of {b.cap} sent today{b.cap < b.dailyCap ? `, rising to ${b.dailyCap}` : ""}. {b.reads ? "Replies come back here." : "Replies go to your own inbox."}</p></div>
        <div className="flex flex-wrap gap-2">{(b.kind === "google" || b.kind === "microsoft") && b.status === "error" && <a className="btn btn-main" href={`/api/mail/connect/${b.kind}?email=${encodeURIComponent(b.email)}`}>Sign in again</a>}{b.status !== "waiting" && <ActButton run={() => setMailboxStatus(b.id, b.status !== "ok")}>{b.status === "ok" ? "Pause" : "Start again"}</ActButton>}<ActButton run={() => removeMailbox(b.id)} confirm={`Disconnect ${b.email}? Its sending history goes too, and campaigns using it stop.`}>Disconnect</ActButton></div>
      </div>
      {b.status === "waiting" && <p className="mt-4 border-l-4 border-[#d97706] bg-white px-4 py-3">Waiting for the domain records above.</p>}
      {b.note && <p role="alert" className="mt-4 border-l-4 border-[#d97706] bg-white px-4 py-3">{b.note}</p>}
      {b.status !== "waiting" && <div className="mt-8 grid grid-cols-1 gap-x-14 gap-y-10 lg:grid-cols-2">
        <div>
          <div className="mb-2 flex items-baseline justify-between"><h3 className="font-sans text-lg font-medium">Can they trust it is you?</h3><ActButton className="btn btn-text text-[0.9375rem]" run={() => recheckDomain(b.id)} busy="Checking…">Check again</ActButton></div>
          <ul>{b.health?.items.map((i) => (
            <li key={i.id} className="border-t border-ink/10 py-3">
              <p className="flex items-center gap-2.5 font-medium"><span aria-hidden className={cn("size-2 shrink-0 rounded-full", i.ok ? "bg-[#15803d]" : i.unsure ? "bg-[#d97706]" : "bg-[#b91c1c]")} />{i.title}</p>
              <p className="quiet mt-1 break-words text-[0.9375rem] leading-relaxed">{i.detail}</p>
              {i.record && <div className="mt-2 bg-white p-3 text-sm"><p>Add this {i.record.type} record where your domain is managed. Name: <b className="font-medium">{i.record.name}</b></p><p className="num my-1.5 break-all font-mono text-[0.8125rem]">{i.record.value}</p><Copy className="btn btn-text text-sm" text={i.record.value}>Copy value</Copy></div>}
            </li>
          ))}</ul>
        </div>
        <div>
          <h3 className="mb-2 font-sans text-lg font-medium">{known.length ? `Primary ${primary} of ${known.length} times` : "Where does it land?"}</h3>
          <p className="quiet text-[0.9375rem] leading-relaxed">No one can promise the Primary tab. Gmail decides for each reader. What you can do is test with two or three addresses and fix what moves it.</p>
          <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); test.act(() => sendInboxTest(b.id, to)); }}><input type="email" required aria-label="Send a test to" className="field min-w-0" placeholder="Your own Gmail or Outlook" value={to} onChange={(e) => setTo(e.target.value)} /><button className="btn btn-line" disabled={test.pending}>{test.pending ? "Sending…" : "Send test"}</button></form>
          <div className="mt-2"><Note result={test.result} /></div>
          <ul className="mt-3">{b.tests.map((t) => <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-ink/10 py-2 text-[0.9375rem]"><span className="min-w-0 truncate">{t.to}<span className="quiet">, {t.when}</span></span><span className="flex gap-3">{LANDED.map(([k, l]) => <ActButton key={k} className={cn("cursor-pointer", t.landed === k ? "font-medium text-brand" : "quiet hover:text-ink")} run={() => recordTest(t.id, k)}>{l}</ActButton>)}</span></li>)}</ul>
          {worst && <p className="mt-3 border-l-4 border-[#d97706] pl-3 text-[0.9375rem] leading-relaxed">{worst}</p>}
        </div>
      </div>}
      <details className="mt-8">
        <summary className="cursor-pointer font-medium">Sending settings</summary>
        <form className="mt-4 max-w-3xl space-y-4" onSubmit={(e) => { e.preventDefault(); save.act(() => updateMailbox(b.id, f)); }}>
          <div className="grid gap-4 sm:grid-cols-4">
            <label><span className="label">Most in a day</span><input className="field num" inputMode="numeric" value={f.dailyCap} onChange={(e) => set({ dailyCap: e.target.value.replace(/\D/g, "") })} /></label>
            <label><span className="label">From hour</span><input className="field num" inputMode="numeric" value={f.startHour} onChange={(e) => set({ startHour: e.target.value.replace(/\D/g, "") })} /></label>
            <label><span className="label">To hour</span><input className="field num" inputMode="numeric" value={f.endHour} onChange={(e) => set({ endHour: e.target.value.replace(/\D/g, "") })} /></label>
            <label className="flex items-end gap-2 pb-2"><input type="checkbox" className="size-5 accent-brand" checked={f.weekdaysOnly} onChange={(e) => set({ weekdaysOnly: e.target.checked })} /> Weekdays only</label>
          </div>
          <p className="quiet text-sm">Hours are in {b.timeZone.replace("_", " ")} time.</p>
          <div className="grid gap-4 sm:grid-cols-2"><label><span className="label">Name people see</span><input className="field" value={f.fromName} onChange={(e) => set({ fromName: e.target.value })} /></label><label><span className="label">Postal address</span><input className="field" value={f.address} onChange={(e) => set({ address: e.target.value })} /></label></div>
          <label className="block"><span className="label">Signature</span><textarea className="field" value={f.signature} onChange={(e) => set({ signature: e.target.value })} /></label>
          <div className="flex items-center gap-4"><button className="btn btn-main" disabled={save.pending}>{save.pending ? "Saving…" : "Save settings"}</button><Note result={save.result} /></div>
        </form>
      </details>
    </section>
  );
}

export function WeeklyReport({ on, to }: { on: boolean; to: string }) {
  return (
    <section className="flex flex-wrap items-center justify-between gap-4 border-t border-ink/15 py-6">
      <div><h2 className="head-2">Monday report</h2><p className="quiet mt-1">Posts, clicks, leads, replies and the next three jobs, sent to {to} on Monday morning.</p></div>
      <ActButton run={() => setWeeklyReport(!on)}>{on ? "Turn off" : "Turn on"}</ActButton>
    </section>
  );
}

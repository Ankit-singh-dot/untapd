"use client";

import { useState, useTransition } from "react";
import { ActButton, ActForm, Copy } from "@/components/app/act";
import { addDomain, checkSendingDomain, guessProvider, removeDomain } from "@/lib/mail/actions";
import { provider as find } from "@/lib/mail/providers";
import type { DnsRecord } from "@/lib/mail/service";

/** Every company address connects the same way, by proving its domain, whoever hosts the mailbox. */
export function Connect({ ready }: { ready: boolean }) {
  const [email, setEmail] = useState("");
  const [host, setHost] = useState<string | null>(null);
  const [looking, start] = useTransition();

  if (!host || host === "free")
    return (
      <form onSubmit={(e) => { e.preventDefault(); start(async () => setHost(await guessProvider(email))); }}>
        <label className="block"><span className="label text-base">Which address should mail come from?</span><input type="email" required autoComplete="email" value={email} onChange={(e) => { setEmail(e.target.value); setHost(null); }} placeholder="you@yourcompany.com" className="line-input w-full border-b-2 border-ink bg-transparent py-2 font-display text-3xl tracking-[-0.02em] outline-none focus:border-brand" /></label>
        {host === "free" && <p role="alert" className="mt-4 border-l-4 border-[#d97706] pl-3">That is a personal address. Use one on your own domain, like you@yourcompany.com.</p>}
        <div className="mt-5 flex flex-wrap items-center gap-5"><button className="btn btn-main min-h-12 px-7 text-base" disabled={looking}>{looking ? "Looking it up…" : "Continue"}</button><p className="quiet">You never give us your password.</p></div>
      </form>
    );
  return (
    <div className="space-y-5">
      <div><h2 className="head-2">{host === "other" ? `Verify ${email.split("@")[1]}` : `${email} is with ${find(host).label}`}</h2><p className="quiet mt-2 leading-relaxed">Prove the domain is yours by adding a few DNS records, once. Your mailbox, its password and the mail in it are not touched, and mail goes out as {email}.</p></div>
      {ready ? (
        <ActForm action={addDomain} submit="Show me the records" busy="Preparing…">
          <input type="hidden" name="email" value={email} />
          <div className="grid gap-4 sm:grid-cols-2"><label><span className="label">Name people see</span><input name="fromName" required maxLength={80} className="field" placeholder="Priya from Northlight" /></label><label><span className="label">Postal address</span><input name="address" required maxLength={300} className="field" placeholder="14 Link Road, Mumbai 400053" /></label></div>
        </ActForm>
      ) : <p className="border-l-4 border-[#d97706] pl-3">Domain sending is not switched on yet. It needs RESEND_API_KEY.</p>}
      <button type="button" className="btn btn-text" onClick={() => setHost(null)}>Use another address</button>
    </div>
  );
}

export function DomainCard({ d }: { d: { id: string; domain: string; verified: boolean; records: DnsRecord[]; host: { name: string; url: string } | null } }) {
  const plain = d.records.map((r) => `${r.type}  ${r.name}  ${r.value}${r.priority ? `  priority ${r.priority}` : ""}`).join("\n");
  if (d.verified) return <section className="flex flex-wrap items-center justify-between gap-4 border-t border-ink/15 py-5"><p className="flex items-center gap-2.5 text-lg font-medium"><span aria-hidden className="size-2 rounded-full bg-[#15803d]" />{d.domain} is verified</p><ActButton className="btn btn-text text-[0.9375rem]" run={() => removeDomain(d.id)} confirm={`Stop sending from ${d.domain}?`}>Remove</ActButton></section>;
  return (
    <section className="border-t border-ink/15 py-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div><h2 className="font-display text-3xl font-medium tracking-[-0.03em]">Add {d.records.length} records to {d.domain}</h2><p className="quiet mt-1">{d.host ? `Your domain is managed at ${d.host.name}. ` : ""}Make sure you are in the settings for {d.domain}, not another domain. Add these next to what is there, and do not change or delete anything.</p></div>
        <div className="flex flex-wrap gap-2">{d.host && <a className="btn btn-line" target="_blank" rel="noreferrer" href={d.host.url}>Open {d.host.name}</a>}<ActButton className="btn btn-main" run={() => checkSendingDomain(d.id)} busy="Checking…">Check</ActButton></div>
      </div>
      <ul className="mt-6">
        {d.records.map((r, i) => (
          <li key={i} className="grid gap-x-6 gap-y-2 border-t border-ink/10 py-4 md:grid-cols-[4rem_minmax(0,12rem)_minmax(0,1fr)]">
            <span className="font-medium">{r.type}</span>
            <span className="min-w-0"><span className="block break-all font-mono text-[0.8125rem]">{r.name}</span><Copy className="btn btn-text text-sm" text={r.name}>Copy name</Copy></span>
            <span className="min-w-0"><span className="block break-all font-mono text-[0.8125rem]">{r.value}{r.priority ? ` (priority ${r.priority})` : ""}</span><span className="flex flex-wrap gap-x-4"><Copy className="btn btn-text text-sm" text={r.value}>Copy value</Copy><span className="quiet text-sm">{r.what}</span></span></span>
          </li>
        ))}
      </ul>
      <div className="mt-4 flex flex-wrap gap-6"><a className="btn btn-text" href={`mailto:?subject=${encodeURIComponent(`DNS records for ${d.domain}`)}&body=${encodeURIComponent(`Please add these DNS records to ${d.domain}. Nothing existing should change.\n\n${plain}`)}`}>Send to whoever looks after the domain</a><Copy className="btn btn-text" text={plain}>Copy all</Copy><ActButton className="btn btn-text quiet" run={() => removeDomain(d.id)} confirm="Remove this domain?">Remove</ActButton></div>
    </section>
  );
}

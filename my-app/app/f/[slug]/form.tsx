"use client";

import { useActionState } from "react";
import { submitLead } from "@/lib/actions";

export function EnquiryForm({ slug, via, question, button, colour, ink }: { slug: string; via: string | null; question: string | null; button: string; colour: string; ink: string }) {
  const [result, send, pending] = useActionState(submitLead.bind(null, slug, via), null);
  if (result?.ok) return <p role="status" className="font-display text-4xl font-medium leading-tight tracking-[-0.03em]">{result.message ?? "Thank you."}</p>;
  const box = "line-input w-full border-b-2 border-black/25 bg-transparent py-2 text-xl outline-none focus:border-black";
  return (
    <form action={send} className="w-full max-w-lg space-y-7">
      <label className="block"><span className="text-[0.9375rem]">Your name</span><input name="name" required maxLength={120} autoComplete="name" className={box} /></label>
      <label className="block"><span className="text-[0.9375rem]">Email</span><input name="email" type="email" required autoComplete="email" className={box} /></label>
      <label className="block"><span className="text-[0.9375rem]">Phone, if you prefer a call</span><input name="phone" maxLength={40} autoComplete="tel" className={box} /></label>
      {question && <label className="block"><span className="text-[0.9375rem]">{question}</span><textarea name="answer" rows={2} maxLength={1000} className={box} /></label>}
      <div aria-hidden className="absolute -left-[9999px]"><input name="website_confirm" tabIndex={-1} autoComplete="off" /></div>
      {result && !result.ok && <p role="alert" className="text-[#b91c1c]">{result.error}</p>}
      <button disabled={pending} className="min-h-14 cursor-pointer rounded-[4px] px-8 text-lg font-semibold disabled:opacity-60" style={{ background: colour, color: ink }}>{pending ? "Sending…" : button}</button>
    </form>
  );
}

"use client";

import { useState } from "react";
import { ActButton, ActForm, Note, useAct } from "@/components/app/act";
import { addReply, answerReply, handleReply, saveBooking } from "@/lib/mail/actions";
import { cn } from "@/lib/utils";

const INTENT: Record<string, [string, string]> = { interested: ["Wants to go ahead", "bg-[#15803d]"], question: ["Has a question", "bg-brand"], later: ["Not now", "bg-[#d97706]"], no: ["Said no", "bg-ink/40"] };

export function AddReply() {
  return (
    <ActForm action={addReply} submit="Add reply" busy="Reading it…">
      <p className="quiet leading-relaxed">If someone answered to your own inbox, paste it here. Their follow-ups stop, they join Leads, and an answer is drafted.</p>
      <label className="block"><span className="label">Their email address</span><input type="email" name="email" required className="field" placeholder="riya@example.com" /></label>
      <label className="block"><span className="label">What they wrote</span><textarea name="text" required maxLength={6000} className="field" /></label>
    </ActForm>
  );
}

export function Booking({ url }: { url: string }) {
  return (
    <details className="border-t border-ink/15 py-5" open={!url}>
      <summary className="cursor-pointer font-medium">{url ? "Meeting link is set" : "Add your meeting link"}</summary>
      <ActForm className="mt-4 max-w-2xl" action={saveBooking} submit="Save link" main={false}>
        <label className="block"><span className="label">Booking page</span><input key={url} name="url" defaultValue={url} className="field" placeholder="https://cal.com/yourname" /><span className="quiet mt-1.5 block text-sm">Calendly, Cal.com, Google or any other. It goes into the drafted answer when someone is interested, and you still press send. Leave it blank to remove it.</span></label>
      </ActForm>
    </details>
  );
}

export function ReplyCard({ reply: r, booking }: { booking: string; reply: { id: string; who: string; email: string; to: string; subject: string; text: string; intent: string | null; draft: string; when: string; done: boolean } }) {
  const [text, setText] = useState(r.draft);
  const { pending, result, act } = useAct();
  return (
    <article className={cn("border-t border-ink/15 py-6", r.done && "quiet")}>
      <div className="flex flex-wrap items-baseline justify-between gap-3"><h2 className="text-lg font-medium">{r.who}<span className="quiet font-normal">, {r.email}</span></h2><p className="quiet num text-[0.9375rem]">{r.when}</p></div>
      <p className="quiet mt-0.5 flex flex-wrap items-center gap-x-4 text-[0.9375rem]">{r.subject}{r.intent && INTENT[r.intent] && <span className="flex items-center gap-2 text-ink"><span aria-hidden className={cn("size-2 rounded-full", INTENT[r.intent][1])} />{INTENT[r.intent][0]}</span>}</p>
      <p className="mt-3 whitespace-pre-line break-words leading-relaxed">{r.text || "Empty message"}</p>
      {r.done ? <div className="mt-3"><ActButton className="btn btn-text text-[0.9375rem]" run={() => handleReply(r.id, false)}>Open again</ActButton></div> : (
        <form className="mt-4 space-y-3" onSubmit={(e) => { e.preventDefault(); act(() => answerReply(r.id, text)); }}>
          <textarea aria-label={`Answer ${r.who}`} className="field" value={text} onChange={(e) => setText(e.target.value)} placeholder="Your answer" />
          {/\[[^\]]{2,60}\]/.test(text) && <p className="text-[0.9375rem] text-[#b45309]">Fill in the part in [brackets] before sending.</p>}
          <div className="flex flex-wrap items-center gap-3"><button className="btn btn-main" disabled={pending || text.trim().length < 2}>{pending ? "Sending…" : `Send from ${r.to}`}</button>{booking && !text.includes(booking) && <button type="button" className="btn btn-line" onClick={() => setText((t) => `${t.trim()}${t.trim() ? "\n\n" : ""}You can pick a time that suits you here: ${booking}`)}>Add meeting link</button>}<ActButton run={() => handleReply(r.id, true)}>No answer needed</ActButton><Note result={result} /></div>
        </form>
      )}
    </article>
  );
}

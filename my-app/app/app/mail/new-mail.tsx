"use client";

import { useState } from "react";
import { ActForm } from "@/components/app/act";
import { createMailCampaign } from "@/lib/mail/actions";
import { TRIGGERS } from "@/lib/mail/providers";

const HINT: Record<string, string> = {
  LIST: "Invite past customers to the December tasting. Reply to book a seat.",
  NEW_LEAD: "Thank them, say who will call and when, and ask what matters most.",
  WON: "Thank them, then ask for a short Google review after a few days.",
  QUIET: "Ask if it is still on their mind and offer a ten minute call.",
};

export function NewMail({ lists }: { lists: { id: string; name: string }[] }) {
  const [trigger, setTrigger] = useState("LIST");
  return (
    <ActForm action={createMailCampaign} submit="Draft it" busy="Writing…">
      <div className="grid gap-4 sm:grid-cols-3">
        <label><span className="label">Who gets it</span><select name="trigger" className="field" value={trigger} onChange={(e) => setTrigger(e.target.value)}>{Object.entries(TRIGGERS).map(([k, t]) => <option key={k} value={k}>{t.label}</option>)}</select></label>
        {trigger === "LIST" ? <label><span className="label">List</span><select name="listId" className="field" required defaultValue={lists[0]?.id ?? ""}>{lists.length ? lists.map((l) => <option key={l.id} value={l.id}>{l.name}</option>) : <option value="">Add one under People</option>}</select></label> : <p className="quiet self-end pb-2 text-[0.9375rem] leading-snug">{TRIGGERS[trigger].detail}</p>}
        <label><span className="label">How many emails</span><select name="count" className="field" defaultValue="2"><option value="1">One</option><option value="2">Two</option><option value="3">Three</option><option value="4">Four</option></select></label>
      </div>
      <label className="block"><span className="label">What should it achieve?</span><textarea name="purpose" required maxLength={800} className="field" placeholder={HINT[trigger]} /></label>
    </ActForm>
  );
}

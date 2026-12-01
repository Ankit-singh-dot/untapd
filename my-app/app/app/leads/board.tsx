"use client";

import { useState } from "react";
import { ActButton, Note, useAct } from "@/components/app/act";
import { deleteLead, updateLead } from "@/lib/actions";
import { cn } from "@/lib/utils";

interface LeadItem { id: string; name: string; email: string | null; phone: string | null; company: string | null; message: string | null; source: string; stage: string; value: number | null; notes: string; followUp: string; added: string }
const STAGES = [["NEW", "New"], ["CONTACTED", "Replied"], ["QUALIFIED", "Serious"], ["WON", "Won"], ["LOST", "Lost"]] as const;

export function Board({ leads }: { leads: LeadItem[] }) {
  const [stage, setStage] = useState<string>("ALL");
  const [open, setOpen] = useState<string | null>(null);
  const shown = leads.filter((l) => stage === "ALL" || l.stage === stage);
  return (
    <div>
      <div className="mb-2 flex flex-wrap gap-x-6 gap-y-1 border-b border-ink/15">
        {[["ALL", "All"] as const, ...STAGES].map(([k, label]) => <button key={k} type="button" aria-pressed={stage === k} onClick={() => setStage(k)} className={cn("num -mb-px cursor-pointer border-b-2 pb-2.5", stage === k ? "border-brand font-medium" : "quiet border-transparent")}>{label} {k === "ALL" ? leads.length : leads.filter((l) => l.stage === k).length}</button>)}
      </div>
      {shown.length === 0 && <p className="quiet py-6">No one here.</p>}
      <ul>
        {shown.map((l) => (
          <li key={l.id} className="border-b border-ink/10">
            <div className="grid items-center gap-x-6 gap-y-2 py-3.5 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_9rem]">
              <button type="button" aria-expanded={open === l.id} onClick={() => setOpen(open === l.id ? null : l.id)} className="min-w-0 cursor-pointer text-left"><span className="block truncate text-lg font-medium">{l.name}{l.company && <span className="quiet font-normal">, {l.company}</span>}</span><span className="quiet block truncate text-[0.9375rem]">{l.message?.replace(/\n+/g, " ") || l.email || l.phone}</span></button>
              <p className="quiet num text-[0.9375rem]">{l.source}, {l.added}{l.value ? `, worth ${l.value.toLocaleString()}` : ""}</p>
              <Stage lead={l} />
            </div>
            {open === l.id && <Detail key={l.id} lead={l} />}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Stage({ lead }: { lead: LeadItem }) {
  const { pending, result, act } = useAct();
  return <div><select aria-label={`Stage for ${lead.name}`} className="field" value={lead.stage} disabled={pending} onChange={(e) => { const stage = e.target.value; act(() => updateLead(lead.id, { stage })); }}>{STAGES.map(([k, label]) => <option key={k} value={k}>{label}</option>)}</select>{result && !result.ok && <Note result={result} />}</div>;
}

function Detail({ lead }: { lead: LeadItem }) {
  const [notes, setNotes] = useState(lead.notes);
  const [value, setValue] = useState(lead.value?.toString() ?? "");
  const [followUp, setFollowUp] = useState(lead.followUp);
  const { pending, result, act } = useAct();
  return (
    <div className="arrive grid gap-8 pb-8 pt-2 lg:grid-cols-2">
      <div className="space-y-4">
        {lead.message && <p className="whitespace-pre-line leading-relaxed">{lead.message}</p>}
        <div className="flex flex-wrap gap-2">
          {lead.email && <a className="btn btn-main" href={`mailto:${lead.email}?subject=${encodeURIComponent("Your enquiry")}`}>Email {lead.name.split(" ")[0]}</a>}
          {lead.phone && <a className="btn btn-line" href={`tel:${lead.phone}`}>Call {lead.phone}</a>}
          {lead.phone && <a className="btn btn-line" target="_blank" rel="noreferrer" href={`https://wa.me/${lead.phone.replace(/\D/g, "")}`}>WhatsApp</a>}
        </div>
        <ActButton className="btn btn-text text-[#b91c1c]" confirm={`Delete ${lead.name}? This cannot be undone.`} run={() => deleteLead(lead.id)}>Delete lead</ActButton>
      </div>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); act(() => updateLead(lead.id, { notes, value, followUp })); }}>
        <label className="block"><span className="label">Notes</span><textarea className="field" value={notes} maxLength={4000} onChange={(e) => setNotes(e.target.value)} /></label>
        <div className="grid grid-cols-2 gap-3"><label><span className="label">Worth</span><input className="field num" inputMode="numeric" value={value} onChange={(e) => setValue(e.target.value.replace(/\D/g, ""))} /></label><label><span className="label">Follow up on</span><input type="date" className="field" value={followUp} onChange={(e) => setFollowUp(e.target.value)} /></label></div>
        <div className="flex items-center gap-4"><button className="btn btn-line" disabled={pending}>Save</button><Note result={result} /></div>
      </form>
    </div>
  );
}

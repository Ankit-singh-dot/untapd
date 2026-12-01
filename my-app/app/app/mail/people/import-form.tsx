"use client";

import { useState } from "react";
import { ActForm } from "@/components/app/act";
import { importList } from "@/lib/mail/actions";
import { PERMISSIONS } from "@/lib/mail/providers";
import { cn } from "@/lib/utils";

const WAYS = [["file", "CSV or Excel"], ["link", "Google Sheet link"], ["paste", "Paste"]] as const;

export function ImportForm() {
  const [way, setWay] = useState<string>("file");
  return (
    <ActForm action={importList} submit="Add people" busy="Checking addresses…">
      <div className="flex gap-6 border-b border-ink/15">{WAYS.map(([k, l]) => <button key={k} type="button" aria-pressed={way === k} onClick={() => setWay(k)} className={cn("-mb-px cursor-pointer border-b-2 pb-2", way === k ? "border-brand font-medium" : "quiet border-transparent")}>{l}</button>)}</div>
      {way === "file" && <label className="block"><span className="label">Sheet</span><input type="file" name="file" required accept=".csv,.tsv,.txt,.xlsx" className="field file:mr-3 file:cursor-pointer file:border-0 file:bg-transparent file:font-medium" /></label>}
      {way === "link" && <label className="block"><span className="label">Link</span><input name="link" required className="field" placeholder="https://docs.google.com/spreadsheets/d/…" /><span className="quiet mt-1.5 block text-sm">In the sheet press Share and choose Anyone with the link can view. You can turn that off after adding, but then it cannot be read again.</span></label>}
      {way === "paste" && <label className="block"><span className="label">Addresses, one on each line</span><textarea name="paste" required className="field" placeholder={"Riya Kapoor <riya@example.com>\nArjun, arjun@example.com"} /></label>}
      <div className="grid gap-4 sm:grid-cols-2">
        <label><span className="label">Name this list</span><input name="name" required maxLength={80} className="field" placeholder="Customers 2026" /></label>
        <label><span className="label">How do you know them?</span><select name="permission" required defaultValue="" className="field"><option value="" disabled>Choose one</option>{PERMISSIONS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</select></label>
      </div>
    </ActForm>
  );
}

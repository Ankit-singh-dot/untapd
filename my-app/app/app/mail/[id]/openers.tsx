"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ActButton, Note, useAct } from "@/components/app/act";
import type { Result } from "@/lib/actions";
import { approveAllOpeners, approveOpener, retryOpener, writeOpeners } from "@/lib/mail/actions";
import type { OpenerRow } from "@/lib/mail/openers";

interface Props { campaignId: string; rows: OpenerRow[]; left: number; inMail: boolean; locked: boolean; onAdd: () => void; prepare: () => Promise<Result> }

export function Openers({ campaignId, rows, left, inMail, locked, onAdd, prepare }: Props) {
  const router = useRouter();
  const [going, setGoing] = useState(false);
  const [todo, setTodo] = useState<number | null>(null);
  const [error, setError] = useState("");
  const stop = useRef(false);
  useEffect(() => () => { stop.current = true; }, []);

  const drafts = rows.filter((r) => r.line && !r.approved).length;
  const ready = rows.filter((r) => r.approved).length;
  const remaining = todo ?? left;

  async function go() {
    stop.current = false;
    setGoing(true);
    setError("");
    try {
      const saved = await prepare();
      if (!saved.ok) return setError(saved.error);
      for (;;) {
        const r = await writeOpeners(campaignId);
        if (!r.ok) return setError(r.error);
        setTodo(r.left ?? 0);
        if (!r.left || stop.current) return;
      }
    } catch {
      setError("The connection dropped. Press the button to carry on from here.");
    } finally {
      setGoing(false);
      setTodo(null);
      router.refresh();
    }
  }

  return (
    <section className="border-t border-ink/15 pt-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 max-w-xl"><h2 className="head-2">Personal first lines</h2><p className="quiet mt-1.5 leading-relaxed">We read each person&rsquo;s company website and write one line it proves. Only lines you approve are sent. Everyone else gets the normal email.</p></div>
        {going ? <button type="button" className="btn btn-line" onClick={() => { stop.current = true; }}>Stop</button> : left > 0 && <button type="button" className="btn btn-main" onClick={go}>{rows.length ? `Write the other ${left}` : `Write for ${left} ${left === 1 ? "person" : "people"}`}</button>}
      </div>
      <div aria-live="polite">{going && <p className="quiet num mt-3">Reading websites and writing. {remaining} left. You can stop and carry on later.</p>}</div>
      {error && <p role="alert" className="mt-3 text-[0.9375rem] text-[#b91c1c]">{error}</p>}
      {rows.length > 0 && (
        <>
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3"><p className="num font-medium">{ready} approved{drafts ? `, ${drafts} to check` : ""}</p>{drafts > 0 && <ActButton confirm={`Approve ${drafts} ${drafts === 1 ? "line" : "lines"}? They are sent in your name, so read them first.`} run={() => approveAllOpeners(campaignId)} busy="Approving…">Approve all</ActButton>}</div>
          {ready > 0 && !inMail && <p className="mt-3 flex flex-wrap items-center gap-3 border-l-4 border-[#d97706] pl-3">The first email does not use these lines yet.{!locked && <button type="button" className="btn btn-text" onClick={onAdd}>Add them after the greeting</button>}</p>}
          <ul className="mt-3 max-h-[36rem] overflow-y-auto" data-lenis-prevent>{rows.map((r) => <Line key={`${r.id}:${r.line}:${r.approved}:${r.note}`} row={r} />)}</ul>
        </>
      )}
    </section>
  );
}

function Line({ row: r }: { row: OpenerRow }) {
  const [text, setText] = useState(r.line);
  const save = useAct();
  const changed = text.trim() !== r.line;
  return (
    <li className="border-t border-ink/10 py-4">
      <p className="flex flex-wrap items-baseline justify-between gap-x-4"><span className="min-w-0 break-words font-medium">{r.name}</span><span className="quiet text-sm">{r.approved ? "Approved" : r.line ? "To check" : `${r.note}, so the normal email`}</span></p>
      <textarea aria-label={`Personal line for ${r.name}`} className="field mt-2 min-h-16" maxLength={300} placeholder="Write one yourself, or leave it blank" value={text} onChange={(e) => setText(e.target.value)} />
      {r.quote && <p className="quiet mt-1.5 break-words text-sm">Their site says: &ldquo;{r.quote}&rdquo; {r.page && <a className="underline underline-offset-4" href={r.page} target="_blank" rel="noreferrer noopener">Open page</a>}</p>}
      <div className="mt-2 flex flex-wrap items-center gap-4">
        {text.trim() && (!r.approved || changed) && <button type="button" className="btn btn-line" disabled={save.pending} onClick={() => save.act(() => approveOpener(r.id, text))}>{save.pending ? "Saving…" : "Approve"}</button>}
        {r.line && <button type="button" className="btn btn-text text-[0.9375rem]" disabled={save.pending} onClick={() => save.act(() => approveOpener(r.id, ""))}>Use the normal email</button>}
        {!r.approved && <button type="button" className="btn btn-text text-[0.9375rem]" disabled={save.pending} onClick={() => save.act(() => retryOpener(r.id))}>Reset</button>}
        <Note result={save.result} />
      </div>
    </li>
  );
}

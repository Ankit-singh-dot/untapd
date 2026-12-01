"use client";

import { useState, useTransition } from "react";
import { unsubscribe } from "@/lib/mail/actions";

export function LeaveForm({ token, name, gone }: { token: string; name: string; gone: boolean }) {
  const [done, setDone] = useState(gone);
  const [failed, setFailed] = useState(false);
  const [pending, start] = useTransition();
  if (done) return <h1 className="head-1">Done. {name} will not email you again.</h1>;
  return (
    <>
      <h1 className="head-1">Stop emails from {name}?</h1>
      <button type="button" className="btn btn-main mt-8 min-h-12 px-7 text-base" disabled={pending} onClick={() => start(async () => { try { await unsubscribe(token); setDone(true); } catch { setFailed(true); } })}>{pending ? "Saving…" : "Yes, stop"}</button>
      {failed && <p role="alert" className="mt-4 text-[#b91c1c]">That did not save. Try again.</p>}
    </>
  );
}

"use client";

/* eslint-disable @next/next/no-img-element -- pictures come from signed-in routes the image optimiser cannot reach */
import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { setPictureArchived } from "@/lib/actions";
import { PostFrame, Creative, type FrameBrand, type FramePost } from "@/components/app/post-frame";
import { Copy } from "@/components/app/act";
import { FORMAT_LABEL, HOW_TO, isPortrait, pageName, PLATFORM_LABEL, type Answers, type Brief, type Plan, type PlatformName, type PostDetail } from "@/lib/types";
import { cn } from "@/lib/utils";

interface Picture { id: string; shows: string; off: boolean }
interface Saved { brief: Brief; pictures: Picture[]; colours: string[]; fonts: string[]; logo: boolean; url: string }
interface PageRead { path: string; title: string; words: number; headline: string }
interface Audit { score: number; findings: { id: string; level: string; title: string; detail: string }[] }
type Event = Record<string, unknown> & { t: string };

async function readEvents(url: string, body: unknown, onEvent: (e: Event) => void, signal: AbortSignal) {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal });
  if (!res.ok || !res.body) throw new Error(((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? "The server did not answer. Try again.");
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let finished = false;
  for (;;) {
    const { done, value } = await reader.read();
    buffer += decoder.decode(value, { stream: !done });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const l of lines) {
      if (!l) continue;
      const event = JSON.parse(l) as Event;
      if (event.t === "error") throw new Error(String(event.message));
      if (event.t === "done") finished = true;
      onEvent(event);
    }
    if (done) break;
  }
  if (!finished) throw new Error("The connection dropped before we finished. Try again.");
}

const host = (url: string) => url.replace(/^https?:\/\/(www\.)?/, "").replace(/\/.*$/, "");

export function Onboarding({ saved, returning }: { saved: Saved | null; returning: boolean }) {
  const [step, setStep] = useState<"address" | "read" | "ask" | "show">(saved && !returning ? "read" : "address");
  const [url, setUrl] = useState(saved?.url ?? "");
  const [noSite, setNoSite] = useState(false);
  const [name, setName] = useState("");
  const [about, setAbout] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const [pages, setPages] = useState<PageRead[]>([]);
  const [pictures, setPictures] = useState<Picture[]>(saved?.pictures ?? []);
  const [colours, setColours] = useState<string[]>(saved?.colours ?? []);
  const [fonts, setFonts] = useState<string[]>(saved?.fonts ?? []);
  const [logo, setLogo] = useState(saved?.logo ? 1 : 0);
  const [audit, setAudit] = useState<Audit | null>(null);
  const [brief, setBrief] = useState<Brief | null>(saved?.brief ?? null);
  const [answers, setAnswers] = useState<Answers | null>(null);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);

  const scan = useCallback(async () => {
    abort.current?.abort();
    const control = (abort.current = new AbortController());
    setError("");
    setBusy(true);
    setPages([]); setPictures([]); setColours([]); setFonts([]); setLogo(0); setAudit(null); setBrief(null);
    setStep("read");
    try {
      await readEvents("/api/onboarding/scan", noSite ? { name, about } : { url }, (e) => {
        if (e.t === "page") setPages((p) => [...p, e as unknown as PageRead]);
        if (e.t === "picture") setPictures((p) => (p.some((x) => x.id === e.id) ? p : [...p, { id: String(e.id), shows: "", off: false }]));
        if (e.t === "described") setPictures((p) => p.map((x) => (x.id === e.id ? { ...x, shows: String(e.shows), off: !e.usable } : x)));
        if (e.t === "colours") setColours(e.colours as string[]);
        if (e.t === "fonts") setFonts(e.fonts as string[]);
        if (e.t === "logo") setLogo(Date.now());
        if (e.t === "audit") setAudit(e as unknown as Audit);
        if (e.t === "brief") setBrief(e.brief as Brief);
      }, control.signal);
    } catch (e) {
      if (control.signal.aborted) return;
      setError(e instanceof Error ? e.message : "Something went wrong");
      setStep("address");
    } finally {
      if (!control.signal.aborted) setBusy(false);
    }
  }, [about, name, noSite, url]);

  if (step === "address")
    return (
      <Frame tone="blue" returning={returning}>
        <form className="flex flex-1 flex-col justify-center pb-16" onSubmit={(e) => { e.preventDefault(); void scan(); }}>
          {noSite ? (
            <>
              <h1 className="font-display text-[clamp(2.5rem,6vw,5.5rem)] font-medium leading-[0.96] tracking-[-0.04em]">Tell us about the business.</h1>
              <div className="mt-10 max-w-3xl space-y-6">
                <label className="block"><span className="mb-2 block text-lg">Name</span><input required value={name} onChange={(e) => setName(e.target.value)} className="w-full line-input border-b-2 border-white bg-transparent py-2 font-display text-3xl outline-none" /></label>
                <label className="block"><span className="mb-2 block text-lg">What you sell, who buys it, and why they pick you</span><textarea required minLength={30} rows={4} value={about} onChange={(e) => setAbout(e.target.value)} className="w-full line-input border-b-2 border-white bg-transparent py-2 text-xl leading-relaxed outline-none" /></label>
              </div>
            </>
          ) : (
            <label className="block">
              <span className="block font-display text-[clamp(3rem,8.5vw,8.5rem)] font-medium leading-[0.92] tracking-[-0.045em]">What&rsquo;s your website?</span>
              <input required autoFocus inputMode="url" autoComplete="url" spellCheck={false} autoCapitalize="none" placeholder="yourcompany.com" value={url} onChange={(e) => setUrl(e.target.value)} className="mt-12 w-full max-w-5xl line-input border-b-2 border-white bg-transparent pb-3 font-display text-[clamp(1.75rem,4.5vw,4rem)] tracking-[-0.03em] outline-none placeholder:text-white/45" />
            </label>
          )}
          {error && <p role="alert" className="mt-5 max-w-2xl bg-white px-4 py-3 text-[#b91c1c]">{error}</p>}
          <div className="mt-8 flex flex-wrap items-center gap-x-8 gap-y-4">
            <button disabled={busy} className="btn min-h-14 bg-white px-8 text-lg text-brand hover:bg-ink hover:text-white">{noSite ? "Start from this" : "Read my site"}</button>
            <button type="button" className="cursor-pointer text-lg underline underline-offset-4" onClick={() => { setNoSite(!noSite); setError(""); }}>{noSite ? "I have a website" : "I don't have one yet"}</button>
          </div>
          {!noSite && <p className="mt-8 max-w-xl text-lg leading-relaxed text-white/85">We read it like a new customer would, take your own pictures and colours, and come back with your first two weeks of marketing.</p>}
        </form>
      </Frame>
    );

  if (step === "read")
    return (
      <Frame returning={returning}>
        <ReadBack {...{ url: noSite ? "" : url, busy, pages, pictures, colours, fonts, logo, audit, brief }} onToggle={(id, off) => { setPictures((p) => p.map((x) => (x.id === id ? { ...x, off } : x))); void setPictureArchived(id, off); }} onBack={() => { abort.current?.abort(); setBusy(false); setStep("address"); }} onNext={() => setStep("ask")} />
      </Frame>
    );

  if (step === "ask" && brief) return <Frame returning={returning}><Questions brief={brief} pictures={pictures.filter((p) => !p.off)} onBack={() => setStep("read")} onDone={(a) => { setAnswers(a); setStep("show"); }} /></Frame>;
  if (step === "show" && brief && answers) return <Show answers={answers} brief={brief} brand={{ name: brief.name, hasLogo: !!logo, colour: colours[0] ?? "#1a1a1a", site: host(url) }} pictures={pictures.filter((p) => !p.off)} onBack={() => setStep("ask")} />;
  return null;
}

function Frame({ children, tone, returning }: { children: ReactNode; tone?: "blue"; returning?: boolean }) {
  return (
    <main className={cn("flex min-h-svh flex-col px-5 sm:px-10 lg:px-16", tone === "blue" ? "bg-brand text-white selection:bg-white selection:text-brand" : "bg-paper text-ink")}>
      <div className="flex h-20 shrink-0 items-center justify-between">
        <Image src="/wordmark.png" alt="Untapd" width={110} height={37} className={cn("h-8 w-auto", tone !== "blue" && "invert")} />
        {returning && <Link href="/app" className="text-[0.9375rem] underline underline-offset-4">Back to workspace</Link>}
      </div>
      {children}
    </main>
  );
}

function ReadBack({ url, busy, pages, pictures, colours, fonts, logo, audit, brief, onToggle, onBack, onNext }: {
  url: string; busy: boolean; pages: PageRead[]; pictures: Picture[]; colours: string[]; fonts: string[]; logo: number; audit: Audit | null; brief: Brief | null;
  onToggle: (id: string, off: boolean) => void; onBack: () => void; onNext: () => void;
}) {
  const kept = pictures.filter((p) => !p.off).length;
  const doing = pages.length === 0 ? "Opening the site" : pictures.length === 0 && colours.length === 0 ? "Reading the pages" : !brief ? "Working out what you do" : "Looking at your pictures";
  return (
    <div className="flex-1 pb-32">
      <div className="max-w-5xl pb-10 pt-4">
        {brief ? (
          <div className="arrive">
            <h1 className="font-display text-[clamp(2.5rem,6vw,5.5rem)] font-medium leading-[0.95] tracking-[-0.04em]">{brief.name}</h1>
            <p className="mt-5 max-w-3xl text-[clamp(1.25rem,2vw,1.75rem)] leading-snug">{brief.oneLine}</p>
          </div>
        ) : (
          <h1 className="font-display text-[clamp(2.5rem,6vw,5.5rem)] font-medium leading-[0.95] tracking-[-0.04em]">{url ? host(url) : "Reading"}</h1>
        )}
        {busy && <div role="status" className="mt-8 max-w-md"><p className="quiet text-lg">{doing}</p><div className="mt-3 h-0.5 bg-ink/10"><div className="scan-line h-full bg-brand" /></div></div>}
      </div>

      <div className="grid grid-cols-1 gap-x-16 gap-y-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
        <div className="space-y-10">
          {(colours.length > 0 || logo > 0 || fonts.length > 0) && (
            <section className="arrive">
              <h2 className="head-2 mb-4">How you look</h2>
              <div className="flex h-24 overflow-hidden rounded-[4px] border border-ink/15">
                {logo > 0 && <div className="grid w-32 shrink-0 place-items-center bg-[#e9e9e4] p-3"><img src={`/api/logo?v=${logo}`} alt="Your logo" className="max-h-full max-w-full object-contain" /></div>}
                {colours.map((c, i) => <div key={c} className="arrive flex-1" style={{ background: c, animationDelay: `${i * 90}ms` }} title={c} />)}
              </div>
              <p className="quiet mt-3 text-[0.9375rem]">{[colours.map((c) => c.toUpperCase()).join("  "), fonts.length ? `Set in ${fonts.join(" and ")}` : ""].filter(Boolean).join(". ")}</p>
            </section>
          )}
          {pages.length > 0 && !brief && (
            <section>
              <h2 className="head-2 mb-3">What we have read</h2>
              <ul>{pages.map((p) => <li key={p.path} className="arrive border-t border-ink/10 py-3"><p className="font-medium">{p.headline || p.title}</p><p className="quiet num text-[0.9375rem]">{p.path}, {p.words.toLocaleString()} words</p></li>)}</ul>
            </section>
          )}
          {brief && brief.proof.length > 0 && (
            <section className="arrive">
              <h2 className="head-2 mb-1">Reasons to believe you</h2>
              <p className="quiet mb-4 text-[0.9375rem]">Each one is in your own words. Every post starts from one of these.</p>
              <ul>{brief.proof.map((p) => <li key={p.quote} className="border-t border-ink/10 py-3.5"><p className="font-medium leading-snug">{p.claim}</p><p className="mt-1.5 font-serif text-lg italic leading-snug text-ink/70">&ldquo;{p.quote}&rdquo;</p><p className="quiet mt-1 text-sm">{pageName(p.page)}</p></li>)}</ul>
            </section>
          )}
          {brief && brief.gaps.length > 0 && (
            <section className="arrive">
              <h2 className="head-2 mb-4">What a buyer can&rsquo;t find out</h2>
              <ul>{brief.gaps.map((g) => <li key={g.title} className="border-t border-ink/10 py-3.5"><p className="font-medium">{g.title}</p><p className="quiet mt-1 leading-relaxed">{g.detail}</p></li>)}</ul>
            </section>
          )}
          {audit && audit.findings.length > 0 && (
            <section className="arrive">
              <h2 className="head-2 mb-4">Site health: {audit.score} out of 100</h2>
              <ul>{audit.findings.map((f) => <li key={f.id} className="border-t border-ink/10 py-3"><p className="font-medium">{f.title}</p><p className="quiet text-[0.9375rem]">{f.detail}</p></li>)}</ul>
            </section>
          )}
        </div>

        <section>
          {pictures.length > 0 && (
            <>
              <div className="mb-4 flex items-baseline justify-between gap-4"><h2 className="head-2">Your pictures</h2><p className="quiet text-[0.9375rem]">{busy ? `${pictures.length} found` : `${kept} in use. Tap one to leave it out.`}</p></div>
              <div className="columns-2 gap-3 sm:columns-3">
                {pictures.map((p) => (
                  <button key={p.id} type="button" disabled={busy} aria-pressed={!p.off} onClick={() => onToggle(p.id, !p.off)} className="develop mb-3 block w-full cursor-pointer break-inside-avoid text-left disabled:cursor-default">
                    <img src={`/api/media/${p.id}?w=640`} alt={p.shows || "From your site"} className={cn("w-full transition", p.off && "opacity-25 grayscale")} />
                    {p.off && <span className="quiet text-sm">Left out</span>}
                  </button>
                ))}
              </div>
            </>
          )}
          {!busy && pictures.length === 0 && <p className="quiet border border-dashed border-ink/25 p-6 leading-relaxed">We found no pictures big enough to post. Your posts will use your colours and words, and you can add photos later under Brand.</p>}
        </section>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-20 flex items-center justify-between gap-4 border-t border-ink/15 bg-paper px-5 py-4 sm:px-10 lg:px-16">
        <button type="button" className="btn btn-line" onClick={onBack}>{busy ? "Stop" : "Use another address"}</button>
        <button type="button" className="btn btn-main min-h-12 px-7 text-base" disabled={!brief || busy} onClick={onNext}>{busy ? "Still reading" : "That's us, continue"}</button>
      </div>
    </div>
  );
}

const GOALS = [
  { label: "More enquiries", unit: "enquiries" },
  { label: "More direct sales", unit: "sales" },
  { label: "Sell out a launch or event", unit: "places or units" },
  { label: "Hire good people", unit: "hires" },
  { label: "Bring past customers back", unit: "returning customers" },
];
const HOURS = ["Under an hour a week", "One to three hours", "Half a day", "We have a person on it"];
const CHANNELS = ["LinkedIn", "Instagram", "Facebook", "X", "Blog", "Email"];

function Questions({ brief, pictures, onBack, onDone }: { brief: Brief; pictures: Picture[]; onBack: () => void; onDone: (a: Answers) => void }) {
  const [i, setI] = useState(0);
  const [custom, setCustom] = useState<string[]>(brief.questions.map(() => ""));
  const [goal, setGoal] = useState("");
  const [target, setTarget] = useState("");
  const [lastWin, setLastWin] = useState("");
  const [objection, setObjection] = useState("");
  const [hours, setHours] = useState("");
  const [channels, setChannels] = useState<string[]>([]);

  const submit = () => onDone({ goal, goalTarget: target ? Number(target) : undefined, lastWin, objection, hours: hours || HOURS[1], channels, custom: brief.questions.map((q, n) => ({ ask: q.ask, answer: custom[n] })) });

  const steps: { ask: string; why: string; ready: boolean; skip?: boolean; body: ReactNode }[] = [
    ...brief.questions.map((q, n) => ({
      ask: q.ask, why: q.why, ready: !!custom[n].trim(), skip: true,
      body: <Choices options={q.options} value={custom[n]} onPick={(v) => setCustom((c) => c.map((x, k) => (k === n ? v : x)))} other />,
    })),
    {
      ask: "Think of the last customer you were glad to win. What made them say yes?", why: "That moment is usually your best post, and it is almost never on the website.", ready: lastWin.trim().length > 3, skip: true,
      body: <Long value={lastWin} set={setLastWin} placeholder="They had tried two agencies. We showed them the numbers in the first call and they signed that week." />,
    },
    {
      ask: "And the ones who say no. What do they tell you?", why: "We answer it in public, so you hear it less.", ready: objection.trim().length > 2, skip: true,
      body: <Long value={objection} set={setObjection} placeholder="Too expensive. Not sure we work with companies their size. They wanted it faster." />,
    },
    {
      ask: "What has to happen in the next 90 days?", why: "Everything in the plan is chosen to move this one thing.", ready: !!goal,
      body: (
        <>
          <Choices options={GOALS.map((g) => g.label)} value={goal} onPick={setGoal} other />
          {goal && <label className="arrive mt-6 flex flex-wrap items-center gap-3 text-xl">How many {GOALS.find((g) => g.label === goal)?.unit ?? "would be a win"}? <input inputMode="numeric" value={target} onChange={(e) => setTarget(e.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="25" className="num w-28 line-input border-b-2 border-ink bg-transparent py-1 text-center font-display text-2xl outline-none focus:border-brand" /></label>}
        </>
      ),
    },
    {
      ask: "How much time can you really give this, and where?", why: "A plan you keep to beats a bigger one you drop.", ready: !!hours && channels.length > 0,
      body: (
        <>
          <Choices options={HOURS} value={hours} onPick={setHours} />
          <p className="mb-3 mt-8 text-lg">Where your buyers are. Nothing needs connecting.</p>
          <div className="flex flex-wrap gap-2.5">{CHANNELS.map((c) => { const on = channels.includes(c); return <button key={c} type="button" aria-pressed={on} onClick={() => setChannels(on ? channels.filter((x) => x !== c) : [...channels, c])} className={cn("btn min-h-12 px-5 text-base", on ? "bg-ink text-white" : "btn-line")}>{c}</button>; })}</div>
        </>
      ),
    },
  ];
  const s = steps[i];
  const last = i === steps.length - 1;
  const next = () => (last ? submit() : setI(i + 1));
  const scenes = pictures.filter((p) => !isPortrait(p.shows));
  const picture = scenes.length ? scenes[i % scenes.length] : null;

  return (
    <form className="grid flex-1 grid-cols-1 gap-12 pb-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] lg:gap-20" onSubmit={(e) => { e.preventDefault(); if (s.ready) next(); }}>
      <div className="flex flex-col">
        <div className="mb-8 flex gap-1.5" role="progressbar" aria-label="Questions" aria-valuemin={1} aria-valuemax={steps.length} aria-valuenow={i + 1}>{steps.map((_, n) => <span key={n} className={cn("h-1 flex-1 transition-colors", n <= i ? "bg-ink" : "bg-ink/15")} />)}</div>
        <div key={i} className="arrive flex-1">
          <h1 className="max-w-4xl font-display text-[clamp(1.875rem,4vw,3.5rem)] font-medium leading-[1.04] tracking-[-0.03em] text-balance">{s.ask}</h1>
          <p className="quiet mt-4 max-w-2xl text-lg leading-relaxed">{s.why}</p>
          <div className="mt-9 max-w-3xl">{s.body}</div>
        </div>
        <div className="mt-10 flex items-center justify-between gap-4 border-t border-ink/15 pt-5">
          <button type="button" className="btn btn-line" onClick={() => (i ? setI(i - 1) : onBack())}>Back</button>
          <div className="flex items-center gap-6">
            {s.skip && !s.ready && <button type="button" className="btn btn-text" onClick={next}>Skip this one</button>}
            <button className="btn btn-main min-h-12 px-7 text-base" disabled={!s.ready}>{last ? "Make my plan" : "Next"}</button>
          </div>
        </div>
      </div>
      {picture && <img key={picture.id} src={`/api/media/${picture.id}?w=960`} alt="" className="develop hidden max-h-[70svh] w-full self-center object-cover lg:block" />}
    </form>
  );
}

function Choices({ options, value, onPick, other }: { options: string[]; value: string; onPick: (v: string) => void; other?: boolean }) {
  const [own, setOwn] = useState(!!value && !options.includes(value));
  return (
    <div className="border-t border-ink/15">
      {options.map((o) => {
        const on = !own && value === o;
        return (
          <button key={o} type="button" aria-pressed={on} onClick={() => { setOwn(false); onPick(o); }} className={cn("flex w-full cursor-pointer items-center justify-between gap-4 border-b border-ink/15 py-4 text-left text-xl transition-[padding,color] duration-200 hover:pl-3", on && "bg-ink pl-4 pr-4 text-white hover:pl-4")}>
            {o}{on && <span aria-hidden>✓</span>}
          </button>
        );
      })}
      {other && (own
        ? <input autoFocus aria-label="Your answer" value={value} onChange={(e) => onPick(e.target.value.slice(0, 200))} placeholder="Say it your way" className="w-full line-input border-b-2 border-brand bg-transparent py-4 text-xl outline-none" />
        : <button type="button" onClick={() => { setOwn(true); onPick(""); }} className="quiet w-full cursor-pointer py-4 text-left text-xl hover:text-ink">Something else</button>)}
    </div>
  );
}

function Long({ value, set, placeholder }: { value: string; set: (v: string) => void; placeholder: string }) {
  return <textarea autoFocus rows={4} maxLength={800} value={value} onChange={(e) => set(e.target.value)} placeholder={placeholder} aria-label="Your answer" className="w-full resize-none line-input border-b-2 border-ink bg-transparent pb-3 text-2xl leading-snug outline-none placeholder:text-ink/35 focus:border-brand" />;
}

interface Built extends FramePost { overlay: string }

function Show({ answers, brief, brand, pictures, onBack }: { answers: Answers; brief: Brief; brand: FrameBrand; pictures: Picture[]; onBack: () => void }) {
  const [plan, setPlan] = useState<Plan | null>(null);
  const [slots, setSlots] = useState<{ platform: PlatformName; format: string; angle: string }[]>([]);
  const [posts, setPosts] = useState<Record<number, Built | "skipped">>({});
  const [tasks, setTasks] = useState<{ title: string; area: string }[]>([]);
  const [at, setAt] = useState<number | null>(null);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const started = useRef(-1);

  useEffect(() => {
    // Building saves a campaign, so React's double-run in development must not start it twice.
    if (started.current === attempt) return;
    started.current = attempt;
    const control = new AbortController();
    // Left running if the page closes: the server finishes and saves what it started.
    readEvents("/api/onboarding/build", answers, (e) => {
      if (e.t === "plan") { setPlan(e.plan as Plan); setSlots(e.posts as typeof slots); setTasks(e.tasks as typeof tasks); }
      if (e.t === "post") {
        const p = e.post as { id: string; platform: PlatformName; format: string; headline: string; bodyText: string; overlay: string; detail: PostDetail; v: number };
        setPosts((all) => ({ ...all, [e.i as number]: { id: p.id, platform: p.platform, format: p.format, headline: p.headline, body: p.bodyText, overlay: p.overlay, detail: p.detail, v: p.v } }));
        setAt((a) => a ?? (e.i as number));
      }
      if (e.t === "skipped") setPosts((all) => ({ ...all, [e.i as number]: "skipped" }));
      if (e.t === "done") setDone(true);
    }, control.signal).catch((e) => setError(e instanceof Error ? e.message : "Something went wrong"));
  }, [answers, attempt]);

  const current = at !== null ? posts[at] : undefined;
  const post = current && current !== "skipped" ? current : null;
  const ready = Object.values(posts).filter((p) => p !== "skipped").length;

  if (error && !ready)
    return (
      <Frame>
        <div className="flex flex-1 flex-col justify-center pb-20"><h1 className="head-1">We could not finish that.</h1><p role="alert" className="quiet mt-4 max-w-xl text-lg">{error}</p><div className="mt-8 flex gap-3"><button type="button" className="btn btn-main" onClick={() => { setError(""); setPlan(null); setPosts({}); setAttempt(attempt + 1); }}>Try again</button><button type="button" className="btn btn-line" onClick={onBack}>Back to my answers</button></div></div>
      </Frame>
    );

  if (!plan)
    return (
      <Frame>
        <div className="flex flex-1 flex-col justify-center pb-20">
          <h1 className="max-w-4xl font-display text-[clamp(2.25rem,5vw,4.75rem)] font-medium leading-[0.98] tracking-[-0.04em] text-balance">Finding the one thing {brief.name} should be known for.</h1>
          <div role="status" className="mt-10 h-0.5 max-w-md bg-ink/10"><span className="sr-only">Working</span><div className="scan-line h-full bg-brand" /></div>
          <div className="mt-12 flex gap-3 overflow-hidden">{pictures.slice(0, 7).map((p, i) => <img key={p.id} src={`/api/media/${p.id}?w=320`} alt="" className="develop h-28 w-auto object-cover sm:h-36" style={{ animationDelay: `${i * 250}ms` }} />)}</div>
        </div>
      </Frame>
    );

  const how = post ? HOW_TO[post.platform] : null;
  return (
    <main className="min-h-svh bg-paper text-ink">
      <section className="bg-brand px-5 pb-14 pt-8 text-white sm:px-10 lg:px-16">
        <Image src="/wordmark.png" alt="Untapd" width={110} height={37} className="h-8 w-auto" />
        <p className="mt-12 text-lg text-white/80">Your big idea</p>
        <h1 className="arrive mt-2 max-w-6xl font-display text-[clamp(2.5rem,6.5vw,6.5rem)] font-medium leading-[0.94] tracking-[-0.04em] text-balance">{plan.idea}</h1>
        <p className="mt-6 max-w-3xl text-xl leading-relaxed text-white/90">{plan.ideaWhy}</p>
      </section>

      <nav aria-label="Posts" className="sticky top-0 z-20 border-b border-ink/15 bg-paper">
        <div data-lenis-prevent-horizontal className="no-scrollbar flex gap-3 overflow-x-auto px-5 py-3 sm:px-10 lg:px-16">
          {slots.map((s, i) => {
            const p = posts[i];
            if (p === "skipped") return null;
            return (
              <button key={i} type="button" disabled={!p} aria-pressed={at === i} onClick={() => setAt(i)} className={cn("flex w-44 shrink-0 cursor-pointer items-center gap-3 border-b-2 pb-2 text-left disabled:cursor-default", at === i ? "border-brand" : "border-transparent")}>
                <span className="size-12 shrink-0 overflow-hidden">{p ? <span className="develop block"><Creative post={p} className="!aspect-square" /></span> : <span className="media-skeleton relative block size-full" />}</span>
                <span className="min-w-0 text-sm leading-tight"><b className="block font-medium">{PLATFORM_LABEL[s.platform]}</b><span className="quiet block truncate">{p ? FORMAT_LABEL[s.format] : "Writing"}</span></span>
              </button>
            );
          })}
        </div>
      </nav>

      <section className="grid min-h-[70svh] grid-cols-1 items-start gap-12 px-5 py-12 sm:px-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] lg:gap-20 lg:px-16">
        {post && how ? (
          <>
            <div key={post.id} className="develop flex justify-center"><PostFrame post={post} brand={brand} /></div>
            <aside key={`${post.id}-why`} className="arrive space-y-8 lg:sticky lg:top-28">
              {post.detail.why && <div><h2 className="head-2">Why this one</h2><p className="mt-2 text-[1.0625rem] leading-relaxed">{post.detail.why}</p></div>}
              {post.detail.sourceQuote && <div className="border-t border-ink/15 pt-5"><h3 className="font-sans font-medium">It starts from your own words</h3><p className="mt-2 font-serif text-xl italic leading-snug">&ldquo;{post.detail.sourceQuote}&rdquo;</p><p className="quiet mt-1 text-sm">{pageName(post.detail.sourcePage)}</p></div>}
              {post.detail.fromAnswer && <div className="border-t border-ink/15 pt-5"><h3 className="font-sans font-medium">Because you told us</h3><p className="mt-1.5 leading-relaxed">{post.detail.fromAnswer}</p></div>}
              <div className="border-t border-ink/15 pt-5"><h3 className="font-sans font-medium">How to post it</h3><p className="quiet mt-1 text-[0.9375rem]">{how.when}</p><ol className="mt-3 list-decimal space-y-1.5 pl-5 leading-relaxed">{how.steps.map((x) => <li key={x}>{x}</li>)}</ol></div>
              <div className="flex flex-wrap gap-2"><a className="btn btn-main" href={`/api/creative/${post.id}?v=${post.v}&download`}>Save picture</a><Copy text={[post.body, post.detail.hashtags?.join(" ")].filter(Boolean).join("\n\n")}>Copy text</Copy></div>
              {!!post.detail.checks?.length && <p className="border-l-4 border-[#d97706] pl-3 text-[0.9375rem]">Check before posting. Not found on your site: {post.detail.checks.map((c) => `“${c}”`).join(", ")}</p>}
            </aside>
          </>
        ) : (
          <div className="col-span-full flex min-h-[50svh] flex-col items-center justify-center"><p className="quiet text-lg">Writing your first post</p><div className="mt-4 h-0.5 w-64 bg-ink/10"><div className="scan-line h-full bg-brand" /></div></div>
        )}
      </section>

      {done && (
        <section className="arrive border-t border-ink/15 px-5 py-14 sm:px-10 lg:px-16">
          <h2 className="head-1 max-w-4xl">Posting is a third of it. Here is the rest of your month.</h2>
          <ul className="mt-8 grid gap-x-12 sm:grid-cols-2">{tasks.filter((t) => t.area !== "content").slice(0, 6).map((t) => <li key={t.title} className="border-t border-ink/15 py-4 text-lg">{t.title}</li>)}</ul>
        </section>
      )}
      <div className="sticky bottom-0 z-20 flex flex-wrap items-center justify-between gap-4 border-t border-ink/15 bg-paper px-5 py-4 sm:px-10 lg:px-16">
        <p role="status" className="quiet text-[0.9375rem]">{error || (done ? `${ready} posts, ${tasks.length} tasks and a four-week plan are saved.` : `Writing ${Math.min(slots.length, Object.keys(posts).length + 1)} of ${slots.length}`)}</p>
        {done || error ? <Link href="/app" className="btn btn-main min-h-12 px-7 text-base">Open my workspace</Link> : <span className="btn btn-main min-h-12 px-7 text-base opacity-45">Open my workspace</span>}
      </div>
    </main>
  );
}

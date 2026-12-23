/* eslint-disable jsx-a11y/alt-text -- react-pdf Image has no alt; the PDF carries text beside each picture */
import "server-only";
import path from "node:path";
import { Document, Font, Image, Link, Page, StyleSheet, Text, View, renderToBuffer } from "@react-pdf/renderer";
import { STATUS_ORDER, scoreWord, type AnyReport, type BrandReport, type BranchReport, type Section, type SeoReport, type SocialReport } from "./types";

// The house typeface, the same files the creatives use.
let registered = false;
function fonts() {
  if (registered) return;
  const dir = path.join(process.cwd(), "assets/fonts");
  Font.register({ family: "Brand", fonts: [{ src: path.join(dir, "bricolage-400.ttf"), fontWeight: 400 }, { src: path.join(dir, "bricolage-600.ttf"), fontWeight: 600 }] });
  Font.registerHyphenationCallback((word) => [word]);
  registered = true;
}

const INK = "#080a1c";
const QUIET = "#5f6170";
const LINE = "#e3e3e8";
const BRAND = "#042dd1";
const TONE = { pass: "#15803d", warn: "#b45309", fail: "#b91c1c", info: QUIET } as const;
const MARK = { pass: "Pass", warn: "Improve", fail: "Fix", info: "Note" } as const;
const bar = (n: number) => (n >= 85 ? "#15803d" : n >= 70 ? BRAND : n >= 50 ? "#d97706" : "#b91c1c");

const s = StyleSheet.create({
  page: { fontFamily: "Brand", fontSize: 10, color: INK, paddingTop: 44, paddingBottom: 56, paddingHorizontal: 44, lineHeight: 1.45 },
  foot: { position: "absolute", bottom: 24, left: 44, right: 44, flexDirection: "row", justifyContent: "space-between", fontSize: 8, color: QUIET },
  eyebrow: { fontSize: 9, color: QUIET, textTransform: "uppercase", letterSpacing: 1 },
  h1: { fontSize: 26, fontWeight: 600, letterSpacing: -0.6, lineHeight: 1.1, marginTop: 6 },
  h2: { fontSize: 15, fontWeight: 600, letterSpacing: -0.3, marginBottom: 8 },
  quiet: { color: QUIET },
  rule: { borderTopWidth: 1, borderTopColor: LINE, paddingTop: 12, marginTop: 18 },
  row: { flexDirection: "row" },
});

const KIND_LABEL: Record<AnyReport["kind"], string> = {
  seo: "SEO audit",
  brand: "Brand audit",
  social: "Social audit",
  branch: "Branch & local audit",
};

const Foot = ({ r }: { r: AnyReport }) => (
  <View style={s.foot} fixed>
    <Text>{KIND_LABEL[r.kind]} · {r.host} · {new Date(r.checkedAt).toISOString().slice(0, 10)}</Text>
    <Text render={({ pageNumber, totalPages }) => `Untapd · ${pageNumber} / ${totalPages}`} />
  </View>
);

const Bar = ({ value }: { value: number }) => (
  <View style={{ height: 4, backgroundColor: LINE, marginTop: 3 }}><View style={{ height: 4, width: `${value}%`, backgroundColor: bar(value) }} /></View>
);

const scored = (x: Section) => x.checks.some((c) => c.status !== "info");

function Cover({ r }: { r: AnyReport }) {
  const title = r.kind === "seo" ? r.host : r.kind === "brand" ? r.identity.name : r.brandName;
  const sub = r.kind === "brand"
    ? `${r.url}${r.instagram ? `  ·  @${r.instagram}` : ""}`
    : r.kind === "seo"
      ? r.url
      : r.host;
  return (
    <View>
      <Text style={s.eyebrow}>{KIND_LABEL[r.kind]}</Text>
      <Text style={s.h1}>{title}</Text>
      <Text style={[s.quiet, { marginTop: 4 }]}>{sub}  ·  {new Date(r.checkedAt).toDateString()}</Text>
      <View style={[s.row, { marginTop: 22, alignItems: "flex-end" }]}>
        <Text style={{ fontSize: 56, fontWeight: 600, letterSpacing: -2, lineHeight: 1.1 }}>{r.score}</Text>
        <Text style={[s.quiet, { fontSize: 13, marginLeft: 6, marginBottom: 6 }]}>/100  ·  {scoreWord(r.score)}</Text>
      </View>
      <Text style={{ fontSize: 12, marginTop: 14, lineHeight: 1.5 }}>{r.summary}</Text>
      <View style={[s.row, { flexWrap: "wrap", marginTop: 18 }]}>
        {r.sections.map((x) => (
          <View key={x.id} style={{ width: "50%", paddingRight: 16, marginBottom: 9 }}>
            <View style={[s.row, { justifyContent: "space-between" }]}><Text>{x.title}</Text><Text style={s.quiet}>{scored(x) ? x.score : "Not scored"}</Text></View>
            <Bar value={scored(x) ? x.score : 0} />
          </View>
        ))}
      </View>
    </View>
  );
}

function Fixes({ r }: { r: AnyReport }) {
  if (!r.topFixes.length) return null;
  return (
    <View style={s.rule}>
      <Text style={s.h2}>Fix these first</Text>
      {r.topFixes.map((f, i) => (
        <View key={i} style={[s.row, { marginBottom: 10 }]} wrap={false}>
          <Text style={[s.quiet, { width: 22, fontSize: 11 }]}>{String(i + 1).padStart(2, "0")}</Text>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 11, fontWeight: 600 }}>{f.title}<Text style={[s.quiet, { fontWeight: 400, fontSize: 9 }]}>   {f.section}{f.impact === "high" ? " · High impact" : ""}</Text></Text>
            <Text style={s.quiet}>{f.why}</Text>
            <Text>{f.how}</Text>
          </View>
        </View>
      ))}
    </View>
  );
}

function Checks({ r }: { r: AnyReport }) {
  return (
    <View break>
      <Text style={[s.h1, { fontSize: 20, marginBottom: 6 }]}>Every check</Text>
      {r.sections.map((x) => (
        <View key={x.id} style={s.rule}>
          <View style={[s.row, { justifyContent: "space-between" }]} wrap={false}>
            <Text style={s.h2}>{x.title}</Text>
            <Text style={s.quiet}>{scored(x) ? `${x.score}/100` : "Not scored"}</Text>
          </View>
          <Text style={[s.quiet, { marginTop: -4, marginBottom: 8 }]}>{x.about}</Text>
          {[...x.checks].sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status]).map((c) => (
            <View key={c.id} style={[s.row, { borderTopWidth: 1, borderTopColor: LINE, paddingVertical: 6 }]} wrap={false}>
              <Text style={{ width: 46, color: TONE[c.status], fontSize: 8.5, fontWeight: 600, paddingTop: 1 }}>{MARK[c.status].toUpperCase()}</Text>
              <View style={{ width: 150, paddingRight: 10 }}>
                <Text style={{ fontWeight: 600 }}>{c.title}</Text>
                {c.value ? <Text style={[s.quiet, { fontSize: 8.5 }]}>{c.value.slice(0, 120)}</Text> : null}
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.quiet}>{c.detail}</Text>
                {c.fix && c.status !== "pass" ? <Text>{c.fix}</Text> : null}
              </View>
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

const Stat = ({ label, value, note }: { label: string; value: string; note?: string }) => (
  <View style={{ flex: 1, borderTopWidth: 1, borderTopColor: LINE, paddingTop: 6, marginRight: 12 }}>
    <Text style={[s.quiet, { fontSize: 8.5 }]}>{label}</Text>
    <Text style={{ fontSize: 18, fontWeight: 600, letterSpacing: -0.4, lineHeight: 1.25, marginBottom: 2 }}>{value}</Text>
    {note ? <Text style={[s.quiet, { fontSize: 8 }]}>{note}</Text> : null}
  </View>
);

function SeoPages({ r }: { r: SeoReport }) {
  const sp = r.speed;
  const sec = (v?: number) => (v === undefined ? "—" : `${(v / 1000).toFixed(1)} s`);
  return (
    <View break>
      {sp && (
        <View>
          <Text style={s.h2}>Speed on a phone</Text>
          <View style={s.row}>
            <Stat label="Speed score" value={sp.performance === undefined ? "—" : String(sp.performance)} note="90+ is good" />
            <Stat label="Main content shows" value={sec(sp.lcp)} note="Under 2.5 s" />
            <Stat label="Layout shift" value={sp.cls === undefined ? "—" : sp.cls.toFixed(2)} note="Under 0.1" />
            <Stat label="Google SEO score" value={sp.seo === undefined ? "—" : String(sp.seo)} />
          </View>
        </View>
      )}
      {r.keywords.ideas.length > 0 && (
        <View style={sp ? s.rule : undefined}>
          <Text style={s.h2}>Keyword ideas</Text>
          {r.keywords.ideas.map((k) => (
            <View key={k.keyword} style={[s.row, { borderTopWidth: 1, borderTopColor: LINE, paddingVertical: 5 }]} wrap={false}>
              <Text style={{ width: 160, fontWeight: 600, paddingRight: 8 }}>{k.keyword}{k.covered ? "" : "  (gap)"}</Text>
              <Text style={[s.quiet, { width: 50 }]}>{k.intent}</Text>
              <Text style={{ width: 80, paddingRight: 8 }}>{k.where}</Text>
              <Text style={{ flex: 1 }}>{k.suggestion}</Text>
            </View>
          ))}
          <Text style={[s.quiet, { fontSize: 8, marginTop: 4 }]}>Ideas drawn from the site itself. Search volumes need a paid tool, so none are guessed.</Text>
        </View>
      )}
      <View style={s.rule}>
        <Text style={s.h2}>AI assistants</Text>
        <View style={[s.row, { flexWrap: "wrap" }]}>
          {r.robots.aiBots.map((b) => <Text key={b.bot} style={{ width: "33%", marginBottom: 3 }}>{b.owner} <Text style={{ color: b.allowed ? TONE.pass : TONE.fail }}>{b.allowed ? "allowed" : "blocked"}</Text></Text>)}
        </View>
      </View>
      <View style={s.rule}>
        <Text style={s.h2}>Pages read</Text>
        {r.pages.map((p) => (
          <View key={p.url} style={[s.row, { borderTopWidth: 1, borderTopColor: LINE, paddingVertical: 4 }]} wrap={false}>
            <Text style={{ width: 110, fontWeight: 600, paddingRight: 8 }}>{p.path}</Text>
            <Text style={{ flex: 1, paddingRight: 8 }}>{p.title || "No title"}</Text>
            <Text style={[s.quiet, { width: 60, textAlign: "right" }]}>{p.words} words</Text>
            <Text style={[s.quiet, { width: 44, textAlign: "right" }]}>{(p.ms / 1000).toFixed(1)} s</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

function BrandPages({ r }: { r: BrandReport }) {
  const { identity: id, reading, social: ig, strategy } = r;
  return (
    <>
      <View break>
        <Text style={s.h2}>Brand identity</Text>
        <View style={s.row}>
          <View style={{ width: 110, height: 110, borderWidth: 1, borderColor: LINE, padding: 10, marginRight: 18, justifyContent: "center", alignItems: "center" }}>
            {id.logo ? <Image src={id.logo} style={{ maxWidth: 90, maxHeight: 90, objectFit: "contain" }} /> : <Text style={s.quiet}>No logo found</Text>}
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[s.quiet, { fontSize: 8.5, marginBottom: 4 }]}>Colours</Text>
            <View style={[s.row, { flexWrap: "wrap" }]}>
              {id.colours.map((c) => <View key={c} style={{ marginRight: 8, marginBottom: 6 }}><View style={{ width: 52, height: 30, backgroundColor: c, borderWidth: 0.5, borderColor: LINE }} /><Text style={[s.quiet, { fontSize: 7.5 }]}>{c}</Text></View>)}
            </View>
            <Text style={[s.quiet, { fontSize: 8.5, marginTop: 6 }]}>Type</Text>
            <Text style={{ fontSize: 12 }}>{id.fonts.join(", ") || "System fonts"}</Text>
          </View>
        </View>
        {id.pictures.length > 0 && <View style={[s.row, { marginTop: 14 }]}>{id.pictures.slice(0, 6).map((p, i) => <Image key={i} src={p} style={{ width: 78, height: 78, marginRight: 6, objectFit: "cover" }} />)}</View>}
        {id.proof.length > 0 && (
          <View style={{ marginTop: 12 }}>
            <Text style={[s.quiet, { fontSize: 8.5, marginBottom: 4 }]}>Proof in numbers</Text>
            <View style={[s.row, { flexWrap: "wrap" }]}>{id.proof.slice(0, 6).map((p, i) => <View key={i} style={{ width: "33%", paddingRight: 10, marginBottom: 6 }}><Text style={{ fontWeight: 600, fontSize: 14, lineHeight: 1.2 }}>{p.figure}</Text><Text style={s.quiet}>{p.context}</Text></View>)}</View>
          </View>
        )}
      </View>

      <View style={s.rule} wrap={false}>
        <Text style={s.h2}>How the brand reads  <Text style={[s.quiet, { fontSize: 10, fontWeight: 400 }]}>Clarity {reading.clarity}/10</Text></Text>
        <Text><Text style={s.quiet}>Promise  </Text>{reading.promise || "Unclear"}</Text>
        <Text><Text style={s.quiet}>For  </Text>{reading.audience || "Unclear"}</Text>
        <Text><Text style={s.quiet}>Tone  </Text>{reading.tone || "—"}</Text>
        <View style={[s.row, { marginTop: 8 }]}>
          <View style={{ flex: 1, paddingRight: 12 }}><Text style={{ fontWeight: 600 }}>Working</Text>{reading.strengths.map((x) => <Text key={x}>+ {x}</Text>)}</View>
          <View style={{ flex: 1 }}><Text style={{ fontWeight: 600 }}>Missing</Text>{reading.gaps.map((x) => <Text key={x}>– {x}</Text>)}</View>
        </View>
      </View>

      {ig && (
        <View style={s.rule}>
          <Text style={s.h2}>Instagram @{ig.username}</Text>
          <View style={s.row}>
            <Stat label="Followers" value={ig.followers.toLocaleString("en-IN")} />
            <Stat label="Posts a week" value={String(ig.perWeek)} note="3+ is healthy" />
            <Stat label="Engagement" value={`${ig.engagement}%`} note={`${ig.avgLikes} likes, ${ig.avgComments} comments`} />
            <Stat label="Best time" value={ig.bestDay ?? "—"} note={ig.bestHour ? `around ${ig.bestHour}` : undefined} />
          </View>
          <Text style={{ marginTop: 8 }}><Text style={s.quiet}>Mix  </Text>{ig.mix.map((m) => `${m.type} ${m.share}%`).join("  ·  ")}</Text>
          {reading.visual ? <Text><Text style={s.quiet}>Look  </Text>{reading.visual}</Text> : null}
          {ig.top.some((p) => p.thumb) && (
            <View style={[s.row, { marginTop: 10 }]} wrap={false}>
              {ig.top.filter((p) => p.thumb).slice(0, 6).map((p) => (
                <Link key={p.id} src={p.link} style={{ marginRight: 6, textDecoration: "none", color: INK }}>
                  <Image src={p.thumb!} style={{ width: 78, height: 78, objectFit: "cover" }} />
                  <Text style={[s.quiet, { fontSize: 7.5 }]}>{p.likes} likes · {p.comments}</Text>
                </Link>
              ))}
            </View>
          )}
        </View>
      )}

      {strategy && (
        <View break>
          <Text style={s.eyebrow}>Strategy</Text>
          <Text style={{ fontSize: 16, fontWeight: 600, lineHeight: 1.3, marginTop: 4, letterSpacing: -0.3 }}>{strategy.positioning}</Text>
          <View style={[s.row, s.rule]}>
            {strategy.pillars.map((p) => (
              <View key={p.name} style={{ flex: 1, paddingRight: 12 }}>
                <Text style={{ fontWeight: 600, fontSize: 11 }}>{p.name}</Text>
                <Text style={[s.quiet, { marginBottom: 4 }]}>{p.why}</Text>
                {p.ideas.map((x) => <Text key={x}>→ {x}</Text>)}
              </View>
            ))}
          </View>
          {strategy.thirtyDays.length > 0 && (
            <View style={s.rule}>
              <Text style={s.h2}>The next 30 days</Text>
              {strategy.thirtyDays.map((w) => (
                <View key={w.week} style={[s.row, { marginBottom: 6 }]} wrap={false}>
                  <Text style={[s.quiet, { width: 60 }]}>{w.week}</Text>
                  <View style={{ flex: 1 }}><Text style={{ fontWeight: 600 }}>{w.focus}</Text>{w.actions.map((a) => <Text key={a} style={s.quiet}>{a}</Text>)}</View>
                </View>
              ))}
            </View>
          )}
          {strategy.quickWins.length > 0 && (
            <View style={s.rule}>
              <Text style={s.h2}>Quick wins this week</Text>
              {strategy.quickWins.map((q) => <Text key={q}>+ {q}</Text>)}
            </View>
          )}
        </View>
      )}
    </>
  );
}

function SocialPages({ r }: { r: SocialReport }) {
  return (
    <View break>
      <Text style={s.h2}>Social channels</Text>
      {r.channelScorecard && r.channelScorecard.length > 0 && (
        <View style={{ marginBottom: 10 }}>
          {r.channelScorecard.map((c) => (
            <View key={c.channel} style={[s.row, { borderTopWidth: 1, borderTopColor: LINE, paddingVertical: 4 }]} wrap={false}>
              <Text style={{ width: 78, fontWeight: 600 }}>{c.channel}</Text>
              <Text style={{ width: 38 }}>{c.scoreOutOf10}/10</Text>
              <View style={{ flex: 1 }}>
                <Text>{c.whatWorks}</Text>
                <Text style={s.quiet}>Leak: {c.biggestLeak}</Text>
              </View>
            </View>
          ))}
        </View>
      )}
      {r.paidAdsSummary && (
        <View style={s.rule} wrap={false}>
          <Text style={s.h2}>Meta Paid Ads (30d)</Text>
          <Text>{r.paidAdsSummary.verdict}</Text>
        </View>
      )}
      {r.postAutopsy && (
        <View style={s.rule} wrap={false}>
          <Text style={s.h2}>Post Autopsy ({r.postAutopsy.totalAnalyzed} posts)</Text>
          <Text><Text style={s.quiet}>Mix  </Text>{r.postAutopsy.mixSummary}</Text>
          <Text style={{ marginTop: 3 }}><Text style={{ fontWeight: 600 }}>Best posts: </Text>{r.postAutopsy.bestPostLesson}</Text>
          <Text style={{ marginTop: 2 }}><Text style={{ fontWeight: 600 }}>Weak posts: </Text>{r.postAutopsy.worstPostLesson}</Text>
          {r.postAutopsy.visualGridVerdict ? <Text style={[s.quiet, { marginTop: 2 }]}>Grid: {r.postAutopsy.visualGridVerdict}</Text> : null}
        </View>
      )}
      {r.platforms.map((p) => (
        <View key={`${p.platform}-${p.handle}`} style={[s.row, { borderTopWidth: 1, borderTopColor: LINE, paddingVertical: 5 }]} wrap={false}>
          <Text style={{ width: 90, fontWeight: 600 }}>{p.platform}</Text>
          <Text style={{ width: 120 }}>{p.handle}</Text>
          <Text style={[s.quiet, { flex: 1 }]}>
            {[p.followers ? `${p.followers.toLocaleString("en-IN")} followers` : "", p.postsPerWeek !== undefined ? `${p.postsPerWeek}/wk` : "", p.engagementRate !== undefined ? `${p.engagementRate}% eng` : "", p.bio?.slice(0, 90) ?? ""].filter(Boolean).join(" · ") || "Linked"}
          </Text>
        </View>
      ))}
      <View style={s.rule} wrap={false}>
        <Text style={s.h2}>Content DNA &amp; Funnel</Text>
        <Text><Text style={s.quiet}>Hooks  </Text>{r.contentDna.hookVerdict}</Text>
        <Text><Text style={s.quiet}>Formats  </Text>{r.contentDna.formatVerdict}</Text>
        <Text><Text style={s.quiet}>Funnel  </Text>{r.contentDna.funnelVerdict}</Text>
        {r.contentDna.missingPillars.length > 0 && <Text style={{ marginTop: 6 }}><Text style={{ fontWeight: 600 }}>Missing pillars: </Text>{r.contentDna.missingPillars.join(", ")}</Text>}
      </View>
      {r.bioRewrites.length > 0 && (
        <View style={s.rule}>
          <Text style={s.h2}>Bio rewrites</Text>
          {r.bioRewrites.map((b, i) => (
            <View key={i} style={{ marginBottom: 8 }} wrap={false}>
              <Text style={{ fontWeight: 600 }}>{b.platform}</Text>
              <Text>{b.rewritten}</Text>
            </View>
          ))}
        </View>
      )}
      {r.sprint14Days.length > 0 && (
        <View style={s.rule}>
          <Text style={s.h2}>14-day social sprint</Text>
          {r.sprint14Days.map((x, i) => (
            <View key={i} style={[s.row, { borderTopWidth: 1, borderTopColor: LINE, paddingVertical: 4 }]} wrap={false}>
              <Text style={[s.quiet, { width: 52 }]}>{x.day}</Text>
              <Text style={{ width: 80, fontWeight: 600 }}>{x.platform}</Text>
              <Text style={{ flex: 1 }}>{x.hook}</Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

function BranchPages({ r }: { r: BranchReport }) {
  return (
    <View break>
      <Text style={s.h2}>Branch scorecard</Text>
      {r.branches.map((b, i) => (
        <View key={i} style={[s.row, { borderTopWidth: 1, borderTopColor: LINE, paddingVertical: 6 }]} wrap={false}>
          <Text style={{ width: 130, fontWeight: 600 }}>{b.name} ({b.city})</Text>
          <Text style={{ width: 46 }}>{b.score}/100</Text>
          <Text style={[s.quiet, { width: 70 }]}>{b.rating ? `${b.rating}★ (${b.reviewCount ?? 0})` : "No rating"}</Text>
          <View style={{ flex: 1 }}>
            <Text>{b.topIssue}</Text>
            <Text style={s.quiet}>{b.quickFix}</Text>
          </View>
        </View>
      ))}
      {r.localPlaybook.length > 0 && (
        <View style={s.rule}>
          <Text style={s.h2}>Local rollout playbook</Text>
          {r.localPlaybook.map((p, i) => (
            <View key={i} style={{ marginBottom: 6 }} wrap={false}>
              <Text style={{ fontWeight: 600 }}>{p.title}</Text>
              <Text style={s.quiet}>{p.action}</Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

function ReportPdf({ r }: { r: AnyReport }) {
  return (
    <Document title={`${KIND_LABEL[r.kind]}: ${r.host}`} author="Untapd" creator="Untapd">
      <Page size="A4" style={s.page}>
        <Cover r={r} />
        <Fixes r={r} />
        {r.kind === "seo" ? <SeoPages r={r} /> : r.kind === "brand" ? <BrandPages r={r} /> : r.kind === "social" ? <SocialPages r={r} /> : <BranchPages r={r} />}
        <Checks r={r} />
        <View style={[s.rule, { marginTop: 28 }]} wrap={false}>
          <Text style={s.h2}>Let&apos;s rework your brand</Text>
          <Text>Want the Untapd team to fix this for you? Reply from your report in Untapd, or write to us at thinkuntapd.com.</Text>
        </View>
        <Foot r={r} />
      </Page>
    </Document>
  );
}

export async function reportPdf(r: AnyReport) {
  fonts();
  return renderToBuffer(<ReportPdf r={r} />);
}

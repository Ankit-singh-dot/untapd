import "server-only";
import path from "node:path";
import { Document, Font, Page, StyleSheet, Text, View, renderToBuffer } from "@react-pdf/renderer";
import type { BrandStrategy, GtmPlan } from "@/lib/types";

let registered = false;
function fonts() {
  if (registered) return;
  const dir = path.join(process.cwd(), "assets/fonts");
  Font.register({
    family: "Brand",
    fonts: [
      { src: path.join(dir, "bricolage-400.ttf"), fontWeight: 400 },
      { src: path.join(dir, "bricolage-600.ttf"), fontWeight: 600 },
    ],
  });
  Font.registerHyphenationCallback((word) => [word]);
  registered = true;
}

const INK = "#080a1c";
const QUIET = "#5f6170";
const LINE = "#e3e3e8";
const BRAND = "#042dd1";

const s = StyleSheet.create({
  page: { fontFamily: "Brand", fontSize: 10, color: INK, paddingTop: 44, paddingBottom: 56, paddingHorizontal: 44, lineHeight: 1.45 },
  foot: { position: "absolute", bottom: 24, left: 44, right: 44, flexDirection: "row", justifyContent: "space-between", fontSize: 8, color: QUIET },
  eyebrow: { fontSize: 9, color: BRAND, textTransform: "uppercase", letterSpacing: 1 },
  h1: { fontSize: 24, fontWeight: 600, letterSpacing: -0.6, lineHeight: 1.12, marginTop: 6 },
  h2: { fontSize: 14, fontWeight: 600, letterSpacing: -0.25, marginBottom: 6 },
  quiet: { color: QUIET },
  rule: { borderTopWidth: 1, borderTopColor: LINE, paddingTop: 12, marginTop: 16 },
  row: { flexDirection: "row" },
  card: { borderWidth: 1, borderColor: LINE, padding: 10, marginBottom: 8 },
});

export async function brandStrategyPdf(brandName: string, strategy: BrandStrategy, gtm?: GtmPlan | null) {
  fonts();
  return renderToBuffer(
    <Document title={`${brandName} — Brand Strategy & GTM`} author="Untapd" creator="Untapd">
      <Page size="A4" style={s.page}>
        <Text style={s.eyebrow}>Brand Strategy</Text>
        <Text style={s.h1}>{brandName}</Text>
        <Text style={{ fontSize: 13, marginTop: 10, lineHeight: 1.4 }}>{strategy.positioning.statement}</Text>
        <Text style={[s.quiet, { marginTop: 6 }]}>Tagline: {strategy.messaging.tagline}</Text>

        <View style={s.rule}>
          <Text style={s.h2}>Strategic Diagnosis</Text>
          <Text><Text style={{ fontWeight: 600 }}>Reality: </Text>{strategy.diagnosis.currentReality}</Text>
          <Text style={{ marginTop: 4 }}><Text style={{ fontWeight: 600 }}>Constraint: </Text>{strategy.diagnosis.coreConstraint}</Text>
          <Text style={{ marginTop: 4 }}><Text style={{ fontWeight: 600 }}>Strategic bet: </Text>{strategy.diagnosis.strategicBet}</Text>
        </View>

        <View style={s.rule}>
          <Text style={s.h2}>Category &amp; Shift</Text>
          <Text><Text style={s.quiet}>Category: </Text>{strategy.positioning.category} · <Text style={s.quiet}>Mechanism: </Text>{strategy.positioning.uniqueMechanism}</Text>
          <View style={[s.row, { marginTop: 8 }]}>
            <View style={{ flex: 1, paddingRight: 12 }}><Text style={{ fontWeight: 600 }}>Old Way</Text><Text style={s.quiet}>{strategy.positioning.oldWay}</Text></View>
            <View style={{ flex: 1 }}><Text style={{ fontWeight: 600, color: BRAND }}>Our Way</Text><Text>{strategy.positioning.newWay}</Text></View>
          </View>
        </View>

        <View style={s.rule}>
          <Text style={s.h2}>Ideal Customers (ICPs)</Text>
          {strategy.icps.map((icp, i) => (
            <View key={i} style={s.card} wrap={false}>
              <Text style={{ fontWeight: 600 }}>{icp.name} — {icp.roleOrProfile}</Text>
              <Text style={s.quiet}>Pain: {icp.pain} | Trigger: {icp.trigger}</Text>
              <Text>Outcome: {icp.desiredOutcome} ({icp.whereTheyHangOut})</Text>
            </View>
          ))}
        </View>

        <View break>
          <Text style={s.h2}>Messaging Pillars</Text>
          {strategy.messaging.pillars.map((p, i) => (
            <View key={i} style={s.card} wrap={false}>
              <Text style={{ fontWeight: 600 }}>{p.name}</Text>
              <Text style={{ marginTop: 2 }}>{p.narrative}</Text>
              {p.proofQuote ? <Text style={[s.quiet, { marginTop: 3 }]}>Proof: &ldquo;{p.proofQuote}&rdquo;</Text> : null}
              <Text style={[s.quiet, { marginTop: 3 }]}>Angles: {p.sampleAngles.join(" · ")}</Text>
            </View>
          ))}
        </View>

        <View style={s.rule}>
          <Text style={s.h2}>Competitive Wedges</Text>
          {strategy.competitiveWedge.map((w, i) => (
            <View key={i} style={{ marginBottom: 7 }} wrap={false}>
              <Text style={{ fontWeight: 600 }}>vs {w.againstWhom}: <Text style={{ fontWeight: 400 }}>{w.ourWedge}</Text></Text>
              <Text style={s.quiet}>Gap: {w.marketGap} | Lead proof: {w.proofToLeadWith}</Text>
            </View>
          ))}
        </View>

        <View style={s.rule}>
          <Text style={s.h2}>Objection Playbook</Text>
          {strategy.messaging.objections.map((o, i) => (
            <View key={i} style={{ marginBottom: 7 }} wrap={false}>
              <Text style={{ fontWeight: 600 }}>&ldquo;{o.objection}&rdquo;</Text>
              <Text>{o.counterMessage}</Text>
              {o.proof ? <Text style={s.quiet}>Proof: {o.proof}</Text> : null}
            </View>
          ))}
        </View>

        {gtm && (
          <View break>
            <Text style={s.eyebrow}>90-Day Go-To-Market Blueprint</Text>
            <Text style={s.h1}>{gtm.objective}</Text>
            <Text style={[s.quiet, { marginTop: 4 }]}>Target KPI: {gtm.targetMetric}</Text>
            {gtm.recommendedSpine ? <Text style={{ marginTop: 6 }}>{gtm.recommendedSpine}</Text> : null}

            {gtm.workingBackwards && (
              <View style={s.rule} wrap={false}>
                <Text style={s.h2}>Working Backwards Math</Text>
                <Text style={{ fontWeight: 600, color: BRAND, marginBottom: 4 }}>{gtm.workingBackwards.formula}</Text>
                {gtm.workingBackwards.steps.map((st, i) => (
                  <View key={i} style={[s.row, { borderTopWidth: 1, borderTopColor: LINE, paddingVertical: 3 }]}>
                    <Text style={{ width: 120, fontWeight: 600 }}>{st.stage}</Text>
                    <Text style={{ width: 85 }}>{st.volume}</Text>
                    <Text style={[s.quiet, { width: 90 }]}>{st.rate}</Text>
                    <Text style={[s.quiet, { flex: 1 }]}>{st.note}</Text>
                  </View>
                ))}
              </View>
            )}

            {gtm.conversionLevers && gtm.conversionLevers.length > 0 && (
              <View style={s.rule}>
                <Text style={s.h2}>Conversion Levers (Fix Before Scaling Ads)</Text>
                {gtm.conversionLevers.map((l, i) => (
                  <View key={i} style={{ marginBottom: 6 }} wrap={false}>
                    <Text style={{ fontWeight: 600 }}>{l.step} ({l.kpi})</Text>
                    <Text style={s.quiet}>Leak: {l.currentLeak}</Text>
                    <Text>Fix: {l.fix}</Text>
                  </View>
                ))}
              </View>
            )}

            <View style={s.rule}>
              <Text style={s.h2}>Channel Mix</Text>
              {gtm.channels.map((c, i) => (
                <View key={i} style={[s.row, { borderTopWidth: 1, borderTopColor: LINE, paddingVertical: 4 }]} wrap={false}>
                  <Text style={{ width: 95, fontWeight: 600 }}>{c.channel}</Text>
                  <Text style={[s.quiet, { width: 85 }]}>{c.role}</Text>
                  <Text style={{ width: 42 }}>{c.budgetSharePct}%</Text>
                  <Text style={{ flex: 1 }}>{c.rhythm} — {c.primaryKpi}</Text>
                </View>
              ))}
            </View>

            {gtm.heroCampaigns && gtm.heroCampaigns.length > 0 && (
              <View style={s.rule}>
                <Text style={s.h2}>Hero Campaigns</Text>
                {gtm.heroCampaigns.map((h) => (
                  <View key={h.id} style={s.card} wrap={false}>
                    <Text style={{ fontWeight: 600 }}>{h.name} ({h.timing})</Text>
                    <Text style={{ color: BRAND, marginTop: 2 }}>&ldquo;{h.hookLine}&rdquo;</Text>
                    <Text style={s.quiet}>{h.concept}</Text>
                  </View>
                ))}
              </View>
            )}

            <View style={s.rule}>
              <Text style={s.h2}>Phased Roadmap</Text>
              {gtm.phases.map((p) => (
                <View key={p.phase} style={s.card} wrap={false}>
                  <Text style={{ fontWeight: 600 }}>Phase {p.phase}: {p.name} ({p.window})</Text>
                  <Text style={s.quiet}>{p.goal}</Text>
                  {p.initiatives.map((init) => (
                    <Text key={init.id} style={{ marginTop: 2 }}>→ {init.title}</Text>
                  ))}
                </View>
              ))}
            </View>

            {gtm.risksAndContingencies && gtm.risksAndContingencies.ifBehind.length > 0 && (
              <View style={s.rule}>
                <Text style={s.h2}>If We Fall Behind</Text>
                {gtm.risksAndContingencies.ifBehind.map((b, i) => (
                  <View key={i} style={{ marginBottom: 5 }} wrap={false}>
                    <Text style={{ fontWeight: 600 }}>{b.trigger}</Text>
                    <Text style={s.quiet}>{b.firstAction}</Text>
                  </View>
                ))}
              </View>
            )}
          </View>
        )}

        <View style={s.foot} fixed>
          <Text>Untapd Brand Strategy · {brandName}</Text>
          <Text render={({ pageNumber, totalPages }) => `${pageNumber} / ${totalPages}`} />
        </View>
      </Page>
    </Document>,
  );
}

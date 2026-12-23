import { z } from "zod";
import { getWorkspaceId } from "@/lib/auth";
import { prisma, withDbRetry } from "@/lib/prisma";
import { streamEvents } from "@/lib/stream";
import { toJson } from "@/lib/json";
import { inferBrandProfile } from "@/lib/brand-brain";
import type { ScanSummary } from "@/lib/types";
import { describePictures, writeBrief } from "@/lib/strategist";
import {
  auditSite, brandColours, brandFonts, collectPictures, contactSheet, fetchCss, fetchLogo, logoColours,
  normaliseUrl, pickPages, rankCandidates, readPage, type ParsedPage,
} from "@/lib/site";

export const maxDuration = 120;

const input = z.union([
  z.object({ url: z.string().trim().min(3).max(300) }),
  z.object({ name: z.string().trim().min(1).max(120), about: z.string().trim().min(30).max(6000) }),
]);

export async function POST(request: Request) {
  const workspaceId = await getWorkspaceId();
  if (!workspaceId) return Response.json({ error: "Sign in first" }, { status: 401 });
  const parsed = input.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Add a web address, or a few sentences about the business" }, { status: 400 });
  const data = parsed.data;

  return streamEvents(async (send) => {
    if ("about" in data) {
      const brief = await writeBrief({ url: "owner's description", pages: [{ path: "your description", title: data.name, description: "", headings: [], text: data.about }] });
      brief.name = data.name;
      const scan: ScanSummary = { url: "", pages: [], text: data.about, socials: [], colours: [], fonts: [] };
      await save(workspaceId, null, scan, brief);
      send({ t: "brief", brief });
      send({ t: "done" });
      return;
    }

    let url: string;
    try {
      url = normaliseUrl(data.url);
    } catch {
      throw new Error("That does not look like a web address. Try something like yourcompany.com.");
    }
    let home: ParsedPage;
    try {
      home = await readPage(url);
    } catch (error) {
      const why = error instanceof Error ? error.message : "";
      throw new Error(`We could not open ${new URL(url).hostname}. ${/error 4|error 5/.test(why) ? why + ", so it may be blocking automatic visits. " : ""}Check the address, or describe the business instead.`);
    }
    const show = (p: ParsedPage) => send({ t: "page", path: p.page.path, title: p.page.title, words: p.page.words, headline: p.page.h1[0] ?? p.page.headings[0] ?? "" });
    show(home);

    const others = (
      await Promise.all(
        pickPages(home.links, home.page.url).map(async (link) => {
          try {
            const p = await readPage(link);
            if (p.page.path === home.page.path) return null;
            show(p);
            return p;
          } catch {
            return null;
          }
        }),
      )
    ).filter((p): p is ParsedPage => !!p);
    const all = [home, ...others];

    const identity = (async () => {
      const [css, logo] = await Promise.all([fetchCss(home.stylesheets), fetchLogo(home.logos)]);
      const fromLogo = logo ? await logoColours(logo) : [];
      const everything = home.inlineCss + "\n" + css;
      const colours = brandColours(everything, home.themeColor, fromLogo);
      const fonts = brandFonts(everything, home.stylesheets);
      // The logo is stored first so the browser can load it as soon as it hears about it.
      await prisma.brandKit.upsert({
        where: { workspaceId },
        create: { workspaceId, businessName: home.page.title.slice(0, 80) || new URL(url).hostname, businessType: "Services", elevatorPitch: "", primaryColor: colours[0], palette: colours, fonts, logoData: logo ? new Uint8Array(logo) : null },
        update: { primaryColor: colours[0], palette: colours, fonts, ...(logo ? { logoData: new Uint8Array(logo) } : {}) },
      });
      if (logo) send({ t: "logo" });
      send({ t: "colours", colours });
      send({ t: "fonts", fonts });
      return { colours, fonts };
    })();

    const pictures = (async () => {
      await identity; // Creates the brand kit the pictures belong to.
      const kit = await prisma.brandKit.findUniqueOrThrow({ where: { workspaceId }, select: { id: true } });
      const saved: { id: string; data: Buffer; shows: string }[] = [];
      for await (const p of collectPictures(rankCandidates(all.flatMap((a) => a.images)))) {
        const existing = await prisma.mediaAsset.findFirst({ where: { brandKitId: kit.id, url: p.url }, select: { id: true } });
        const asset = existing ?? (await prisma.mediaAsset.create({
          data: { brandKitId: kit.id, name: p.alt || "From the site", url: p.url, fileType: "image/jpeg", tag: "site", data: new Uint8Array(p.data), width: p.width, height: p.height, foundOn: p.page, description: p.alt || null },
          select: { id: true },
        }));
        saved.push({ id: asset.id, data: p.data, shows: p.alt });
        send({ t: "picture", id: asset.id, width: p.width, height: p.height, page: p.page });
      }
      if (saved.length) {
        try {
          const seen = await describePictures(await contactSheet(saved), saved.length);
          for (const s of seen) {
            const pic = saved[s.n - 1];
            if (!pic) continue;
            await prisma.mediaAsset.update({ where: { id: pic.id }, data: { description: s.shows, archived: !s.usable } });
            send({ t: "described", id: pic.id, shows: s.shows, usable: s.usable });
          }
        } catch {
          // The pictures still work without descriptions, they are just matched less well.
        }
      }
    })();

    const audit = auditSite(home, others).then(async (a) => {
      await prisma.siteAudit.create({ data: { workspaceId, score: a.score, findings: toJson(a.findings), pages: toJson(all.map(({ page }) => ({ ...page, text: undefined }))) } });
      send({ t: "audit", score: a.score, findings: a.findings.filter((f) => f.level !== "good").slice(0, 4) });
    });

    const words = all.map((a) => a.page.text).join(" ").trim();
    const [{ colours, fonts }, brief] = await Promise.all([
      identity,
      words.length < 80 && !home.page.description
        ? Promise.reject(new Error("We opened the site but found almost no words in it. It may only load with scripts. Describe the business instead."))
        : writeBrief({ url, pages: all.map((a) => a.page) }).then((b) => {
            send({ t: "brief", brief: b });
            return b;
          }),
      pictures,
      audit,
    ]);
    const scan: ScanSummary = {
      url,
      pages: all.map(({ page }) => ({ path: page.path, title: page.title, words: page.words })),
      text: all.map(({ page }) => `${page.title} ${page.description} ${page.headings.join(" ")} ${page.text}`).join(" ").slice(0, 40_000),
      socials: [...new Set(all.flatMap((a) => a.socials))].slice(0, 8),
      colours, fonts,
    };
    await save(workspaceId, url, scan, brief);
    send({ t: "done" });
  });
}

async function save(workspaceId: string, url: string | null, scan: ScanSummary, brief: Awaited<ReturnType<typeof writeBrief>>) {
  const existing = await withDbRetry(() => prisma.workspace.findUnique({ where: { id: workspaceId }, select: { brandProfile: true } }));
  const profile = existing?.brandProfile
    ? existing.brandProfile
    : toJson(await inferBrandProfile({ brief, socials: scan.socials, siteText: scan.text }));
  await withDbRetry(() =>
    prisma.$transaction([
      prisma.workspace.update({ where: { id: workspaceId }, data: { name: brief.name, websiteUrl: url, scan: toJson(scan), brief: toJson(brief), brandProfile: profile } }),
      prisma.brandKit.upsert({
        where: { workspaceId },
        create: { workspaceId, businessName: brief.name, businessType: "Services", elevatorPitch: brief.oneLine, targetAudience: brief.audience, brandVoice: brief.voice.words.join(", ") },
        update: { businessName: brief.name, elevatorPitch: brief.oneLine, targetAudience: brief.audience, brandVoice: brief.voice.words.join(", ") },
      }),
      prisma.contentPreference.upsert({ where: { workspaceId }, create: { workspaceId, avoidWords: [], primaryLocations: [] }, update: {} }),
    ]),
  );
}

import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { ImageResponse } from "next/og";
import sharp from "sharp";
import { hexToHsl } from "@/lib/site";
import { prisma } from "@/lib/prisma";
import { LAYOUTS } from "@/lib/types";

type Layout = (typeof LAYOUTS)[number];
type Font = { name: string; data: ArrayBuffer; weight: 400 | 600; style: "normal" };

const SIZES = { LINKEDIN: [1200, 1200], INSTAGRAM: [1080, 1350], TWITTER: [1600, 900], FACEBOOK: [1200, 1200], EMAIL: [1200, 675], BLOG: [1200, 675], YOUTUBE: [1280, 720] } as const;

const toArrayBuffer = (b: Buffer) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;

async function houseFonts(): Promise<Font[]> {
  const dir = path.join(process.cwd(), "assets/fonts");
  const [regular, bold] = await Promise.all([readFile(path.join(dir, "bricolage-400.ttf")), readFile(path.join(dir, "bricolage-600.ttf"))]);
  return [
    { name: "Brand", data: toArrayBuffer(regular), weight: 400, style: "normal" },
    { name: "Brand", data: toArrayBuffer(bold), weight: 600, style: "normal" },
  ];
}

const fontCache = new Map<string, Promise<Font[]>>();

/** The brand's own typeface when Google Fonts carries it, otherwise ours. */
function brandFont(family?: string): Promise<Font[]> {
  const key = family && /^[\w ]{2,40}$/.test(family) ? family : "";
  let hit = fontCache.get(key);
  if (!hit) {
    hit = (async () => {
      if (!key) return houseFonts();
      try {
        const load = async (weight: 400 | 600): Promise<Font> => {
          const css = await fetch(`https://fonts.googleapis.com/css2?family=${encodeURIComponent(key)}:wght@${weight}`, { signal: AbortSignal.timeout(4000) });
          const src = css.ok ? /url\((https:\/\/fonts\.gstatic\.com\/[^)]+\.ttf)\)/.exec(await css.text())?.[1] : undefined;
          if (!src) throw new Error("not on Google Fonts");
          const file = await fetch(src, { signal: AbortSignal.timeout(6000) });
          if (!file.ok) throw new Error("font download failed");
          return { name: "Brand", data: await file.arrayBuffer(), weight, style: "normal" };
        };
        const regular = await load(400);
        return [regular, await load(600).catch(() => ({ ...regular, weight: 600 as const }))];
      } catch {
        return houseFonts();
      }
    })();
    if (fontCache.size > 50) fontCache.clear();
    fontCache.set(key, hit);
  }
  return hit;
}

const channel = (v: number) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => channel(parseInt(hex.slice(i, i + 2), 16) / 255));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const inkOn = (hex: string) => (luminance(hex) > 0.35 ? "#111111" : "#ffffff");

export function brandPair(palette: string[]) {
  const valid = palette.filter((c) => /^#[0-9a-f]{6}$/i.test(c));
  const main = valid.find((c) => hexToHsl(c).s > 0.25 && hexToHsl(c).l < 0.85) ?? valid[0] ?? "#1a1a1a";
  const other = valid.find((c) => c !== main && Math.abs(luminance(c) - luminance(main)) > 0.2) ?? (luminance(main) > 0.4 ? "#141414" : "#f4f1ea");
  return { main, other };
}

export interface CreativeInput {
  platform: keyof typeof SIZES;
  layout: Layout;
  overlay: string;
  name: string;
  palette: string[];
  font?: string;
  photo?: Buffer | null;
  logo?: Buffer | null;
  slide?: { text: string; n: number; of: number };
}

export async function renderCreative(c: CreativeInput) {
  const [width, height] = SIZES[c.platform];
  const { main, other } = brandPair(c.palette);
  const wide = width / height > 1.3;
  const unit = Math.min(width, height);
  const pad = Math.round(unit * 0.065);
  const text = c.slide?.text ?? c.overlay;
  const layout: Layout = c.slide ? "type" : c.photo ? c.layout : "type";
  const onMain = inkOn(main);

  const crop = async (w: number, h: number) =>
    c.photo ? `data:image/jpeg;base64,${(await sharp(c.photo).resize(Math.round(w), Math.round(h), { fit: "cover", position: "attention" }).jpeg({ quality: 88 }).toBuffer()).toString("base64")}` : "";

  const size = (max: number) => {
    const n = text.length;
    return Math.round(unit * max * (n < 22 ? 1 : n < 36 ? 0.84 : n < 54 ? 0.7 : n < 80 ? 0.58 : 0.48));
  };
  const headline = (max: number, color: string, weight: 400 | 600 = 600) => (
    <div style={{ display: "flex", fontSize: size(max), lineHeight: 1.02, letterSpacing: "-0.025em", fontWeight: weight, color, textWrap: "balance" }}>{text}</div>
  );
  const signature = (color: string) => <div style={{ display: "flex", fontSize: Math.round(unit * 0.026), fontWeight: 600, color }}>{c.name}</div>;

  let body: React.ReactElement;
  if (layout === "photo") {
    body = (
      <div style={{ display: "flex", width, height, position: "relative" }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={await crop(width, height)} width={width} height={height} alt="" />
        <div style={{ position: "absolute", left: 0, bottom: 0, display: "flex", width: wide ? "62%" : "84%", background: main, padding: pad * 0.8, flexDirection: "column" }}>
          {headline(0.085, onMain)}
          <div style={{ display: "flex", marginTop: pad * 0.5 }}>{signature(onMain)}</div>
        </div>
      </div>
    );
  } else if (layout === "band") {
    const strip = Math.round(height * (wide ? 0.4 : 0.36));
    body = (
      <div style={{ display: "flex", flexDirection: "column", width, height, background: other }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={await crop(width, height - strip)} width={width} height={height - strip} alt="" />
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", height: strip, padding: `${pad * 0.8}px ${pad}px` }}>
          {headline(wide ? 0.085 : 0.095, inkOn(other))}
          {signature(inkOn(other))}
        </div>
      </div>
    );
  } else if (layout === "split") {
    const w = wide ? Math.round(width * 0.5) : width;
    const h = wide ? height : Math.round(height * 0.5);
    body = (
      <div style={{ display: "flex", flexDirection: wide ? "row" : "column", width, height, background: main }}>
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", width: wide ? width - w : width, height: wide ? height : height - h, padding: pad }}>
          {signature(onMain)}
          {headline(wide ? 0.1 : 0.1, onMain)}
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={await crop(w, h)} width={w} height={h} alt="" />
      </div>
    );
  } else {
    const ground = c.slide ? (c.slide.n % 2 ? other : main) : main;
    const ink = inkOn(ground);
    body = (
      <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", width, height, background: ground, padding: pad * 1.2 }}>
        <div style={{ display: "flex", justifyContent: "space-between" }}>
          {signature(ink)}
          {c.slide ? <div style={{ display: "flex", fontSize: Math.round(unit * 0.026), color: ink }}>{`${c.slide.n} of ${c.slide.of}`}</div> : <div style={{ display: "flex" }} />}
        </div>
        {headline(0.14, ink)}
      </div>
    );
  }
  return new ImageResponse(body, { width, height, fonts: await brandFont(c.font) });
}

/** A post's picture, or one slide of it (n = 0 is the cover), exactly as the download button gives it. */
export async function renderPostCreative(
  post: { platform: CreativeInput["platform"]; layout: string | null; overlay: string | null; headline: string; assetId: string | null; detail: unknown },
  workspaceId: string,
  n = 0,
) {
  const [kit, asset] = await Promise.all([
    prisma.brandKit.findUnique({ where: { workspaceId }, select: { businessName: true, palette: true, primaryColor: true, fonts: true } }),
    post.assetId ? prisma.mediaAsset.findFirst({ where: { id: post.assetId, brandKit: { workspaceId } }, select: { data: true } }) : null,
  ]);
  const slides = (post.detail as { slides?: string[] } | null)?.slides ?? [];
  const slide = n > 0 && slides[n - 1] ? { text: slides[n - 1], n: n + 1, of: slides.length + 1 } : undefined;
  return renderCreative({
    platform: post.platform,
    layout: LAYOUTS.find((l) => l === post.layout) ?? "band",
    overlay: post.overlay || post.headline,
    name: kit?.businessName ?? "",
    palette: kit?.palette.length ? kit.palette : [kit?.primaryColor ?? "#1a1a1a"],
    font: kit?.fonts[0],
    photo: asset?.data ? Buffer.from(asset.data) : null,
    slide,
  });
}

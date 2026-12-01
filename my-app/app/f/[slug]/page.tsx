import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { brandPair, inkOn } from "@/lib/creative";
import { prisma } from "@/lib/prisma";
import { EnquiryForm } from "./form";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ via?: string | string[] }> };

const find = (slug: string) => prisma.leadForm.findUnique({ where: { slug }, include: { workspace: { select: { name: true, brandKit: { select: { businessName: true, palette: true } } } } } });

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const f = await find((await params).slug);
  return f ? { title: `${f.title} | ${f.workspace.name}`, description: f.intro, icons: [] } : {};
}

export default async function EnquiryPage({ params, searchParams }: Props) {
  const f = await find((await params).slug);
  if (!f) notFound();
  const via = (await searchParams).via;
  if (f.isLive) await prisma.leadForm.update({ where: { id: f.id }, data: { views: { increment: 1 } } }).catch(() => {});
  const { main } = brandPair(f.workspace.brandKit?.palette ?? []);
  const name = f.workspace.brandKit?.businessName ?? f.workspace.name;
  return (
    <main className="grid min-h-svh lg:grid-cols-2">
      <div className="flex flex-col justify-between gap-12 p-6 sm:p-12 lg:p-16" style={{ background: main, color: inkOn(main) }}>
        <p className="text-lg font-semibold">{name}</p>
        <div><h1 className="max-w-xl font-display text-[clamp(2.5rem,5vw,4.5rem)] font-medium leading-[0.98] tracking-[-0.035em] text-balance">{f.title}</h1><p className="mt-5 max-w-lg text-xl leading-relaxed">{f.intro}</p></div>
        {/* eslint-disable-next-line @next/next/no-img-element -- a picture already resized for this page */}
        {f.assetId ? <img src={`/f/${f.slug}/picture`} alt="" className="max-h-80 w-full object-cover" /> : <span />}
      </div>
      <div className="flex items-center bg-white p-6 text-ink sm:p-12 lg:p-16">
        {f.isLive ? <EnquiryForm slug={f.slug} via={typeof via === "string" ? via : null} question={f.question} button={f.button} colour={main} ink={inkOn(main)} /> : <p className="text-xl">This form is closed.</p>}
      </div>
    </main>
  );
}

import Link from "next/link";
import { Empty, PageHead, Section } from "@/components/app/kit";
import { getWorkspace } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { BrandForm, PictureWall, Upload } from "./forms";

export default async function BrandPage() {
  const w = await getWorkspace();
  const pictures = await prisma.mediaAsset.findMany({ where: { brandKit: { workspaceId: w.id }, data: { not: null } }, orderBy: [{ archived: "asc" }, { createdAt: "desc" }], select: { id: true, description: true, archived: true, foundOn: true, width: true, height: true } });
  const k = w.brandKit;
  return (
    <div className="space-y-14">
      <PageHead title="Brand" action={<Link href="/onboarding" className="btn btn-line">Read my site again</Link>}>Everything written or drawn for you starts here.</PageHead>
      <Section title="The facts"><BrandForm initial={{ name: k?.businessName ?? w.name, oneLine: k?.elevatorPitch ?? "", audience: k?.targetAudience ?? "", website: w.websiteUrl ?? "", palette: k?.palette.length ? k.palette : [k?.primaryColor ?? "#042dd1"], font: k?.fonts[0] ?? "" }} /></Section>
      <Section title="Pictures" aside={`${pictures.filter((p) => !p.archived).length} in use`}>
        <Upload />
        {pictures.length ? <PictureWall pictures={pictures.map((p) => ({ id: p.id, shows: p.description ?? "", off: p.archived, from: p.foundOn }))} /> : <Empty>No pictures yet. Real photos of your work, people and place do best.</Empty>}
      </Section>
    </div>
  );
}

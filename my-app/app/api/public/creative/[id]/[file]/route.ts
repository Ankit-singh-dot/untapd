import sharp from "sharp";
import { renderPostCreative } from "@/lib/creative";
import { prisma } from "@/lib/prisma";
import { checkPublicImage } from "@/lib/social/public-image";

/** One slide of a post as a JPEG, for Instagram to fetch while publishing. Only signed, unexpired links work. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string; file: string }> }) {
  const { id, file } = await params;
  const slide = Number(/^(\d{1,2})\.jpg$/.exec(file)?.[1] ?? NaN);
  const query = new URL(request.url).searchParams;
  if (!Number.isInteger(slide) || !checkPublicImage(id, slide, Number(query.get("ends")), query.get("sig") ?? "")) return new Response(null, { status: 404 });

  const post = await prisma.post.findUnique({ where: { id } });
  if (!post) return new Response(null, { status: 404 });
  const png = Buffer.from(await (await renderPostCreative(post, post.workspaceId, slide)).arrayBuffer());
  // Instagram takes JPEG only.
  const jpeg = await sharp(png).flatten({ background: "#ffffff" }).jpeg({ quality: 92, mozjpeg: true }).toBuffer();
  return new Response(new Uint8Array(jpeg), { headers: { "content-type": "image/jpeg", "cache-control": "private, max-age=3600", "x-robots-tag": "noindex" } });
}

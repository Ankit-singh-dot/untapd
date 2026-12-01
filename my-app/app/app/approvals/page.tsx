import Link from "next/link";
import { ActButton } from "@/components/app/act";
import { Empty, PageHead } from "@/components/app/kit";
import { PostFrame } from "@/components/app/post-frame";
import { setPostStatus } from "@/lib/actions";
import { getFrameBrand } from "@/lib/brand";
import { getWorkspace } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getTimeZone } from "@/lib/time";
import { PLATFORM_LABEL } from "@/lib/types";
import { toView } from "@/lib/view";

export default async function ReviewPage() {
  const w = await getWorkspace();
  const [rows, brand, tz] = await Promise.all([prisma.post.findMany({ where: { workspaceId: w.id, status: "PENDING_REVIEW" }, orderBy: { scheduledFor: "asc" }, take: 40 }), getFrameBrand(), getTimeZone()]);
  const posts = rows.map((p) => toView(p, tz));
  const clear = posts.filter((p) => !p.detail.checks?.length);
  if (!posts.length) return <><PageHead title="Nothing to review" /><Empty>New posts stop here first. <Link href="/app/calendar" className="text-ink underline underline-offset-4">Write one</Link>.</Empty></>;
  return (
    <div>
      <PageHead title={`${posts.length} to review`} action={clear.length > 1 && <ActButton className="btn btn-main" run={setPostStatus.bind(null, clear.map((p) => p.id), "APPROVED")} busy="Approving…" confirm={`Approve ${clear.length} posts?`}>Approve {clear.length === posts.length ? "all" : `the ${clear.length} with nothing to check`}</ActButton>}>Read each one the way your customer will.</PageHead>
      <div className="space-y-16">
        {posts.map((p) => (
          <article key={p.id} className="grid grid-cols-1 items-start gap-8 border-t border-ink/15 pt-8 lg:grid-cols-[minmax(0,1fr)_18rem] xl:gap-16">
            <div className="flex justify-center"><PostFrame post={p} brand={brand} /></div>
            <div className="space-y-5 lg:sticky lg:top-10">
              <div><p className="quiet num text-[0.9375rem]">{PLATFORM_LABEL[p.platform]}, {p.dayLabel}, {p.timeLabel}</p><h2 className="head-2 mt-1">{p.headline}</h2></div>
              {p.detail.why && <p className="quiet leading-relaxed">{p.detail.why}</p>}
              {!!p.detail.checks?.length && <p className="border-l-4 border-[#d97706] pl-3 text-[0.9375rem]">Not found on your site: {p.detail.checks.map((c) => `“${c}”`).join(", ")}</p>}
              <div className="flex flex-wrap gap-2"><ActButton className="btn btn-main" run={setPostStatus.bind(null, [p.id], "APPROVED")} busy="Saving…">Approve</ActButton><Link className="btn btn-line" href={`/app/posts/${p.id}`}>Change it</Link></div>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}

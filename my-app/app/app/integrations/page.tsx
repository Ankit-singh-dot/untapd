import { ActButton } from "@/components/app/act";
import { PageHead } from "@/components/app/kit";
import { disconnect } from "@/lib/actions";
import { getWorkspace } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { isConfigured, SOCIAL_PLATFORMS } from "@/lib/social";
import { PLATFORM_LABEL, type PlatformName } from "@/lib/types";

const ERRORS: Record<string, string> = { declined: "The connection was cancelled.", expired: "That sign-in took too long or came from another browser. Try again.", failed: "The platform refused the connection. Check that the app keys on the server are exactly right, then try again.", secret: "The server cannot store sign-ins safely yet. Set MAIL_SECRET where the site is hosted, redeploy, and try again.", setup: "This platform has no app keys yet.", unknown: "We do not support that platform." };

export default async function AccountsPage({ searchParams }: { searchParams: Promise<{ error?: string; connected?: string; platform?: string }> }) {
  const w = await getWorkspace();
  const { error, connected } = await searchParams;
  const list = await prisma.integration.findMany({ where: { workspaceId: w.id, isConnected: true }, select: { platform: true, accountName: true } });
  return (
    <div className="max-w-4xl">
      <PageHead title="Accounts">Nothing here is needed. Every post comes with its pictures, text and steps, and links and forms count results on their own. Connect LinkedIn to post approved posts in one click. The other accounts only save access for later.</PageHead>
      {error && <p role="alert" className="mb-6 border-l-4 border-[#b91c1c] bg-white px-4 py-3">{ERRORS[error] ?? "That did not work. Try again."}</p>}
      {connected && <p role="status" className="mb-6 border-l-4 border-[#15803d] bg-white px-4 py-3">Connected.</p>}
      <ul>
        {SOCIAL_PLATFORMS.map((p) => {
          const key = p.toUpperCase() as PlatformName;
          const on = list.find((i) => i.platform === key);
          return (
            <li key={p} className="flex flex-wrap items-center justify-between gap-4 border-t border-ink/15 py-5">
              <div><p className="text-lg font-medium">{PLATFORM_LABEL[key]}</p><p className="quiet text-[0.9375rem]">{on ? `Connected as ${on.accountName ?? "your account"}` : isConfigured(p) ? "Not connected" : `Not available until ${key}_CLIENT_ID and ${key}_CLIENT_SECRET are set`}</p></div>
              {on ? <ActButton run={disconnect.bind(null, key)} confirm={`Disconnect ${PLATFORM_LABEL[key]}?`}>Disconnect</ActButton> : isConfigured(p) ? <a className="btn btn-line" href={`/api/auth/connect/${p}`}>Connect</a> : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

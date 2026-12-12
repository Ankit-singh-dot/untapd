import { ActButton } from "@/components/app/act";
import { PageHead } from "@/components/app/kit";
import { chooseAdAccount, chooseFacebookPage, disconnect } from "@/lib/actions";
import { getWorkspace } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { isConfigured, SOCIAL_PLATFORMS, type FacebookDetails } from "@/lib/social";
import { FACEBOOK_SCOPES } from "@/lib/social/facebook";
import { PLATFORM_LABEL, type PlatformName } from "@/lib/types";

const ERRORS: Record<string, string> = { declined: "The connection was cancelled.", expired: "That sign-in took too long or came from another browser. Try again.", failed: "The platform refused the connection. Check that the app keys on the server are exactly right, then try again.", secret: "The server cannot store sign-ins safely yet. Set MAIL_SECRET where the site is hosted, redeploy, and try again.", setup: "This platform has no app keys yet.", unknown: "We do not support that platform.", nopages: "Facebook connected no Page. Connect again and, when Facebook asks, tick the Pages (and ad accounts) to use.", noinstagram: "Instagram connected no account. Use an Instagram Business or Creator account, and tick it when Meta asks which accounts to share." };

const day = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "long" });

/** Which Page posts go to, which ad account ads use, and anything Meta was not allowed to do. */
function FacebookChoices({ accountId, details, expires }: { accountId: string | null; details: FacebookDetails; expires: Date | null }) {
  const missing = FACEBOOK_SCOPES.filter((s) => s !== "public_profile" && !details.allowed.includes(s));
  const live = details.adAccounts.filter((a) => a.account_status === 1);
  return (
    <div className="w-full space-y-4 text-[0.9375rem]">
      {details.pages.length > 1 && (
        <div><p className="font-medium">Pages</p><ul>{details.pages.map((p) => <li key={p.id} className="flex items-center justify-between gap-4 py-1"><span>{p.name}</span>{p.id === accountId ? <span className="quiet">Posting here</span> : <ActButton run={chooseFacebookPage.bind(null, p.id)}>Post here</ActButton>}</li>)}</ul></div>
      )}
      <div>
        <p className="font-medium">Ad account</p>
        {details.adAccounts.length ? (
          <ul>{details.adAccounts.map((a) => <li key={a.id} className="flex items-center justify-between gap-4 py-1"><span>{a.name} <span className="quiet">· {a.currency}{a.account_status === 1 ? "" : " · not active"}</span></span>{a.id === details.adAccountId ? <span className="quiet">Used for ads</span> : a.account_status === 1 ? <ActButton run={chooseAdAccount.bind(null, a.id)}>Use for ads</ActButton> : null}</li>)}</ul>
        ) : <p className="quiet">No ad account was shared. To run ads, connect again and tick an ad account.</p>}
        {details.adAccounts.length > 0 && !live.length && <p className="quiet">None of these ad accounts is active. Fix billing in Meta Ads Manager first.</p>}
      </div>
      {missing.length > 0 && <p className="border-l-4 border-[#b45309] bg-white px-3 py-2">Facebook did not allow: {missing.join(", ")}. Connect again and keep every box ticked.</p>}
      {expires && <p className="quiet">Ads need you to connect again by {day(expires)}. Posting to the Page keeps working.</p>}
    </div>
  );
}

export default async function AccountsPage({ searchParams }: { searchParams: Promise<{ error?: string; connected?: string; platform?: string }> }) {
  const w = await getWorkspace();
  const { error, connected } = await searchParams;
  const list = await prisma.integration.findMany({ where: { workspaceId: w.id, isConnected: true }, select: { platform: true, accountName: true, accountId: true, details: true, tokenExpiresAt: true } });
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
              <div><p className="text-lg font-medium">{PLATFORM_LABEL[key]}</p><p className="quiet text-[0.9375rem]">{on ? `Connected as ${on.accountName ?? "your account"}` : isConfigured(p) ? "Not connected" : p === "instagram" ? "Not available until INSTAGRAM_CONFIG_ID, FACEBOOK_CLIENT_ID and FACEBOOK_CLIENT_SECRET are set" : `Not available until ${key}_CLIENT_ID and ${key}_CLIENT_SECRET are set`}</p></div>
              {on ? <div className="flex gap-3">{(p === "facebook" || p === "instagram") && <a className="btn btn-line" href={`/api/auth/connect/${p}`}>Reconnect</a>}<ActButton run={disconnect.bind(null, key)} confirm={`Disconnect ${PLATFORM_LABEL[key]}?`}>Disconnect</ActButton></div> : isConfigured(p) ? <a className="btn btn-line" href={`/api/auth/connect/${p}`}>Connect</a> : null}
              {on && p === "facebook" && on.details ? <FacebookChoices accountId={on.accountId} details={on.details as FacebookDetails} expires={on.tokenExpiresAt} /> : null}
              {on && p === "instagram" && on.tokenExpiresAt ? <p className="quiet w-full text-[0.9375rem]">Signed in until {day(on.tokenExpiresAt)}. Reconnect before then.</p> : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

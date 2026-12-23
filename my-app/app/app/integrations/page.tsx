"use client";

import { useState, useEffect, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  HelpCircle,
  FolderOpen,
  Check,
  ChevronDown,
  ExternalLink,
  Key,
  Copy,
  CheckCircle2,
} from "lucide-react";

interface ConnectedAccount {
  platform: string;
  accountName: string;
}

function IntegrationsContent() {
  const searchParams = useSearchParams();
  const connectedParam = searchParams.get("connected");
  const errorParam = searchParams.get("error");
  const platformParam = searchParams.get("platform");
  const accountParam = searchParams.get("account");

  const [connectedMap, setConnectedMap] = useState<Record<string, string>>(() =>
    connectedParam ? { [connectedParam.toUpperCase()]: accountParam || "Connected Account" } : {},
  );
  const [activeSetupModal, setActiveSetupModal] = useState<string | null>(() =>
    errorParam === "missing_credentials" && platformParam ? platformParam.toLowerCase() : null,
  );
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    // Load active integrations from database
    fetch("/api/integrations")
      .then((r) => r.json())
      .then((res) => {
        if (res.data && Array.isArray(res.data)) {
          const map: Record<string, string> = {};
          res.data.forEach((item: ConnectedAccount) => {
            map[item.platform] = item.accountName || "Connected Account";
          });
          setConnectedMap((prev) => ({ ...prev, ...map }));
        }
      })
      .catch(() => {});
  }, []);

  const handleConnect = (platformKey: string) => {
    // Initiate OAuth flow
    window.location.assign(`/api/auth/connect/${platformKey}`);
  };

  const handleDisconnect = async (platformKey: string) => {
    try {
      await fetch("/api/integrations", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ platform: platformKey }),
      });
      setConnectedMap((prev) => {
        const next = { ...prev };
        delete next[platformKey.toUpperCase()];
        return next;
      });
    } catch {
      // fallback
    }
  };

  const copyToClipboard = (text: string, keyName: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(keyName);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const connectedCount = Object.keys(connectedMap).length;

  const credentialsGuide: Record<
    string,
    { title: string; keys: string[]; redirectUri: string; portal: string; portalUrl: string }
  > = {
    facebook: {
      title: "Facebook & Meta Graph API",
      keys: ["FACEBOOK_CLIENT_ID", "FACEBOOK_CLIENT_SECRET"],
      redirectUri: "http://localhost:3000/api/auth/callback/facebook",
      portal: "Meta for Developers",
      portalUrl: "https://developers.facebook.com/apps/",
    },
    instagram: {
      title: "Instagram Business API",
      keys: ["INSTAGRAM_CLIENT_ID", "INSTAGRAM_CLIENT_SECRET"],
      redirectUri: "http://localhost:3000/api/auth/callback/instagram",
      portal: "Meta for Developers (Instagram Graph)",
      portalUrl: "https://developers.facebook.com/apps/",
    },
    linkedin: {
      title: "LinkedIn Developer Portal",
      keys: ["LINKEDIN_CLIENT_ID", "LINKEDIN_CLIENT_SECRET"],
      redirectUri: "http://localhost:3000/api/auth/callback/linkedin",
      portal: "LinkedIn Developer Network",
      portalUrl: "https://www.linkedin.com/developers/apps",
    },
    twitter: {
      title: "X (Twitter) Developer Portal",
      keys: ["TWITTER_CLIENT_ID", "TWITTER_CLIENT_SECRET"],
      redirectUri: "http://localhost:3000/api/auth/callback/twitter",
      portal: "X Developer Portal",
      portalUrl: "https://developer.x.com/en/portal/dashboard",
    },
    youtube: {
      title: "YouTube Data API v3 (Google Cloud)",
      keys: ["YOUTUBE_CLIENT_ID", "YOUTUBE_CLIENT_SECRET"],
      redirectUri: "http://localhost:3000/api/auth/callback/youtube",
      portal: "Google Cloud Console",
      portalUrl: "https://console.cloud.google.com/apis/credentials",
    },
  };

  return (
    <div className="flex flex-col min-h-screen bg-[#fafafa]">
      {/* Subheader */}
      <div className="bg-white border-b border-gray-200 px-8 py-4">
        <h1 className="text-xl font-bold text-gray-900 tracking-tight">Integrations</h1>
      </div>

      <div className="p-8 max-w-4xl mx-auto w-full space-y-8">
        {/* Success Banner */}
        {connectedParam && (
          <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-between text-emerald-800 text-xs font-semibold shadow-xs">
            <span className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              Successfully connected {connectedParam.toUpperCase()}{" "}
              {accountParam ? `(${accountParam})` : ""} to your Untapd workspace!
            </span>
            <Link href="/app/integrations" className="text-emerald-700 hover:text-black">
              ✕
            </Link>
          </div>
        )}

        {/* Hero Section */}
        <div>
          <div className="flex items-center justify-between">
            <h2 className="text-2xl font-bold text-gray-900 tracking-tight">
              Connect your accounts to automate your marketing
            </h2>
            <div className="w-10 h-10 rounded-full bg-emerald-50 border border-emerald-200 flex items-center justify-center text-xs font-bold text-emerald-700">
              {connectedCount}/5
            </div>
          </div>
          <p className="text-xs text-gray-500 mt-1 max-w-2xl leading-relaxed">
            Untapd posts your content, learns from performance, and generates content based on those insights.
          </p>

          <div className="flex items-center gap-4 mt-3 text-xs font-semibold text-gray-600">
            <a
              href="mailto:support@untapd.co"
              className="flex items-center gap-1.5 hover:text-black transition-colors"
            >
              <HelpCircle className="w-3.5 h-3.5" />
              Get Help Live
            </a>
            <Link
              href="/app/campaigns"
              className="flex items-center gap-1.5 hover:text-black transition-colors"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              Open Campaigns
            </Link>
          </div>
        </div>

        {/* Website Traffic Section */}
        <div className="space-y-3">
          <h3 className="text-sm font-bold text-gray-900">Website traffic</h3>
          <div className="bg-white rounded-xl border border-gray-200/90 shadow-sm p-4 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-amber-50 border border-amber-200 flex items-center justify-center font-bold text-amber-600 text-xs">
                GA
              </div>
              <div>
                <span className="text-sm font-semibold text-gray-900 block">
                  Google Analytics
                </span>
                <span className="text-xs text-gray-400">
                  Track website visits and conversion lift from campaigns
                </span>
              </div>
            </div>

            <button
              onClick={() =>
                setConnectedMap((prev) => ({
                  ...prev,
                  GA: prev.GA ? "" : "Connected (GA4)",
                }))
              }
              className={`text-xs font-semibold px-4 py-1.5 rounded-lg transition-colors border ${
                connectedMap.GA
                  ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                  : "bg-white hover:bg-gray-50 text-gray-800 border-gray-200 shadow-sm"
              }`}
            >
              {connectedMap.GA ? "Connected ✓" : "Connect"}
            </button>
          </div>
        </div>

        {/* In Your Campaigns */}
        <div className="space-y-4">
          <div>
            <h3 className="text-sm font-bold text-gray-900">In your Campaigns</h3>
            <p className="text-xs text-gray-500 mt-0.5">
              We&apos;ll create and publish content for your accounts based on campaign defaults.{" "}
              <Link href="/app/campaigns" className="text-blue-600 hover:underline">
                Manage campaign settings
              </Link>
            </p>
          </div>

          <div className="bg-white rounded-2xl border border-gray-200/90 shadow-sm divide-y divide-gray-100 overflow-hidden">
            <div className="px-5 py-3 bg-gray-50/60 text-xs font-semibold text-gray-500 uppercase tracking-wider flex items-center justify-between">
              <span>Social Media & Video Channels</span>
              <span className="text-[11px] text-gray-400 font-normal">
                OAuth 2.0 Webhook Direct Publishing
              </span>
            </div>

            {/* 1. Instagram */}
            <div className="p-4 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <span className="w-5 h-5 rounded-full bg-gray-100 text-[11px] font-semibold text-gray-600 flex items-center justify-center">
                  1
                </span>
                <div className="w-8 h-8 rounded-lg bg-gradient-to-tr from-amber-500 via-rose-500 to-purple-600 flex items-center justify-center text-white text-xs font-bold">
                  IG
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-gray-900 block">
                      Instagram
                    </span>
                    {connectedMap.INSTAGRAM && (
                      <span className="text-xs text-emerald-600 font-mono">
                        ({connectedMap.INSTAGRAM})
                      </span>
                    )}
                  </div>
                  <span className="text-xs text-gray-400">
                    Publish reels, carousels, and grid imagery
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => setActiveSetupModal("instagram")}
                  className="text-xs text-gray-400 hover:text-gray-700 px-2 py-1"
                  title="Configure API Keys"
                >
                  <Key className="w-3.5 h-3.5" />
                </button>
                {connectedMap.INSTAGRAM ? (
                  <button
                    onClick={() => handleDisconnect("instagram")}
                    className="text-xs font-semibold px-4 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200 transition-colors"
                  >
                    Connected ✓
                  </button>
                ) : (
                  <button
                    onClick={() => handleConnect("instagram")}
                    className="text-xs font-semibold px-4 py-1.5 rounded-lg bg-black hover:bg-neutral-800 text-white shadow-sm transition-colors"
                  >
                    Connect
                  </button>
                )}
              </div>
            </div>

            {/* 2. Facebook */}
            <div className="p-4 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <span className="w-5 h-5 rounded-full bg-gray-100 text-[11px] font-semibold text-gray-600 flex items-center justify-center">
                  2
                </span>
                <div className="w-8 h-8 rounded-lg bg-blue-600 flex items-center justify-center text-white text-xs font-bold">
                  FB
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-gray-900 block">
                      Facebook
                    </span>
                    {connectedMap.FACEBOOK && (
                      <span className="text-xs text-emerald-600 font-mono">
                        ({connectedMap.FACEBOOK})
                      </span>
                    )}
                  </div>
                  <span className="text-xs text-gray-400">
                    Target page followers and automated Page post publishing
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => setActiveSetupModal("facebook")}
                  className="text-xs text-gray-400 hover:text-gray-700 px-2 py-1"
                  title="Configure API Keys"
                >
                  <Key className="w-3.5 h-3.5" />
                </button>
                {connectedMap.FACEBOOK ? (
                  <button
                    onClick={() => handleDisconnect("facebook")}
                    className="text-xs font-semibold px-4 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200 transition-colors"
                  >
                    Connected ✓
                  </button>
                ) : (
                  <button
                    onClick={() => handleConnect("facebook")}
                    className="text-xs font-semibold px-4 py-1.5 rounded-lg bg-white hover:bg-gray-50 text-gray-800 border border-gray-200 shadow-sm transition-colors"
                  >
                    Connect
                  </button>
                )}
              </div>
            </div>

            {/* 3. LinkedIn */}
            <div className="p-4 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <span className="w-5 h-5 rounded-full bg-gray-100 text-[11px] font-semibold text-gray-600 flex items-center justify-center">
                  3
                </span>
                <div className="w-8 h-8 rounded-lg bg-[#0077b5] flex items-center justify-center text-white text-xs font-bold">
                  in
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-gray-900 block">
                      LinkedIn
                    </span>
                    {connectedMap.LINKEDIN && (
                      <span className="text-xs text-emerald-600 font-mono">
                        ({connectedMap.LINKEDIN})
                      </span>
                    )}
                  </div>
                  <span className="text-xs text-gray-400">
                    Publish thought-leadership carousels and founder articles
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => setActiveSetupModal("linkedin")}
                  className="text-xs text-gray-400 hover:text-gray-700 px-2 py-1"
                  title="Configure API Keys"
                >
                  <Key className="w-3.5 h-3.5" />
                </button>
                {connectedMap.LINKEDIN ? (
                  <button
                    onClick={() => handleDisconnect("linkedin")}
                    className="text-xs font-semibold px-4 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200 transition-colors"
                  >
                    Connected ✓
                  </button>
                ) : (
                  <button
                    onClick={() => handleConnect("linkedin")}
                    className="text-xs font-semibold px-4 py-1.5 rounded-lg bg-white hover:bg-gray-50 text-gray-800 border border-gray-200 shadow-sm transition-colors"
                  >
                    Connect
                  </button>
                )}
              </div>
            </div>

            {/* 4. X / Twitter */}
            <div className="p-4 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <span className="w-5 h-5 rounded-full bg-gray-100 text-[11px] font-semibold text-gray-600 flex items-center justify-center">
                  4
                </span>
                <div className="w-8 h-8 rounded-lg bg-black flex items-center justify-center text-white text-xs font-bold">
                  𝕏
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-gray-900 block">
                      X / Twitter
                    </span>
                    {connectedMap.TWITTER && (
                      <span className="text-xs text-emerald-600 font-mono">
                        ({connectedMap.TWITTER})
                      </span>
                    )}
                  </div>
                  <span className="text-xs text-gray-400">
                    Publish high-momentum founder threads and soundbites via API v2
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => setActiveSetupModal("twitter")}
                  className="text-xs text-gray-400 hover:text-gray-700 px-2 py-1"
                  title="Configure API Keys"
                >
                  <Key className="w-3.5 h-3.5" />
                </button>
                {connectedMap.TWITTER ? (
                  <button
                    onClick={() => handleDisconnect("twitter")}
                    className="text-xs font-semibold px-4 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200 transition-colors"
                  >
                    Connected ✓
                  </button>
                ) : (
                  <button
                    onClick={() => handleConnect("twitter")}
                    className="text-xs font-semibold px-4 py-1.5 rounded-lg bg-white hover:bg-gray-50 text-gray-800 border border-gray-200 shadow-sm transition-colors"
                  >
                    Connect
                  </button>
                )}
              </div>
            </div>

            {/* 5. YouTube */}
            <div className="p-4 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <span className="w-5 h-5 rounded-full bg-gray-100 text-[11px] font-semibold text-gray-600 flex items-center justify-center">
                  5
                </span>
                <div className="w-8 h-8 rounded-lg bg-red-600 flex items-center justify-center text-white text-xs font-bold">
                  YT
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-gray-900 block">
                      YouTube
                    </span>
                    {connectedMap.YOUTUBE && (
                      <span className="text-xs text-emerald-600 font-mono">
                        ({connectedMap.YOUTUBE})
                      </span>
                    )}
                  </div>
                  <span className="text-xs text-gray-400">
                    Upload shorts, video podcasts, and channel analytics via Google Data API v3
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => setActiveSetupModal("youtube")}
                  className="text-xs text-gray-400 hover:text-gray-700 px-2 py-1"
                  title="Configure API Keys"
                >
                  <Key className="w-3.5 h-3.5" />
                </button>
                {connectedMap.YOUTUBE ? (
                  <button
                    onClick={() => handleDisconnect("youtube")}
                    className="text-xs font-semibold px-4 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200 transition-colors"
                  >
                    Connected ✓
                  </button>
                ) : (
                  <button
                    onClick={() => handleConnect("youtube")}
                    className="text-xs font-semibold px-4 py-1.5 rounded-lg bg-white hover:bg-gray-50 text-gray-800 border border-gray-200 shadow-sm transition-colors"
                  >
                    Connect
                  </button>
                )}
              </div>
            </div>

            {/* Blog CMS */}
            <div className="p-4 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <span className="w-5 h-5 rounded-full bg-gray-100 text-[11px] font-semibold text-gray-600 flex items-center justify-center">
                  6
                </span>
                <div className="w-8 h-8 rounded-lg bg-amber-500 flex items-center justify-center text-white text-xs font-bold">
                  B
                </div>
                <div>
                  <span className="text-sm font-semibold text-gray-900 block">
                    Blog CMS
                  </span>
                  <span className="text-xs text-gray-400">Markdown & Ghost / Webflow direct publishing</span>
                </div>
              </div>

              <button className="flex items-center gap-1.5 text-xs font-semibold text-gray-700 bg-white border border-gray-200 hover:bg-gray-50 px-3 py-1.5 rounded-lg transition-colors shadow-sm">
                Configure CMS
                <ChevronDown className="w-3.5 h-3.5 text-gray-400" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* API Setup & Credentials Helper Modal */}
      {activeSetupModal && credentialsGuide[activeSetupModal] && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4 backdrop-blur-sm animate-in fade-in duration-150">
          <div className="bg-white rounded-2xl max-w-lg w-full overflow-hidden shadow-2xl border border-gray-200 p-6 space-y-5">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <div className="flex items-center gap-2">
                <Key className="w-4 h-4 text-indigo-600" />
                <h3 className="text-sm font-bold text-gray-900">
                  {credentialsGuide[activeSetupModal].title} Setup
                </h3>
              </div>
              <button
                onClick={() => setActiveSetupModal(null)}
                className="text-gray-400 hover:text-gray-600"
              >
                ✕
              </button>
            </div>

            <p className="text-xs text-gray-600 leading-relaxed">
              To connect real live accounts for {credentialsGuide[activeSetupModal].title}, add these keys to your{" "}
              <code className="bg-gray-100 px-1 py-0.5 rounded text-black font-mono">my-app/.env.local</code>:
            </p>

            <div className="space-y-2 bg-gray-50 p-3.5 rounded-xl border border-gray-200">
              {credentialsGuide[activeSetupModal].keys.map((k) => (
                <div key={k} className="flex items-center justify-between font-mono text-[11px]">
                  <span className="text-gray-800 font-bold">{k}=&quot;...&quot;</span>
                  <button
                    onClick={() => copyToClipboard(k, k)}
                    className="text-gray-400 hover:text-black flex items-center gap-1 text-[10px]"
                  >
                    {copiedKey === k ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                    {copiedKey === k ? "Copied" : "Copy"}
                  </button>
                </div>
              ))}
            </div>

            <div className="space-y-1.5">
              <span className="text-xs font-bold text-gray-700 block">
                Authorized Redirect URI to paste in developer portal:
              </span>
              <div className="flex items-center justify-between bg-gray-100 p-2.5 rounded-lg text-xs font-mono text-gray-800">
                <span className="truncate mr-2">
                  {credentialsGuide[activeSetupModal].redirectUri}
                </span>
                <button
                  onClick={() =>
                    copyToClipboard(
                      credentialsGuide[activeSetupModal].redirectUri,
                      "redirect_uri"
                    )
                  }
                  className="shrink-0 text-gray-500 hover:text-black"
                >
                  {copiedKey === "redirect_uri" ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            </div>

            <div className="pt-2 flex items-center justify-between border-t border-gray-100">
              <a
                href={credentialsGuide[activeSetupModal].portalUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 text-xs text-blue-600 hover:underline font-medium"
              >
                Open {credentialsGuide[activeSetupModal].portal}
                <ExternalLink className="w-3 h-3" />
              </a>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => {
                    // Simulated connection for testing
                    setConnectedMap((prev) => ({
                      ...prev,
                      [activeSetupModal.toUpperCase()]: `@demo_${activeSetupModal}`,
                    }));
                    setActiveSetupModal(null);
                  }}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium text-gray-600 bg-gray-100 hover:bg-gray-200 transition-colors"
                >
                  Simulate Connected
                </button>
                <button
                  onClick={() => setActiveSetupModal(null)}
                  className="px-4 py-1.5 rounded-lg text-xs font-semibold text-white bg-black hover:bg-neutral-800 transition-colors"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function IntegrationsPage() {
  return (
    <Suspense fallback={<div className="p-8 text-xs text-gray-400">Loading integrations...</div>}>
      <IntegrationsContent />
    </Suspense>
  );
}

import type { Metadata } from "next";
import { PrivacyPage } from "@/components/pages/privacy";
import { PageShell } from "@/components/shared/page-shell";

export const metadata: Metadata = {
  title: "Privacy Policy | Untapd",
  description: "What personal data Untapd collects through its website and app, why, who it is shared with, and the choices you have.",
};

export default function Page() {
  return (
    <PageShell>
      <PrivacyPage />
    </PageShell>
  );
}

import { PageHead } from "@/components/app/kit";
import { getWorkspace } from "@/lib/auth";
import type { Brief } from "@/lib/types";
import { RulesForm } from "./form";

export default async function RulesPage() {
  const w = await getWorkspace();
  const p = w.preferences;
  const voice = (w.brief as unknown as Brief | null)?.voice;
  return (
    <div>
      <PageHead title="Writing rules">{voice?.words.length ? `Your site sounds ${voice.words.join(", ").toLowerCase()}. ` : ""}Every draft follows these.</PageHead>
      <RulesForm initial={{ language: p?.language ?? "English (US)", avoid: p?.avoidWords.join(", ") ?? "", locations: p?.primaryLocations.join(", ") ?? "" }} />
    </div>
  );
}

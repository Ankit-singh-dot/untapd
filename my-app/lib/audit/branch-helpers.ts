import "server-only";
export { readPage } from "@/lib/site";

export function safeTextSnippet(text: string, max = 350) {
  return text.replace(/\s+/g, " ").trim().slice(0, max);
}

// Shapes of the JSON columns, shared by the server and the screens.

export interface Proof { claim: string; quote: string; page: string }
export interface SmartQuestion { ask: string; why: string; options: string[] }
export interface Brief {
  name: string;
  oneLine: string;
  sells: string[];
  audience: string;
  voice: { words: string[]; sample: string };
  proof: Proof[];
  gaps: { title: string; detail: string }[];
  questions: SmartQuestion[];
}

export interface Answers {
  goal: string;
  goalTarget?: number;
  lastWin: string;
  objection: string;
  hours: string;
  channels: string[];
  custom: { ask: string; answer: string }[];
  bookingUrl?: string; // Where an interested reader can pick a time
}

export interface Plan {
  idea: string;
  ideaWhy: string;
  position: string;
  pillars: { name: string; about: string }[];
  channels: { name: string; role: string; rhythm: string }[];
  weeks: { week: number; focus: string }[];
}

export interface PostDetail {
  slides?: string[];
  hashtags?: string[];
  subject?: string;
  preheader?: string;
  cta?: string;
  why?: string;
  sourceQuote?: string;
  sourcePage?: string;
  fromAnswer?: string;
  pillar?: string;
  checks?: string[];
  /** The post's id on Facebook or Instagram, kept when it is posted from here, to read its numbers later. */
  remoteId?: string;
}

export interface ScanSummary {
  url: string;
  pages: { path: string; title: string; words: number }[];
  text: string;
  socials: string[];
  colours: string[];
  fonts: string[];
}

export interface CompetitorRead {
  says: string;
  sells: string[];
  strengths: string[];
  gaps: string[];
  answer: string;
  quote?: string;
}

export const PLATFORMS = ["LINKEDIN", "INSTAGRAM", "TWITTER", "FACEBOOK", "EMAIL", "BLOG", "YOUTUBE"] as const;
export type PlatformName = (typeof PLATFORMS)[number];
export const PLATFORM_LABEL: Record<PlatformName, string> = {
  LINKEDIN: "LinkedIn", INSTAGRAM: "Instagram", TWITTER: "X", FACEBOOK: "Facebook", EMAIL: "Email", BLOG: "Blog", YOUTUBE: "YouTube",
};
export const FORMAT_LABEL: Record<string, string> = {
  STILL_IMAGE: "Picture", CAROUSEL: "Carousel", EMAIL: "Email", BLOG_POST: "Article", SHORT_VIDEO: "Short video",
};
export const LAYOUTS = ["photo", "band", "split", "type"] as const;

/** A picture of one person. It must not stand in for a customer or a story that is not theirs. */
export const isPortrait = (shows: string) =>
  /\b(portrait|headshot|selfie)\b/i.test(shows) || /^(a |an |the )?((close-up|smiling|young|older|elderly|bearded|middle-aged) (photo )?(of )?(a )?)*(man|woman|person|guy|lady|boy|girl)\b(?!.*\b(people|group|crowd|audience|team)\b)/i.test(shows);

export const pageName = (path?: string) =>
  !path || path === "/" ? "Home page" : path.startsWith("/") ? `${path.split("/").filter(Boolean).pop()!.replace(/[-_]/g, " ").replace(/^./, (c) => c.toUpperCase())} page` : path;

/** How to publish by hand, used while no account is connected. */
export const HOW_TO: Record<PlatformName, { steps: string[]; when: string; open?: string }> = {
  LINKEDIN: { open: "https://www.linkedin.com/feed/?shareActive=true", when: "Tuesday to Thursday, 8 to 10am", steps: ["Save the picture, then copy the text.", "Post from a person's profile. People get read more than company pages.", "Put your link in the first comment.", "Reply to every comment in the first hour."] },
  INSTAGRAM: { open: "https://www.instagram.com/", when: "Weekday evenings, 6 to 9pm", steps: ["Save every slide and send them to your phone.", "Paste the caption. The first line is all people see before 'more'.", "Tag your location and anyone in the picture.", "Share it to your story with the link sticker."] },
  TWITTER: { open: "https://x.com/compose/post", when: "Weekdays, 9am to noon", steps: ["Copy the text and attach the picture.", "Pin it to your profile for the week.", "Put the link in your first reply."] },
  FACEBOOK: { open: "https://www.facebook.com/", when: "Weekdays, 1 to 4pm", steps: ["Post from your page with the picture.", "Share it into two local or industry groups, if their rules allow it.", "Answer messages the same day."] },
  EMAIL: { when: "Tuesday or Thursday, 10am", steps: ["Copy the subject, preview line and body into your email tool.", "Send it to yourself and tap the link on a phone.", "Send only to people who asked to hear from you.", "Two days later, resend to people who did not open, with a new subject."] },
  BLOG: { when: "Monday or Tuesday morning", steps: ["Paste the article into your site and add the picture.", "Use the headline as the page title, under 60 characters.", "Link to it from your home page and one service page.", "Send the link to three customers who asked this question."] },
  YOUTUBE: { open: "https://studio.youtube.com/", when: "Thursday or Friday afternoon", steps: ["Film it on a phone, held upright, in good light.", "Say the headline in the first two seconds.", "Put your link in the description and the pinned comment."] },
};

export const STATUS_LABEL: Record<string, string> = { DRAFT: "Draft", PENDING_REVIEW: "To review", APPROVED: "Ready to post", SCHEDULED: "Ready to post", PUBLISHED: "Posted", FAILED: "Failed" };

/** How a post did, stored on Post.analytics. Each number is missing until it is known. */
export interface PostStats {
  views?: number;
  reach?: number;
  likes?: number;
  comments?: number;
  reposts?: number;
  /** Where the numbers came from: read from the platform, or typed in from it. */
  source: "linkedin" | "facebook" | "instagram" | "manual";
  updatedAt: string;
}

export const STAT_KEYS = ["views", "likes", "comments", "reposts"] as const;
export const STAT_LABEL: Record<(typeof STAT_KEYS)[number] | "reach", string> = { views: "Views", likes: "Likes", comments: "Comments", reposts: "Reposts", reach: "People reached" };

/** Likes, comments and reposts as a share of views, or null when views are not known. */
export function engagementRate(s: PostStats | null | undefined) {
  if (!s?.views) return null;
  return ((s.likes ?? 0) + (s.comments ?? 0) + (s.reposts ?? 0)) / s.views;
}

// Server settings by mail company. Nothing here is secret, so screens can use it too.

export interface Provider {
  id: string;
  label: string;
  smtp: [host: string, port: number];
  imap?: [host: string, port: number];
  spf?: string;
  selectors: string[];
  cap: number;
  help: string;
}

export const PROVIDERS: Provider[] = [
  { id: "godaddy", label: "GoDaddy email", smtp: ["smtpout.secureserver.net", 465], imap: ["imap.secureserver.net", 993], spf: "secureserver.net", selectors: ["secureserver1", "secureserver2", "titan1", "titan2", "default", "dkim"], cap: 150, help: "Use the mailbox password, not your GoDaddy account password. If sign-in fails, turn on SMTP authentication for this mailbox in GoDaddy's email dashboard. With two-step sign-in, make an app password." },
  { id: "hostinger", label: "Hostinger email", smtp: ["smtp.hostinger.com", 465], imap: ["imap.hostinger.com", 993], spf: "_spf.mail.hostinger.com", selectors: ["hostingermail-a", "hostingermail-b", "hostingermail-c", "hostingermail1"], cap: 80, help: "Use the mailbox password you set in hPanel under Emails. The free plan sends about 100 a day, so we stay under that." },
  { id: "titan", label: "Titan", smtp: ["smtp.titan.email", 465], imap: ["imap.titan.email", 993], spf: "spf.titan.email", selectors: ["titan1", "titan2"], cap: 150, help: "In Titan, switch on access for other email apps, then use the mailbox password." },
  { id: "google", label: "Google Workspace or Gmail", smtp: ["smtp.gmail.com", 465], imap: ["imap.gmail.com", 993], spf: "_spf.google.com", selectors: ["google"], cap: 200, help: "Turn on 2-step verification, then make an app password at myaccount.google.com/apppasswords and use it here." },
  { id: "microsoft", label: "Microsoft 365 (also sold by GoDaddy)", smtp: ["smtp.office365.com", 587], spf: "spf.protection.outlook.com", selectors: ["selector1", "selector2"], cap: 200, help: "Microsoft is switching off password sign-in for sending at the end of December 2026. An admin can turn Authenticated SMTP back on for this mailbox for now. Replies cannot be read here, so check them in Outlook." },
  { id: "zoho", label: "Zoho Mail", smtp: ["smtppro.zoho.com", 465], imap: ["imappro.zoho.com", 993], spf: "zoho", selectors: ["zoho", "zmail", "default"], cap: 150, help: "Make an app-specific password in Zoho under Security. For accounts held in India, choose Other and use smtppro.zoho.in." },
  { id: "namecheap", label: "Namecheap Private Email", smtp: ["mail.privateemail.com", 465], imap: ["mail.privateemail.com", 993], spf: "spf.privateemail.com", selectors: ["default", "privateemail"], cap: 150, help: "Use the mailbox password." },
  { id: "domain", label: "Verified domain", smtp: ["", 465], selectors: ["resend"], cap: 300, help: "" },
  { id: "other", label: "Other, I have the settings", smtp: ["", 465], selectors: ["default", "mail", "dkim", "s1", "s2", "k1"], cap: 100, help: "Your email company lists these under IMAP or SMTP settings." },
];

export const provider = (id: string) => PROVIDERS.find((p) => p.id === id) ?? PROVIDERS[PROVIDERS.length - 1];

const MX: [RegExp, string][] = [
  [/hostinger/, "hostinger"], [/titan\.email/, "titan"], [/secureserver\.net/, "godaddy"], [/outlook\.com|office365/, "microsoft"],
  [/google(mail)?\.com/, "google"], [/zoho/, "zoho"], [/privateemail|registrar-servers/, "namecheap"],
];
export const providerFromMx = (hosts: string[]) => MX.find(([pattern]) => hosts.some((h) => pattern.test(h.toLowerCase())))?.[1] ?? "other";

/** A new sender starts small and adds five a day. Mail companies distrust a sudden burst more than anything else. */
export const capToday = (m: { dailyCap: number; startedAt: Date | string }, now = new Date()) =>
  Math.min(m.dailyCap, 15 + 5 * Math.max(0, Math.floor((now.getTime() - new Date(m.startedAt).getTime()) / 86_400_000)));

export const PERMISSIONS = [
  { id: "customers", label: "They have bought from us" },
  { id: "signups", label: "They signed up or asked to hear from us" },
  { id: "known", label: "We have met or talked before" },
  { id: "chosen", label: "Business contacts I picked one by one" },
  { id: "bought", label: "A list I bought, scraped or was given" },
] as const;

export const TRIGGERS: Record<string, { label: string; detail: string }> = {
  LIST: { label: "A list", detail: "Goes to everyone on one of your lists." },
  NEW_LEAD: { label: "New enquiry", detail: "Starts when someone fills in your form or is added as a lead with an email." },
  WON: { label: "Lead won", detail: "Starts when you mark a lead as won. Good for a thank you and a review request." },
  QUIET: { label: "Lead gone quiet", detail: "Starts when a lead you replied to has not moved for 14 days." },
};

/** flags: phrases the fact-check could not find on the site or in the owner's words. */
export interface Step { subject: string; body: string; waitDays: number; flags?: string[] }

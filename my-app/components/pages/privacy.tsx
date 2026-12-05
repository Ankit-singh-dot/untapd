import { ReactNode } from "react";
import { Accent } from "@/components/shared/page-cta";
import { Container, Eyebrow, Lines, Reveal } from "@/components/shared/primitives";

export const UPDATED = "5 December 2026";
const EMAIL = "mahek@thinkuntapd.com";

const summary = [
  "We do not sell your data, and we do not use advertising or analytics trackers on this website.",
  "Emails sent through Untapd carry no tracking pixels and no rewritten links.",
  "We only open the email threads Untapd started. The rest of your inbox stays unread.",
  "You can ask us to see, correct or delete your data at any time.",
];

const Mail = () => (
  <a href={`mailto:${EMAIL}`} className="text-brand underline underline-offset-4">
    {EMAIL}
  </a>
);

const Out = ({ href, children }: { href: string; children: ReactNode }) => (
  <a href={href} target="_blank" rel="noreferrer" className="text-brand underline underline-offset-4">
    {children}
  </a>
);

const sections: { id: string; title: string; body: ReactNode }[] = [
  {
    id: "who-we-are",
    title: "Who we are",
    body: (
      <>
        <p>
          Untapd (&ldquo;Untapd&rdquo;, &ldquo;we&rdquo;, &ldquo;us&rdquo;) is a marketing consultancy based in India. We offer virtual CMO, brand marketing and in-film
          services, and we run the Untapd app, a workspace where businesses plan, write and publish their marketing.
        </p>
        <p>
          This policy explains what personal data we collect through www.thinkuntapd.com and the Untapd app, why we collect it, who we share it with and the
          choices you have. If anything here is unclear, write to <Mail />.
        </p>
      </>
    ),
  },
  {
    id: "website",
    title: "Visiting our website",
    body: (
      <>
        <p>
          You can read our website without telling us who you are. We do not use advertising cookies, analytics tools or social media trackers on it.
          Like any website, our hosting servers keep short technical logs (such as the address that made a request and the time) to keep the site running and
          secure.
        </p>
        <p>If you email or call us, we keep what you send us, such as your name, email address, phone number and message, so we can reply and follow up.</p>
      </>
    ),
  },
  {
    id: "app",
    title: "Using the Untapd app",
    body: (
      <>
        <p>When you create an account and use the app, we collect:</p>
        <ul>
          <li>
            <strong>Account details.</strong> Your name, email address and profile picture. Sign-in is handled by our authentication provider, Clerk.
          </li>
          <li>
            <strong>Your business and its website.</strong> The website address you give us, and what we read from its public pages: text, headings, images and
            your logo. We use this to write your brand brief and plan, and every claim we make about your business points back to a quote from your site.
          </li>
          <li>
            <strong>What you add to your workspace.</strong> Onboarding answers, brand kit, uploaded pictures, content preferences, campaigns, posts, tasks,
            competitors, results you record, and the people you invite.
          </li>
          <li>
            <strong>Connected social accounts.</strong> If you connect LinkedIn, Instagram, Facebook, X (Twitter) or YouTube, we store the account name and the
            access tokens the platform gives us, so we can publish the posts you approve.
          </li>
          <li>
            <strong>Connected mailboxes.</strong> If you connect a Google or Microsoft mailbox, we receive permission to send email as you and, if you choose,
            to read replies. If you connect a mailbox with a password (SMTP), we store that password encrypted with AES-256-GCM.
          </li>
          <li>
            <strong>Contact lists.</strong> The lists you upload or link from a spreadsheet: email addresses, names and any other columns you include.
          </li>
          <li>
            <strong>A time-zone cookie.</strong> The app stores your time zone in a cookie so dates and send times show correctly.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: "your-contacts",
    title: "People our customers reach",
    body: (
      <>
        <p>
          Businesses use Untapd to collect enquiries and send email. If you filled in one of their forms, clicked one of their links or received one of their
          emails, that business decides what happens to your data, and we handle it for them. Please contact them first, and we will help them answer you.
        </p>
        <ul>
          <li>
            <strong>Enquiry forms</strong> collect what the form asks for: usually your name, email, phone number, company and message.
          </li>
          <li>
            <strong>Tracked links</strong> record the time of a click, the website you came from and whether you used a phone or a computer. We do not store your
            IP address or set a cookie.
          </li>
          <li>
            <strong>Emails</strong> are plain messages without tracking pixels or rewritten links. Each marketing email has an unsubscribe link that works in one
            click, and we stop sending to you from that business straight away.
          </li>
          <li>
            <strong>Opening lines.</strong> When a business asks for a personalised first line, we read the public website of the company in your email address and
            draft a sentence from it. The business reviews every draft before anything is sent.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: "how-we-use",
    title: "How we use your data",
    body: (
      <ul>
        <li>To provide the app: reading your website, writing plans, posts and emails, publishing what you approve, and showing your results.</li>
        <li>To send email from your connected mailbox or domain, and to match replies and bounce notices to the right conversation.</li>
        <li>To keep accounts secure, prevent abuse and fix problems.</li>
        <li>To reply to you and provide our consulting services.</li>
        <li>To meet our legal obligations.</li>
      </ul>
    ),
  },
  {
    id: "ai",
    title: "AI processing",
    body: (
      <p>
        Untapd uses AI models provided by Groq to read websites and write drafts. When you use these features, we send Groq the text needed for the task, such
        as your website&rsquo;s content, your brand details and your instructions. We do not send your passwords or access tokens, and we do not use your
        workspace to train AI models.
      </p>
    ),
  },
  {
    id: "google",
    title: "Google and YouTube data",
    body: (
      <>
        <p>
          If you connect a Gmail account, Untapd asks for permission to send email and, if you want replies tracked, to read email. We only open the threads
          Untapd started and delivery failure notices. We do not read, store or analyse the rest of your inbox, and we never use Gmail data for advertising.
        </p>
        <p>
          Untapd&rsquo;s use and transfer of information received from Google APIs to any other app will adhere to the{" "}
          <Out href="https://developers.google.com/terms/api-services-user-data-policy">Google API Services User Data Policy</Out>, including the Limited Use
          requirements.
        </p>
        <p>
          If you connect YouTube, Untapd uses YouTube API Services, and you agree to the <Out href="https://www.youtube.com/t/terms">YouTube Terms of Service</Out>.
          Google&rsquo;s use of your data is described in the <Out href="https://policies.google.com/privacy">Google Privacy Policy</Out>. You can remove
          Untapd&rsquo;s access at any time from your <Out href="https://myaccount.google.com/permissions">Google security settings</Out>.
        </p>
      </>
    ),
  },
  {
    id: "sharing",
    title: "Who we share it with",
    body: (
      <>
        <p>We do not sell personal data. We share it only with the services that help us run Untapd, and only as much as each one needs:</p>
        <ul>
          <li>
            <strong>Clerk</strong> for sign-in and account security.
          </li>
          <li>
            <strong>Groq</strong> for the AI features described above.
          </li>
          <li>
            <strong>Resend</strong> for sending email from your own domain and receiving replies to it.
          </li>
          <li>
            <strong>Google, Microsoft, LinkedIn, Meta (Facebook and Instagram), X and YouTube</strong>, but only when you connect an account and ask us to send or
            publish through it.
          </li>
          <li>
            <strong>Our hosting and database providers</strong>, who store data on our behalf.
          </li>
        </ul>
        <p>We may also share data if the law requires it, or to protect the rights and safety of our users and the public.</p>
      </>
    ),
  },
  {
    id: "security",
    title: "How we protect it",
    body: (
      <p>
        Everything in the app sits behind sign-in, and each workspace can only be seen by its members. Mailbox passwords and access tokens are encrypted before we
        store them, and data travels over encrypted connections. No system is perfectly secure, but we work to protect your data and will tell you promptly if
        a breach affects you.
      </p>
    ),
  },
  {
    id: "retention",
    title: "How long we keep it",
    body: (
      <p>
        We keep your data while your account is active. You can delete posts, leads, links, tasks and results from the app at any time. To close your account and
        delete your workspace, write to <Mail /> and we will delete it within 30 days, except where the law requires us to keep a record for longer.
      </p>
    ),
  },
  {
    id: "rights",
    title: "Your rights",
    body: (
      <>
        <p>
          Under India&rsquo;s Digital Personal Data Protection Act, 2023, and similar laws where you live, you can ask us to tell you what data we hold about you,
          correct it, delete it, or withdraw consent you have given. You can also nominate someone to act for you.
        </p>
        <p>
          To use any of these rights, or to raise a complaint, write to <Mail />. We will reply within 30 days. If you are not satisfied with our answer, you can
          complain to the Data Protection Board of India or the data protection authority where you live.
        </p>
      </>
    ),
  },
  {
    id: "children",
    title: "Children",
    body: <p>Untapd is made for businesses. It is not meant for anyone under 18, and we do not knowingly collect data from children.</p>,
  },
  {
    id: "changes",
    title: "Changes to this policy",
    body: (
      <p>
        If we change this policy, we will update the date at the top of this page. If a change is significant, we will tell account holders by email before it
        takes effect.
      </p>
    ),
  },
  {
    id: "contact",
    title: "Contact us",
    body: (
      <p>
        Questions, requests and complaints about privacy go to <Mail />, or call +91 72081 98797.
      </p>
    ),
  },
];

export function PrivacyPage() {
  return (
    <section data-nav="light" className="bg-paper pb-24 pt-32 text-ink md:pb-40 md:pt-44">
      <Container>
        <Eyebrow className="mb-6 text-brand md:mb-8">Legal</Eyebrow>
        <h1 className="font-display text-[clamp(3rem,10vw,10rem)] font-medium leading-[0.94] tracking-[-0.045em]">
          <Lines lines={["Privacy", <Accent key="policy">policy.</Accent>]} />
        </h1>
        <Reveal delay={0.2} className="mt-8 flex flex-col gap-2 text-sm text-ink/70 md:mt-12 md:flex-row md:gap-8">
          <p>Last updated {UPDATED}</p>
          <p>Applies to www.thinkuntapd.com and the Untapd app</p>
        </Reveal>

        <Reveal delay={0.3} className="mt-16 rounded-[1.75rem] bg-brand p-7 text-white md:mt-24 md:p-12">
          <h2 className="font-display text-2xl font-medium tracking-[-0.02em] md:text-4xl">In short</h2>
          <ul className="mt-6 grid gap-x-12 gap-y-4 md:mt-10 md:grid-cols-2">
            {summary.map((line) => (
              <li key={line} className="border-t border-white/25 pt-4 text-pretty text-base leading-relaxed text-white/90 md:text-lg">
                {line}
              </li>
            ))}
          </ul>
        </Reveal>

        <div className="mt-20 grid gap-12 md:mt-32 md:grid-cols-12">
          <nav aria-label="On this page" className="md:col-span-3">
            <div className="md:sticky md:top-28">
              <p className="mb-4 text-xs font-medium tracking-wide text-ink/60">On this page</p>
              <ol className="space-y-2 text-sm">
                {sections.map((section, i) => (
                  <li key={section.id} className="flex gap-3">
                    <span className="tabular-nums text-ink/40">{String(i + 1).padStart(2, "0")}</span>
                    <a href={`#${section.id}`} className="underline-offset-4 hover:underline">
                      {section.title}
                    </a>
                  </li>
                ))}
              </ol>
            </div>
          </nav>

          <div className="md:col-span-8 md:col-start-5">
            {sections.map((section, i) => (
              <Reveal key={section.id}>
                <article id={section.id} className="scroll-mt-28 border-t border-ink/15 py-10 md:py-14">
                  <p className="mb-3 text-xs tabular-nums text-ink/50">{String(i + 1).padStart(2, "0")}</p>
                  <h2 className="font-display text-3xl font-medium tracking-[-0.03em] md:text-4xl">{section.title}</h2>
                  <div className="mt-6 space-y-4 text-pretty text-base leading-relaxed text-ink/80 md:text-lg [&_li]:relative [&_li]:pl-5 [&_li]:before:absolute [&_li]:before:left-0 [&_li]:before:top-[0.7em] [&_li]:before:size-1.5 [&_li]:before:rounded-full [&_li]:before:bg-brand [&_strong]:font-medium [&_strong]:text-ink [&_ul]:space-y-3">
                    {section.body}
                  </div>
                </article>
              </Reveal>
            ))}
          </div>
        </div>
      </Container>
    </section>
  );
}

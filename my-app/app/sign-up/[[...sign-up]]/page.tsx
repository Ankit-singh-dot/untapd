import Image from "next/image";
import { SignUp } from "@clerk/nextjs";

export default function SignUpPage() {
  return (
    <main className="grid min-h-svh lg:grid-cols-2">
      <div className="flex flex-col justify-between gap-10 bg-brand p-6 text-white sm:p-12 lg:p-16">
        <Image src="/wordmark.png" alt="Untapd" width={110} height={37} className="h-8 w-auto self-start" />
        <p className="max-w-xl font-display text-[clamp(2.25rem,5vw,4.75rem)] font-medium leading-[0.96] tracking-[-0.04em] text-balance">Your website already says what to post.</p>
        <span className="hidden lg:block" />
      </div>
      <div className="flex items-center justify-center bg-paper p-6">
        <SignUp fallbackRedirectUrl="/onboarding" appearance={{ variables: { colorPrimary: "#042DD1", borderRadius: "4px" } }} />
      </div>
    </main>
  );
}

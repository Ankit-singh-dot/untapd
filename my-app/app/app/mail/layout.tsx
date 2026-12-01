import type { ReactNode } from "react";
import { MailTabs } from "./tabs";

export default function MailLayout({ children }: { children: ReactNode }) {
  return <><MailTabs />{children}</>;
}

import "server-only";
import dns from "node:dns/promises";
import net from "node:net";
import { ImapFlow } from "imapflow";
import nodemailer from "nodemailer";
import { isPublicAddress } from "@/lib/safe-fetch";
import { open } from "@/lib/mail/vault";

export interface Server { host: string; port: number; username: string; password: string }

/** People type their own server names, so each is resolved and checked here and the connection is pinned to that address. */
async function pin(host: string) {
  const addresses = net.isIP(host) ? [{ address: host }] : await dns.lookup(host, { all: true }).catch(() => []);
  const found = addresses.find((a) => isPublicAddress(a.address));
  if (!found) throw new Error(`We could not find a mail server called ${host}`);
  return found.address;
}

export async function smtp({ host, port, username, password }: Server) {
  if (![465, 587, 2525].includes(port)) throw new Error("Use port 465, 587 or 2525 for sending");
  return nodemailer.createTransport({
    host: await pin(host), port, secure: port === 465, requireTLS: port !== 465,
    auth: { user: username, pass: password },
    tls: { servername: net.isIP(host) ? undefined : host },
    connectionTimeout: 12_000, greetingTimeout: 12_000, socketTimeout: 25_000,
    disableFileAccess: true, disableUrlAccess: true,
  });
}

export async function imap({ host, port, username, password }: Server) {
  if (port !== 993) throw new Error("Use port 993 for reading replies");
  const client = new ImapFlow({
    host: await pin(host), port, secure: true, servername: host, auth: { user: username, pass: password },
    logger: false, connectionTimeout: 12_000, greetingTimeout: 12_000, socketTimeout: 30_000,
  });
  // Without a listener, a dropped connection would take the whole server down.
  client.on("error", () => {});
  return client;
}

interface Box { workspaceId: string; email: string; username: string; secret: string; smtpHost: string; smtpPort: number; imapHost: string | null; imapPort: number | null }
export const ownerKey = (b: { workspaceId: string; email: string }) => `${b.workspaceId}:${b.email}`;
export const smtpFor = (b: Box) => smtp({ host: b.smtpHost, port: b.smtpPort, username: b.username, password: open(b.secret, ownerKey(b)) });
export const imapFor = (b: Box) => imap({ host: b.imapHost!, port: b.imapPort ?? 993, username: b.username, password: open(b.secret, ownerKey(b)) });

/** Turns a server's complaint into something its owner can act on. */
export function explain(error: unknown, help: string) {
  const e = error as { code?: string; responseCode?: number; message?: string; response?: string; authenticationFailed?: boolean };
  const text = `${e.message ?? ""} ${e.response ?? ""}`;
  if (e.authenticationFailed || e.code === "EAUTH" || /auth|credential|535|password/i.test(text)) return `The server did not accept that sign-in. ${help}`;
  if (["ETIMEDOUT", "ECONNECTION", "ESOCKET", "ECONNREFUSED", "EDNS"].includes(e.code ?? "") || /timeout/i.test(text)) return "The mail server did not answer. Check the server name and port.";
  return text.trim().slice(0, 200) || "The mail server did not answer.";
}

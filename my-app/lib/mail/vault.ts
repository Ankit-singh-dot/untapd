import "server-only";
import { createCipheriv, createDecipheriv, createHmac, randomBytes } from "node:crypto";

function key() {
  const raw = Buffer.from(process.env.MAIL_SECRET ?? "", "base64");
  if (raw.length !== 32) throw new Error("MAIL_SECRET is not set. It must be 32 random bytes in base64.");
  return raw;
}

/** Mailbox passwords are only ever stored sealed. The owner is bound in, so a row cannot be moved between workspaces. */
export function seal(text: string, owner: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  cipher.setAAD(Buffer.from(owner));
  const body = Buffer.concat([cipher.update(text, "utf8"), cipher.final()]);
  return ["v1", iv.toString("base64"), cipher.getAuthTag().toString("base64"), body.toString("base64")].join(".");
}

export function open(sealed: string, owner: string) {
  const [version, iv, tag, body] = sealed.split(".");
  if (version !== "v1") throw new Error("This mailbox needs its password again");
  const decipher = createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "base64"));
  decipher.setAAD(Buffer.from(owner));
  decipher.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([decipher.update(Buffer.from(body, "base64")), decipher.final()]).toString("utf8");
}

export const newToken = () => randomBytes(18).toString("base64url");
export const sign = (text: string) => createHmac("sha256", key()).update(text).digest("hex").slice(0, 24);

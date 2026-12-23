import "server-only";
import http from "node:http";
import https from "node:https";
import dns from "node:dns";
import net from "node:net";
import zlib from "node:zlib";

// People type any address they like into the site reader, so it must never reach private networks.
// The check runs inside the socket's own DNS lookup, which also closes the DNS-rebinding gap.

const blocked = new net.BlockList();
for (const [address, prefix] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12],
  ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24],
  ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4],
] as const) blocked.addSubnet(address, prefix, "ipv4");
blocked.addAddress("255.255.255.255", "ipv4");
// Only global unicast IPv6 is allowed, minus the ranges that can wrap an IPv4 address.
for (const [address, prefix] of [["2001::", 32], ["2002::", 16], ["2001:db8::", 32]] as const) blocked.addSubnet(address, prefix, "ipv6");

export function isPublicAddress(ip: string) {
  if (net.isIPv4(ip)) return !blocked.check(ip, "ipv4");
  if (!net.isIPv6(ip)) return false;
  return /^[23]/.test(ip) && !blocked.check(ip, "ipv6");
}

const lookup: net.LookupFunction = (hostname, options, callback) => {
  dns.lookup(hostname, { ...options, all: true }, (error, addresses) => {
    if (error) return callback(error, "", 0);
    const list = addresses.filter((a) => isPublicAddress(a.address));
    if (!list.length) return callback(new Error("That address is not on the public internet"), "", 0);
    if (options.all) (callback as unknown as (e: null, a: dns.LookupAddress[]) => void)(null, list);
    else callback(null, list[0].address, list[0].family);
  });
};

export interface Fetched { status: number; url: string; type: string; body: Buffer; ms: number }

/** Cookies a site sets while redirecting, kept for that one fetch and sent back only to the host that set them. Sign-in checks such as Clerk's loop forever without them. */
type Jar = Map<string, Map<string, string>>;

function remember(jar: Jar, host: string, setCookie: string[] | undefined) {
  for (const line of setCookie ?? []) {
    const pair = line.split(";")[0];
    const at = pair.indexOf("=");
    if (at < 1) continue;
    const name = pair.slice(0, at).trim();
    const value = pair.slice(at + 1).trim();
    const cookies = jar.get(host) ?? new Map<string, string>();
    if (value) cookies.set(name, value);
    else cookies.delete(name);
    jar.set(host, cookies);
  }
}

export async function safeFetch(
  input: string,
  { maxBytes = 3_000_000, timeout = 9000, accept = "text/html,*/*;q=0.8", redirects = 8 } = {},
  jar: Jar = new Map(),
): Promise<Fetched> {
  const url = new URL(input);
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error("Only web addresses can be read");
  if (url.port && url.port !== "80" && url.port !== "443") throw new Error("Only standard web ports can be read");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (net.isIP(host) && !isPublicAddress(host)) throw new Error("That address is not on the public internet");

  const started = Date.now();
  const result = await new Promise<Fetched | string>((resolve, reject) => {
    const request = (url.protocol === "https:" ? https : http).get(
      url,
      {
        lookup,
        headers: {
          "user-agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36",
          accept,
          "accept-language": "en",
          "accept-encoding": "gzip, deflate, br",
          ...(jar.get(host)?.size && { cookie: [...jar.get(host)!].map(([k, v]) => `${k}=${v}`).join("; ") }),
        },
      },
      (response) => {
        const status = response.statusCode ?? 0;
        remember(jar, host, response.headers["set-cookie"]);
        if (status >= 300 && status < 400 && response.headers.location) {
          response.resume();
          clearTimeout(timer);
          try {
            return resolve(new URL(response.headers.location, url).href);
          } catch {
            return reject(new Error("The site sent a broken redirect"));
          }
        }
        const encoding = response.headers["content-encoding"];
        const decoder =
          encoding === "gzip" ? zlib.createGunzip()
          : encoding === "br" ? zlib.createBrotliDecompress()
          : encoding === "deflate" ? zlib.createInflate()
          : null;
        const stream = decoder ? response.pipe(decoder) : response;
        const chunks: Buffer[] = [];
        let size = 0;
        stream.on("data", (chunk: Buffer) => {
          size += chunk.length; // Counted after decompression, so a zip bomb stops here too.
          if (size > maxBytes) {
            // Settled here: once the response has started, destroying the request emits no error to wait for.
            clearTimeout(timer);
            reject(new Error("That file is too large"));
            request.destroy();
            decoder?.destroy();
            return;
          }
          chunks.push(chunk);
        });
        stream.on("end", () => {
          clearTimeout(timer);
          resolve({
            status,
            url: url.href,
            type: response.headers["content-type"] ?? "",
            body: Buffer.concat(chunks),
            ms: Date.now() - started,
          });
        });
        stream.on("error", reject);
        response.on("error", reject);
      },
    );
    const timer = setTimeout(() => {
      const error = new Error("The site took too long to answer");
      reject(error);
      request.destroy(error);
    }, timeout);
    request.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
  });

  if (typeof result !== "string") return result;
  if (redirects <= 0) throw new Error("The site redirects too many times");
  return safeFetch(result, { maxBytes, timeout, accept, redirects: redirects - 1 }, jar);
}

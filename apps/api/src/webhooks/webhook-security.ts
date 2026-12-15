import { createHmac } from "node:crypto";
import { type LookupAddress, lookup as lookupCallback, type LookupOptions } from "node:dns";
import { lookup } from "node:dns/promises";
import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import { isIP } from "node:net";

/**
 * `X-UMD-Signature: t=<unix seconds>,v1=<hex>`: HMAC-SHA256 of `<t>.<raw body>` with the webhook's secret. The
 * receiver recomputes it and rejects a timestamp older than 5 minutes (replay).
 */
export function signatureHeader(secret: string, body: string, timestamp: number): string {
  const digest = createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex");
  return `t=${timestamp},v1=${digest}`;
}

function ipv4ToNumber(ip: string): number {
  return ip.split(".").reduce((total, part) => total * 256 + Number(part), 0);
}

const PRIVATE_V4: [string, number][] = [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
];

/** The 8 groups of an IPv6 address as numbers, `::` and an embedded IPv4 tail expanded. */
function ipv6Groups(ip: string): number[] {
  let text = ip.toLowerCase().replace(/%.*$/, "");
  const v4 = /(\d+\.\d+\.\d+\.\d+)$/.exec(text);
  if (v4) {
    const n = ipv4ToNumber(v4[1]!);
    text =
      text.slice(0, -v4[1]!.length) + `${(n >>> 16).toString(16)}:${(n & 0xffff).toString(16)}`;
  }
  const [head = "", tail] = text.split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const fill = tail === undefined ? [] : Array<string>(8 - left.length - right.length).fill("0");
  return [...left, ...fill, ...right].map((group) => parseInt(group, 16) || 0);
}

function groupsToIpv4(high: number, low: number): string {
  return [high >> 8, high & 0xff, low >> 8, low & 0xff].join(".");
}

/**
 * Loopback, private, link-local, carrier-grade NAT, multicast or reserved: not reachable from the internet. IPv6
 * forms that carry an IPv4 address (mapped `::ffff:`, compatible `::`, NAT64 `64:ff9b::`, 6to4 `2002::`) are judged
 * by that IPv4 address, so `[::ffff:7f00:1]` counts as 127.0.0.1.
 */
export function isPrivateAddress(ip: string): boolean {
  const version = isIP(ip.replace(/%.*$/, ""));
  if (version === 4) {
    const value = ipv4ToNumber(ip);
    return PRIVATE_V4.some(([base, bits]) => {
      const mask = bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0;
      return (value & mask) >>> 0 === (ipv4ToNumber(base) & mask) >>> 0;
    });
  }
  if (version === 6) {
    const g = ipv6Groups(ip);
    const zeroHead = g.slice(0, 5).every((part) => part === 0);
    if (zeroHead && (g[5] === 0xffff || g[5] === 0)) {
      if (g[5] === 0 && g[6] === 0 && (g[7] === 0 || g[7] === 1)) return true; // :: and ::1
      return isPrivateAddress(groupsToIpv4(g[6]!, g[7]!));
    }
    if (g[0] === 0x64 && g[1] === 0xff9b && g.slice(2, 6).every((part) => part === 0))
      return isPrivateAddress(groupsToIpv4(g[6]!, g[7]!));
    if (g[0] === 0x2002) return isPrivateAddress(groupsToIpv4(g[1]!, g[2]!));
    const first = g[0]!;
    return (
      (first & 0xfe00) === 0xfc00 || // unique local fc00::/7
      (first & 0xffc0) === 0xfe80 || // link-local fe80::/10
      (first & 0xffc0) === 0xfec0 || // site-local fec0::/10
      (first & 0xff00) === 0xff00 || // multicast
      (first === 0x2001 && g[1] === 0xdb8) // documentation
    );
  }
  return true;
}

/**
 * Refuses a URL whose host resolves to a private address, unless WEBHOOK_ALLOW_PRIVATE is set: a webhook must not
 * become a way to reach the database, the cloud metadata service or other hosts behind the firewall (SSRF).
 */
export async function assertPublicHost(url: string, allowPrivate: boolean): Promise<void> {
  if (allowPrivate) return;
  const host = new URL(url).hostname.replace(/^\[|\]$/g, "");
  const addresses = isIP(host)
    ? [host]
    : (await lookup(host, { all: true, verbatim: true })).map((entry) => entry.address);
  if (addresses.length === 0 || addresses.some(isPrivateAddress)) {
    throw new Error(
      "The address resolves to a private network. Set WEBHOOK_ALLOW_PRIVATE=true to allow it.",
    );
  }
}

type LookupCallback = (
  error: Error | null,
  address: string | LookupAddress[],
  family?: number,
) => void;

/**
 * A `lookup` for http.request that refuses private answers: the address checked is the address connected to, so a
 * name that resolves to a public address for the check and a private one for the request (DNS rebinding) fails.
 */
export function publicLookup(
  hostname: string,
  options: LookupOptions,
  callback: LookupCallback,
): void {
  lookupCallback(hostname, { all: true, verbatim: true }, (error, addresses) => {
    if (error) return callback(error, []);
    const list = addresses as LookupAddress[];
    if (list.length === 0 || list.some((entry) => isPrivateAddress(entry.address))) {
      return callback(
        new Error(
          "The address resolves to a private network. Set WEBHOOK_ALLOW_PRIVATE=true to allow it.",
        ),
        [],
      );
    }
    if (options.all) return callback(null, list);
    callback(null, list[0]!.address, list[0]!.family);
  });
}

export interface PostResult {
  status: number;
  body: string;
}

/**
 * POSTs a webhook: no redirects, a timeout, at most `maxBody` characters of the answer kept, and (unless private
 * hosts are allowed) every resolved address checked at connect time.
 */
export async function postWebhook(
  url: string,
  headers: Record<string, string>,
  body: string,
  {
    timeoutMs,
    allowPrivate,
    maxBody = 1000,
  }: { timeoutMs: number; allowPrivate: boolean; maxBody?: number },
): Promise<PostResult> {
  await assertPublicHost(url, allowPrivate);
  const target = new URL(url);
  const request = target.protocol === "https:" ? httpsRequest : httpRequest;
  return new Promise((resolve, reject) => {
    const req = request(
      target,
      {
        method: "POST",
        headers: { ...headers, "Content-Length": Buffer.byteLength(body) },
        timeout: timeoutMs,
        ...(allowPrivate ? {} : { lookup: publicLookup }),
      },
      (res) => {
        let text = "";
        res.setEncoding("utf8");
        res.on("data", (chunk: string) => {
          if (text.length < maxBody) text += chunk;
          if (text.length >= maxBody) res.destroy();
        });
        const done = () => resolve({ status: res.statusCode ?? 0, body: text.slice(0, maxBody) });
        res.on("end", done);
        res.on("close", done);
      },
    );
    req.on("timeout", () => req.destroy(new Error("The receiver did not answer in time.")));
    req.on("error", reject);
    req.end(body);
  });
}

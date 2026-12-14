import { lookup } from "node:dns/promises";
import { request } from "node:https";
import { BlockList, isIPv4, isIP } from "node:net";
import { maxFileBytes } from "../catalog.ts";

const blocked = new BlockList();
for (const [network, bits] of [
  ["0.0.0.0",8],["10.0.0.0",8],["100.64.0.0",10],["127.0.0.0",8],
  ["169.254.0.0",16],["172.16.0.0",12],["192.0.0.0",24],["192.0.2.0",24],
  ["192.88.99.0",24],["192.168.0.0",16],["198.18.0.0",15],["198.51.100.0",24],
  ["203.0.113.0",24],["224.0.0.0",3],
] as const) blocked.addSubnet(network,bits);

export function publicIPv4(address: string) {
  return isIPv4(address) && !blocked.check(address);
}

export function feedURL(value: string) {
  if (value.length > 2048 || /[\s\\]/.test(value)) throw new Error("Enter a public HTTPS feed URL.");
  const url = new URL(value);
  if (url.protocol !== "https:" || url.username || url.password || url.hash || url.port ||
    isIP(url.hostname.replace(/^\[|\]$/g,"")) || !url.hostname.includes(".") || /\.$/.test(url.hostname)) {
    throw new Error("Enter a public HTTPS domain on the standard port, without credentials or a fragment.");
  }
  return url;
}

// Use the operating system resolver (including its DNS cache and network configuration).
// Never hand an unresolved hostname to the HTTP client after validating its addresses.
export async function resolveFeedIPv4(hostname: string, resolve = (host: string) => lookup(host, { family: 4, all: true }), timeoutMs = 8000) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const answers = await Promise.race([
    resolve(hostname),
    new Promise<never>((_,reject) => { timer = setTimeout(() => reject(new Error("Feed DNS lookup timed out.")), timeoutMs); }),
  ]).finally(() => clearTimeout(timer));
  const addresses = answers.map(answer => answer.address);
  if (!addresses.length || addresses.some(address => !publicIPv4(address))) throw new Error("Feed domain must resolve only to public IPv4 addresses.");
  return addresses;
}

// Connect to the verified address while retaining the hostname for TLS and virtual hosting.
export async function downloadFeed(value: string): Promise<string> {
  const url = feedURL(value);
  const addresses = await resolveFeedIPv4(url.hostname);
  return new Promise((resolve,reject) => {
    const req = request({ hostname: addresses[0], servername: url.hostname, port: 443,
      path: url.pathname + url.search, method: "GET", agent: false,
      headers: { Host: url.hostname, Accept: "text/csv,text/plain,application/octet-stream", "Accept-Encoding": "identity" },
      maxHeaderSize: 16384,
    }, response => {
      const status = response.statusCode ?? 0;
      if (status !== 200 || (response.headers["content-encoding"] && response.headers["content-encoding"] !== "identity") ||
        Number(response.headers["content-length"] ?? 0) > maxFileBytes) {
        response.destroy(); reject(new Error("Feed must return an uncompressed CSV (HTTP 200, up to 5 MB); redirects are not followed.")); return;
      }
      const chunks: Buffer[] = [];
      let size = 0;
      response.on("data", (chunk: Buffer) => {
        size += chunk.length;
        if (size > maxFileBytes) { response.destroy(); reject(new Error("Feed exceeds 5 MB.")); return; }
        chunks.push(chunk);
      });
      response.on("error", reject);
      response.on("aborted", () => reject(new Error("Feed download interrupted.")));
      response.on("end", () => {
        try { resolve(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks))); }
        catch { reject(new Error("Feed must be UTF-8 CSV.")); }
      });
    });
    const deadline = setTimeout(() => req.destroy(new Error("Feed request timed out.")), 12000);
    req.on("error", reject);
    req.on("close", () => clearTimeout(deadline));
    req.end();
  });
}

import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { fetchPrices } from "@/jobs/fetch-prices.mjs";

let server: http.Server | undefined;
afterEach(() => new Promise<void>((done) => (server ? server.close(() => done()) : done())));

/** A website that answers its page with these statuses in turn (the last one from then on), and the refresh with one. */
async function website(page: number[], refresh = 200) {
  const asked: string[] = [];
  server = http.createServer((request, response) => {
    asked.push(`${request.method} ${request.url} ${request.headers.authorization ?? ""}`.trim());
    const isPage = request.url === "/";
    response.writeHead(isPage ? (page.length > 1 ? page.shift()! : page[0]) : refresh);
    response.end(isPage ? "" : '{"status":"tested"}');
  });
  await new Promise<void>((ready) => server!.listen(0, "127.0.0.1", ready));
  return { asked, website: `http://127.0.0.1:${(server.address() as AddressInfo).port}` };
}

describe("fetchPrices", () => {
  it("waits until the website works, then asks once, with the secret", async () => {
    const site = await website([503, 503, 200]);
    expect(await fetchPrices({ website: site.website, secret: "s", pause: 1 })).toBe('{"status":"tested"}');
    expect(site.asked).toEqual(["GET /", "GET /", "GET /", "POST /api/refresh Bearer s"]);
  });

  it("fails when the fetch does, without asking again", async () => {
    const site = await website([200], 502);
    await expect(fetchPrices({ website: site.website, secret: "s", pause: 1 })).rejects.toThrow('502: {"status":"tested"}');
    expect(site.asked.filter((a) => a.startsWith("POST"))).toHaveLength(1);
  });

  it("gives up on a website that never works, and never starts the fetch", async () => {
    const site = await website([503]);
    await expect(fetchPrices({ website: site.website, secret: "s", tries: 3, pause: 1 })).rejects.toThrow("isn't ready: it answered 503");
    expect(site.asked).toEqual(["GET /", "GET /", "GET /"]);
  });

  it("gives up when nothing listens", async () => {
    await expect(fetchPrices({ website: "http://127.0.0.1:1", secret: "s", tries: 2, pause: 1 })).rejects.toThrow("isn't ready");
  });
});

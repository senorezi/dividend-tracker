// The daily price fetch in k3s (deploy/k8s/price-fetch.yaml): waits for the website, asks it
// once to fetch, and fails if the fetch did.
//
//   WEBSITE=http://website:3000 DIVIDENDS_REFRESH_SECRET=... node jobs/fetch-prices.mjs
//
// Plain JavaScript, so the image runs it without a build.
import http from "node:http";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";

/**
 * Not fetch(): that gives up after 5 minutes without an answer, and a run can take longer.
 * @param {string} url
 * @param {http.RequestOptions} options
 * @returns {Promise<{ ok: boolean, status: number, body: string }>}
 */
function ask(url, options) {
  return new Promise((resolve, reject) => {
    const request = http.request(url, options, (response) => {
      let body = "";
      response.setEncoding("utf8");
      response.on("data", (part) => (body += part));
      response.on("error", reject);
      response.on("end", () => {
        const status = response.statusCode ?? 0;
        resolve({ ok: status >= 200 && status < 300, status, body });
      });
    });
    request.on("timeout", () => request.destroy(new Error("no answer in time")));
    request.on("error", reject);
    request.end();
  });
}

/**
 * Answers with the run's summary, or throws. The website may still be starting, after a server
 * restart or a deploy, so it's asked for its page first, up to `tries` times. The fetch itself
 * is asked for once: each one uses Massive's limited calls.
 * @param {{ website: string, secret: string, tries?: number, pause?: number }} options pause in milliseconds
 * @returns {Promise<string>}
 */
export async function fetchPrices({ website, secret, tries = 150, pause = 2_000 }) {
  for (let left = tries; ; left--) {
    const problem = await ask(`${website}/`, { timeout: 5_000 }).then(
      (page) => (page.ok ? null : `it answered ${page.status}`),
      (err) => err.message,
    );
    if (problem === null) break;
    if (left <= 1) throw new Error(`The website isn't ready: ${problem}`);
    await sleep(pause);
  }
  const { ok, status, body } = await ask(`${website}/api/refresh`, {
    method: "POST",
    headers: { Authorization: `Bearer ${secret}` },
    timeout: 15 * 60_000,
  });
  if (!ok) throw new Error(`The website answered ${status}: ${body}`);
  return body;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { WEBSITE = "http://localhost:3000", DIVIDENDS_REFRESH_SECRET = "", HEALTHCHECK_REFRESH_URL } = process.env;
  try {
    console.log(await fetchPrices({ website: WEBSITE, secret: DIVIDENDS_REFRESH_SECRET }));
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    process.exitCode = 1;
  }
  // Optional: healthchecks.io emails you when a run fails or doesn't happen. It never fails the job.
  if (HEALTHCHECK_REFRESH_URL) {
    await fetch(HEALTHCHECK_REFRESH_URL + (process.exitCode ? "/fail" : ""), { signal: AbortSignal.timeout(10_000) }).catch(
      () => console.error("healthchecks.io couldn't be reached"),
    );
  }
}

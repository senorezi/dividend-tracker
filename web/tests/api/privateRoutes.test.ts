// Every API route must answer "private, no-store": its response can hold the owner's
// holdings or set cookies, and Cloudflare sits in front of the site. A route file can't be
// imported here (it reaches the real database through composition.ts), so this reads
// the files, like tests/lib/links.test.ts.
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.join(__dirname, "..", "..");
const DIRS = [path.join("app", "api")];

function routeFiles(dir: string): string[] {
  return readdirSync(path.join(root, dir)).flatMap((name) => {
    const rel = path.join(dir, name);
    if (statSync(path.join(root, rel)).isDirectory()) return name === "_lib" ? [] : routeFiles(rel);
    return name === "route.ts" ? [rel] : [];
  });
}

/** Ways a route may answer: the private helpers, never a bare Response. */
function problems(source: string): string[] {
  const found: string[] = [];
  if (/\b(Response\.json|new Response|NextResponse)\b/.test(source)) found.push("builds a Response itself");
  if (!/\b(respondPrivate|refreshResponse|portfolioResponse|signInResponse|callbackResponse|signOutResponse|holdingsResponse|accountsResponse)\(/.test(source)) {
    found.push("answers without one of the private helpers");
  }
  return found;
}

/** A GET route the build could save as a static file, answering everyone the same. */
function prerenderable(source: string): boolean {
  return /export async function GET\b/.test(source) && !/await connection\(\)/.test(source);
}

describe("API routes", () => {
  it("recognizes a route that could be cached", () => {
    expect(problems("return respond(() => x);")).toHaveLength(1);
    expect(problems("return Response.json(x);")).toHaveLength(2);
    expect(problems("return respondPrivate(() => x);")).toEqual([]);
  });

  it("all answer through the private helpers", () => {
    const files = DIRS.flatMap(routeFiles);
    // portfolio, refresh, holdings, accounts; google, its callback, sign-out
    expect(files.length).toBeGreaterThanOrEqual(7);
    const bad = files.flatMap((f) => problems(readFileSync(path.join(root, f), "utf8")).map((p) => `${f}: ${p}`));
    expect(bad).toEqual([]);
  });

  it("run every GET at request time (await connection()), so none is saved at build time", () => {
    expect(prerenderable("export async function GET() { return x; }")).toBe(true);
    expect(prerenderable("export async function GET() { await connection(); }")).toBe(false);
    const files = DIRS.flatMap(routeFiles);
    expect(files.filter((f) => prerenderable(readFileSync(path.join(root, f), "utf8")))).toEqual([]);
  });
});

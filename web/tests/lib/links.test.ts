// Pages and the browser's fetches build their addresses from lib/routes.ts, so a path
// written by hand can't drift from the real routes (or bring back the addresses this
// site had inside the portfolio site, under /dividend-calculator, until 2026-12-25).
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.join(__dirname, "..", "..");

function sourceFiles(dir: string): string[] {
  return readdirSync(path.join(root, dir)).flatMap((name) => {
    const rel = path.join(dir, name);
    if (statSync(path.join(root, rel)).isDirectory()) return sourceFiles(rel);
    return /\.(ts|tsx)$/.test(name) ? [rel] : [];
  });
}

// A string or template literal that starts with a site path: "/" alone, "/?…",
// "/sign-in", "/api/…", or the old "/dividend-calculator".
const OLD_PATH = /["'`](\/["'`?]|\/sign-in\b|\/api\/|\/dividend-calculator\b)/;

// Next's typed route props name a route, not a link: LayoutProps<"/">.
const ROUTE_TYPE = /\b(?:Layout|Page)Props<["'][^"']*["']>/g;
const isComment = (line: string) => /^\s*(\/\/|\/\*|\*)/.test(line);

function oldPaths(dirs: string[]): string[] {
  return dirs
    .flatMap(sourceFiles)
    .map((file) => file.replaceAll("\\", "/"))
    // routes.ts is where the paths are written, once. API routes are left out: they
    // set cookie paths ("/"), not links, and redirect through lib/routes.ts.
    .filter((file) => !file.startsWith("app/api/") && file !== "lib/routes.ts")
    .flatMap((file) =>
      readFileSync(path.join(root, file), "utf8")
        .split("\n")
        .map((line, i) => ({ line, i }))
        .filter(({ line }) => !isComment(line) && OLD_PATH.test(line.replace(ROUTE_TYPE, "")))
        .map(({ line, i }) => `${file}:${i + 1}: ${line.trim()}`),
    );
}

describe("links", () => {
  it("recognizes a hand-written path", () => {
    expect(OLD_PATH.test('<Link href="/">')).toBe(true);
    expect(OLD_PATH.test('<Link href="/sign-in">')).toBe(true);
    expect(OLD_PATH.test('fetch("/api/portfolio")')).toBe(true);
    expect(OLD_PATH.test("`/api/holdings?ticker=${t}`")).toBe(true);
    expect(OLD_PATH.test('"/dividend-calculator/sign-in"')).toBe(true);
    expect(OLD_PATH.test('import styles from "./site.module.css"')).toBe(false);
    expect(OLD_PATH.test('"https://carlcastillo.dev"')).toBe(false);
    expect(OLD_PATH.test('LayoutProps<"/">'.replace(ROUTE_TYPE, ""))).toBe(false);
    expect(isComment('/** just "/" when nothing is picked */')).toBe(true);
  });

  it("finds no hand-written path in app/ or lib/", () => {
    expect(oldPaths(["app", "lib"])).toEqual([]);
  });
});

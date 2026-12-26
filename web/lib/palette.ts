"use client";

import { useSyncExternalStore } from "react";

// Categorical slots 1-5 of the validated reference palette (adjacent-pair CVD and
// normal-vision checks pass in both modes). A company keeps its slot while selected.
export const SERIES_COLORS = {
  light: ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac"],
  dark: ["#338ced", "#e76624", "#00a888", "#d28e05", "#e24d8b"],
} as const;

// hover is the Wash token (--hover in globals.css), for a chart's hovered column.
export const CHROME = {
  light: { surface: "#ffffff", grid: "#e7e7e7", axis: "#c2c2c2", text2: "#666666", hover: "rgba(11, 11, 11, 0.05)" },
  dark: { surface: "#191919", grid: "#303030", axis: "#474747", text2: "#9c9c9c", hover: "rgba(255, 255, 255, 0.06)" },
} as const;

export type Scheme = "light" | "dark";

const QUERY = "(prefers-color-scheme: dark)";

function subscribe(onChange: () => void) {
  const mql = window.matchMedia(QUERY);
  mql.addEventListener("change", onChange);
  return () => mql.removeEventListener("change", onChange);
}

export function useColorScheme(): Scheme {
  return useSyncExternalStore(
    subscribe,
    () => (window.matchMedia(QUERY).matches ? "dark" : "light"),
    () => "light",
  );
}

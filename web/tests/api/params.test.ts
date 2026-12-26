import { describe, expect, it } from "vitest";
import { paramsOf } from "@/app/api/_lib/params";

describe("paramsOf", () => {
  it("keeps the first value of a parameter given twice", () => {
    expect(paramsOf(new URLSearchParams("ticker=KO&ticker=VZ&x=1"))).toEqual({ ticker: "KO", x: "1" });
  });

  it("is empty for an empty query", () => {
    expect(paramsOf(new URLSearchParams(""))).toEqual({});
  });
});

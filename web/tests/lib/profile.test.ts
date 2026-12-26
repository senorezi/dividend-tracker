import { describe, expect, it } from "vitest";
import * as profile from "@/lib/profile";
import { OWNER } from "@/lib/profile";

describe("profile", () => {
  it("gives the header's name and the title under it", () => {
    expect(OWNER.name).toBe("Carl Castillo");
    expect(OWNER.title).toBe("Sr Systems/Cloud Engineer");
  });

  it("holds only the owner", () => {
    expect(Object.keys(profile).sort()).toEqual(["OWNER"]);
    expect(Object.keys(OWNER).sort()).toEqual(["name", "title"]);
  });
});

import { describe, expect, it } from "vitest";
import { AccountBody, AccountQuery, checkAccountName, NewAccountBody } from "@/lib/accountInput";

describe("an account's name", () => {
  it("is tidied, and may be 1 to 30 characters", () => {
    expect(NewAccountBody.parse({ name: "  Roth   IRA " })).toEqual({ name: "Roth IRA" });
    expect(NewAccountBody.parse({ name: "x".repeat(30) }).name).toHaveLength(30);
    expect(NewAccountBody.parse({ name: "401(k) – Zoë’s" }).name).toBe("401(k) – Zoë’s");
  });

  it("is refused when empty, too long, not text, or with control characters", () => {
    for (const name of ["", "   ", "x".repeat(31), 5, null, undefined, "a\u0000b", "a\u202eb"]) {
      expect(NewAccountBody.safeParse({ name }).success, String(name)).toBe(false);
    }
  });
});

describe("an account's id", () => {
  it("is a whole number above 0, as a number or text", () => {
    expect(AccountBody.parse({ id: 2, name: "Joint" })).toEqual({ id: 2, name: "Joint" });
    expect(AccountQuery.parse({ id: "12" })).toEqual({ id: 12 });
    for (const id of ["", "x", "-1", "1.5", "0", 0, 1.5, null, undefined, "9".repeat(30)]) {
      expect(AccountQuery.safeParse({ id }).success, String(id)).toBe(false);
    }
  });
});

describe("checkAccountName", () => {
  it("gives the tidied name, or what's wrong, for the form", () => {
    expect(checkAccountName(" Roth  IRA ")).toEqual({ ok: true, name: "Roth IRA" });
    expect(checkAccountName(" ")).toEqual({ ok: false, error: "Use 1 to 30 characters." });
  });
});

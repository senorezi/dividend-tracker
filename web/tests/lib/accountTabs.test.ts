import { describe, expect, it } from "vitest";
import { currentTab, removalQuestion, tabAfterKey, tabAfterRemoval, tabFromSearch, tabKeys } from "@/lib/accountTabs";

const accounts = (...ids: number[]) => ids.map((id) => ({ id }));

describe("tabKeys", () => {
  it("puts All accounts first once there are two", () => {
    expect(tabKeys(accounts(1))).toEqual([1]);
    expect(tabKeys(accounts(1, 4))).toEqual(["all", 1, 4]);
  });
});

describe("which tab is open", () => {
  const keys = tabKeys(accounts(1, 4));

  it("is the address's, or the first for none, an unknown one or nonsense", () => {
    expect(tabFromSearch("?account=4", keys)).toBe(4);
    for (const search of ["", "?account=", "?account=9", "?account=x", "?account=4x", "?account=-1", "?other=4"]) {
      expect(tabFromSearch(search, keys), search).toBe("all");
    }
    expect(tabFromSearch("?account=9", [1])).toBe(1);
  });

  it("falls back to the first when the open one is gone", () => {
    expect(currentTab(keys, 4)).toBe(4);
    expect(currentTab([1], "all")).toBe(1);
    expect(currentTab(keys, 9)).toBe("all");
  });
});

describe("tabAfterKey", () => {
  const keys = tabKeys(accounts(1, 4));

  it("moves with the arrows, around both ends, and with Home and End", () => {
    expect(tabAfterKey(keys, "all", "ArrowRight")).toBe(1);
    expect(tabAfterKey(keys, 4, "ArrowRight")).toBe("all");
    expect(tabAfterKey(keys, "all", "ArrowLeft")).toBe(4);
    expect(tabAfterKey(keys, 4, "Home")).toBe("all");
    expect(tabAfterKey(keys, "all", "End")).toBe(4);
  });

  it("leaves every other key alone", () => {
    for (const key of ["Tab", "Enter", " ", "ArrowDown", "a"]) expect(tabAfterKey(keys, 1, key)).toBeNull();
  });
});

describe("tabAfterRemoval", () => {
  it("opens the account before the removed one, or the first left", () => {
    expect(tabAfterRemoval(accounts(1, 4, 6), 6)).toBe(4);
    expect(tabAfterRemoval(accounts(1, 4, 6), 4)).toBe(1);
    expect(tabAfterRemoval(accounts(1, 4, 6), 1)).toBe(4);
  });
});

describe("removalQuestion", () => {
  it("says what goes with the account", () => {
    expect(removalQuestion("Roth IRA", 12)).toBe("Remove Roth IRA and its 12 holdings?");
    expect(removalQuestion("Roth IRA", 1)).toBe("Remove Roth IRA and its 1 holding?");
    expect(removalQuestion("Roth IRA", 0)).toBe("Remove Roth IRA?");
  });
});

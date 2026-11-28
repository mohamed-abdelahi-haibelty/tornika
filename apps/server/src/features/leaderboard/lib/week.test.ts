import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { isoWeek, weeksBefore } from "./week";

const at = (iso: string) => Date.parse(iso);

describe("ISO week in UTC (P34, Interpretation 11: resets Monday 00:00 UTC)", () => {
  it("Sunday 23:59:59.999 UTC is still the old week; Monday 00:00 UTC starts the next", () => {
    expect(isoWeek(at("2026-11-29T23:59:59.999Z"))).toBe("2026-W48");
    expect(isoWeek(at("2026-11-30T00:00:00.000Z"))).toBe("2026-W49");
  });

  it("a time zone ahead of UTC does not move the boundary", () => {
    // Monday 01:00 in UTC+2 is still Sunday 23:00 UTC.
    expect(isoWeek(at("2026-11-30T01:00:00+02:00"))).toBe("2026-W48");
  });

  it("years whose first days belong to the previous year's last week", () => {
    expect(isoWeek(at("2027-01-01T12:00:00Z"))).toBe("2026-W53");
    expect(isoWeek(at("2027-01-04T00:00:00Z"))).toBe("2027-W01");
    expect(isoWeek(at("2025-12-29T00:00:00Z"))).toBe("2026-W01");
  });

  it("names the week 8 weeks before, across a 53-week year", () => {
    expect(weeksBefore(at("2027-01-04T00:00:00Z"), 8)).toBe("2026-W46");
  });

  it("property: the week changes exactly at Monday 00:00 UTC", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 2000 }), (n) => {
        // 2024-01-01 was a Monday.
        const monday = Date.UTC(2024, 0, 1) + n * 7 * 86_400_000;
        expect(isoWeek(monday - 1)).not.toBe(isoWeek(monday));
        expect(isoWeek(monday)).toBe(isoWeek(monday + 7 * 86_400_000 - 1));
      }),
    );
  });
});

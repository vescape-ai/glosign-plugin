import assert from "node:assert/strict";
import test from "node:test";
import { normalizeYmd, resolveRange, todaySeoul, yearBefore } from "../mcp/src/range.mjs";

test("todaySeoul uses Korean local date", () => {
  assert.equal(todaySeoul(new Date("2026-12-02T14:59:59Z")), "20261202");
  assert.equal(todaySeoul(new Date("2026-12-02T15:00:00Z")), "20261203");
});

test("yearBefore clamps leap day", () => {
  assert.equal(yearBefore("20240229"), "20230228");
  assert.equal(yearBefore("20261203"), "20251203");
});

test("normalizeYmd accepts both formats and rejects the rest", () => {
  assert.equal(normalizeYmd("2026-03-04", "d"), "20260304");
  assert.equal(normalizeYmd("20260304", "d"), "20260304");
  for (const bad of ["2026-0304", "20260230", "26-03-04", "", "abc"]) {
    assert.throws(() => normalizeYmd(bad, "d"));
  }
  assert.throws(() => normalizeYmd(20260304, "d"));
});

test("resolveRange defaults to the last year and reports what it defaulted", () => {
  const now = new Date("2026-12-02T16:30:00Z");
  assert.deepEqual(resolveRange(undefined, undefined, now), { from: "20251203", to: "20261203", defaulted: { from: true, to: true } });
  assert.deepEqual(resolveRange(undefined, "2026-06-30", now), { from: "20250630", to: "20260630", defaulted: { from: true, to: false } });
  assert.throws(() => resolveRange("20270101", "20260101", now));
});

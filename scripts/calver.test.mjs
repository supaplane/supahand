import assert from "node:assert/strict";
import test from "node:test";
import { nextVersion } from "./calver.mjs";

test("the first proposal uses unpadded UTC fields", () => {
  assert.equal(
    nextVersion("0.0.0", new Date("2027-01-02T01:00:00+11:00")),
    "2027.1.1",
  );
});

test("retries after a merge wait for UTC midnight", () => {
  const current = "2026.12.31";
  assert.equal(nextVersion(current, new Date("2027-01-01T10:59:59+11:00")), "");
  assert.equal(
    nextVersion(current, new Date("2027-01-01T11:00:00+11:00")),
    "2027.1.1",
  );
});

test("release dates survive leap days and numeric month boundaries", () => {
  assert.equal(nextVersion("2028.2.28", new Date("2028-02-29Z")), "2028.2.29");
  assert.equal(nextVersion("2028.2.29", new Date("2028-03-01Z")), "2028.3.1");
  assert.equal(nextVersion("2028.9.30", new Date("2028-10-01Z")), "2028.10.1");
});

test("rejects invalid, future and non-canonical versions", () => {
  for (const current of [
    "",
    "v2026.1.1",
    "2026.11.31",
    "2026.02.03",
    "2026.2.29",
    "2026.13.1",
    "2026.1.1.2",
    "2027.1.1",
    "broken",
  ]) {
    assert.throws(() => nextVersion(current, new Date("2026-12-31Z")));
  }
});

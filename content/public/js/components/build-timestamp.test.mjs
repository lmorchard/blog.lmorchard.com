import test from "node:test";
import assert from "node:assert/strict";

import { formatTimestamp, parseBuildInfo } from "./build-timestamp.js";

test("parseBuildInfo accepts an RFC 3339 timestamp", () => {
  const date = parseBuildInfo({ builtAt: "2026-12-28T01:02:03Z" });
  assert.equal(date.toISOString(), "2026-12-28T01:02:03.000Z");
});

test("parseBuildInfo rejects documents without a usable timestamp", () => {
  assert.throws(() => parseBuildInfo({}), /no builtAt/);
  assert.throws(() => parseBuildInfo({ builtAt: "" }), /no builtAt/);
  assert.throws(() => parseBuildInfo({ builtAt: 12 }), /no builtAt/);
  assert.throws(() => parseBuildInfo({ builtAt: "not a date" }), /not a date/);
  assert.throws(() => parseBuildInfo(null), /not an object/);
  assert.throws(() => parseBuildInfo("nope"), /not an object/);
});

test("formatTimestamp labels the deploy time", () => {
  const label = formatTimestamp(new Date("2026-12-28T01:02:03Z"));
  assert.match(label, /^Deployed /);
  assert.ok(label.length > "Deployed ".length);
});

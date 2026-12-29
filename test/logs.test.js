import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { checkEvidence, extractSignals, looksLikeLogs, redact, selectLines } from "../src/logs.js";

const log = readFileSync(new URL("../samples/oom.log", import.meta.url), "utf8");

test("tells logs from questions", () => {
  assert.equal(looksLikeLogs(log), true);
  assert.equal(looksLikeLogs("Why did my pod restart?"), false);
  assert.equal(looksLikeLogs("Hi\nI have a question\nabout DNS"), false);
});

test("hides secrets", () => {
  const out = redact('password=hunter2 DB_PASSWORD=abc api_key: "k123" Authorization: Bearer abcdefgh12345 postgres://bob:pw@db/x AKIAABCDEFGHIJKLMNOP me@example.com');
  for (const s of ["hunter2", "abc ", "k123", "abcdefgh12345", "bob:pw", "AKIAABCD", "me@example.com"]) assert.ok(!out.includes(s), `${s} leaked: ${out}`);
});

test("finds failure patterns in the order they appear", () => {
  const names = extractSignals(log).map((s) => s.name);
  assert.equal(names[0], "Upstream error or timeout");
  assert.ok(names.includes("Out of memory"));
  assert.ok(names.includes("Crash or restart loop"));
  assert.ok(!names.includes("DNS failure"));
});

test("a long log is cut down but keeps the important line", () => {
  const long = [...Array(200).fill("INFO ok"), "ERROR No space left on device", ...Array(500).fill("INFO ok")].join("\n");
  const cut = selectLines(long, extractSignals(long));
  assert.ok(cut.split("\n").length <= 120);
  assert.ok(cut.includes("No space left on device"));
});

test("removes evidence that is not in the log", () => {
  const r = checkEvidence(
    {
      summary: "s",
      causes: [
        { cause: "invented", confidence: "high", evidence: ["FATAL: password expired for user app"] },
        { cause: "real", confidence: "low", evidence: ["Out of memory:   Killed process 4121", "made up line here"] },
      ],
    },
    log,
  );
  assert.deepEqual(r.causes.map((c) => c.cause), ["real"]);
  assert.equal(r.causes[0].evidence.length, 1);
  assert.deepEqual(r.unsupported, ["invented"]);
  assert.equal(r.summary, "");
});

test("survives a badly shaped model answer", () => {
  for (const bad of [null, {}, { causes: "x" }, { causes: [{}] }]) assert.deepEqual(checkEvidence(bad, log).causes, []);
});

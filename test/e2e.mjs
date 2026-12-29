// Runs against `npm run dev:mock`: Worker, Durable Object and Workflow are real, only the model is fake.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const base = process.env.BASE_URL ?? "http://localhost:8787";
const id = crypto.randomUUID();
const api = (method, body, session = id) =>
  fetch(`${base}/api/messages`, { method, headers: { "X-Session-Id": session, "Content-Type": "application/json" }, body: body && JSON.stringify(body) });
const history = async (s) => (await api("GET", undefined, s)).json();

assert.equal((await api("GET", undefined, "bad")).status, 400);
assert.equal((await api("POST", { text: " " })).status, 400);
assert.equal((await api("POST", { text: "x".repeat(60_001) })).status, 413);

await api("POST", { text: readFileSync(new URL("../samples/oom.log", import.meta.url), "utf8") });
let last;
for (let i = 0; i < 40; i++) {
  last = (await history()).at(-1);
  if (last.kind !== "pending") break;
  await new Promise((r) => setTimeout(r, 500));
}
assert.equal(last.kind, "report", JSON.stringify(last));
const report = JSON.parse(last.content);
assert.deepEqual(report.causes.map((c) => c.cause), ["Memory leak in payment-api"]);
assert.deepEqual(report.unsupported, ["Database password expired"]);
assert.ok(!(await history())[0].content.includes("demo-not-real"), "secret was stored");

await api("POST", { text: "What should I check first?" });
last = (await history()).at(-1);
assert.equal(last.content, "Mock reply. Messages received: 4", "memory: system + log note + report + question");

assert.deepEqual(await history(crypto.randomUUID()), [], "sessions are separate");
await api("DELETE");
assert.deepEqual(await history(), []);
console.log("end-to-end test passed");

export { ChatSession } from "./session.js";
export { InvestigationWorkflow } from "./workflow.js";

const MAX_CHARS = 60_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const json = (data, status = 200) => Response.json(data, { status, headers: { "Cache-Control": "no-store" } });

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (!pathname.startsWith("/api/")) return new Response("Not found", { status: 404 });

    // The session ID is random and private to the browser, like a key to the chat.
    const sessionId = request.headers.get("X-Session-Id") ?? "";
    if (!UUID.test(sessionId)) return json({ error: "Bad session ID." }, 400);
    const session = env.SESSIONS.get(env.SESSIONS.idFromName(sessionId));

    if (pathname === "/api/messages" && request.method === "GET") return json(await session.history());

    if (pathname === "/api/messages" && request.method === "POST") {
      const body = await request.json().catch(() => null);
      const text = typeof body?.text === "string" ? body.text.trim() : "";
      if (!text) return json({ error: "Type a message or paste a log." }, 400);
      if (text.length > MAX_CHARS) return json({ error: "That is too long. The limit is 60,000 characters." }, 413);
      const result = await session.send(sessionId, text);
      return json(result, result.error ? 429 : 200);
    }

    if (pathname === "/api/messages" && request.method === "DELETE") {
      await session.clear();
      return json({ ok: true });
    }
    return json({ error: "Not found." }, 404);
  },
};

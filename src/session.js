import { DurableObject } from "cloudflare:workers";
import { chat } from "./ai.js";
import { looksLikeLogs, redact } from "./logs.js";

const MAX_USER_MESSAGES = 40; // limits model use for each session
const MEMORY = 12; // messages sent back to the model

/** One Durable Object per chat session. Its SQLite storage is the app's memory. */
export class ChatSession extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      role TEXT NOT NULL,
      kind TEXT NOT NULL,
      content TEXT NOT NULL,
      investigation TEXT
    )`);
  }

  add(role, kind, content, investigation = null) {
    this.sql.exec("INSERT INTO messages (role, kind, content, investigation) VALUES (?, ?, ?, ?)", role, kind, content, investigation);
  }

  history() {
    return this.sql.exec("SELECT id, role, kind, content FROM messages ORDER BY id").toArray();
  }

  async send(sessionId, rawText) {
    const used = this.sql.exec("SELECT COUNT(*) AS n FROM messages WHERE role = 'user'").one().n;
    if (used >= MAX_USER_MESSAGES) return { error: "This session is full. Start a new one." };

    const text = redact(rawText);
    if (looksLikeLogs(text)) {
      const id = crypto.randomUUID();
      this.add("user", "log", text, id);
      this.add("assistant", "pending", "Investigating the log…", id);
      try {
        await this.env.INVESTIGATION.create({ id, params: { sessionId, log: text } });
      } catch (err) {
        console.error("could not start the workflow", err);
        await this.finish(id, "error", "The investigation could not start. Please try again.");
      }
      return { ok: true };
    }

    this.add("user", "text", text);
    try {
      this.add("assistant", "text", await chat(this.env.AI, this.memory()));
    } catch (err) {
      console.error("chat failed", err);
      this.add("assistant", "error", "The model did not answer. Please try again.");
    }
    return { ok: true };
  }

  /** Recent messages for the model. Raw logs are left out: the report already sums them up. */
  memory() {
    return this.sql
      .exec("SELECT role, kind, content FROM messages WHERE kind IN ('text', 'log', 'report') ORDER BY id DESC LIMIT ?", MEMORY)
      .toArray()
      .reverse()
      .map(({ role, kind, content }) => ({
        role,
        content: kind === "log" ? "[I pasted a log. The investigation report follows.]" : kind === "report" ? `Investigation report: ${content}` : content,
      }));
  }

  /** Called by the workflow. Safe to run twice, because workflow steps can be retried. */
  async finish(id, kind, content) {
    this.sql.exec("UPDATE messages SET kind = ?, content = ? WHERE investigation = ? AND role = 'assistant'", kind, content, id);
  }

  async clear() {
    this.sql.exec("DELETE FROM messages");
  }
}

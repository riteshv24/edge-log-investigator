import { WorkflowEntrypoint } from "cloudflare:workers";
import { rankCauses } from "./ai.js";
import { checkEvidence, extractSignals, selectLines } from "./logs.js";

/**
 * The investigation, as separate durable steps. Each result is saved, so if the
 * model call fails only that step is retried.
 */
export class InvestigationWorkflow extends WorkflowEntrypoint {
  async run(event, step) {
    const { sessionId, log } = event.payload;
    const session = this.env.SESSIONS.get(this.env.SESSIONS.idFromName(sessionId));

    try {
      const signals = await step.do("find known failure patterns", async () => extractSignals(log));

      const draft = await step.do(
        "ask the model to rank causes",
        { retries: { limit: 2, delay: "3 seconds", backoff: "exponential" }, timeout: "1 minute" },
        async () => rankCauses(this.env.AI, selectLines(log, signals), signals),
      );

      const report = await step.do("check every quote against the log", async () => ({
        signals: signals.map(({ name, count, firstLine }) => ({ name, count, firstLine })),
        ...checkEvidence(draft, log),
      }));

      await step.do("save the report", async () => {
        await session.finish(event.instanceId, "report", JSON.stringify(report));
      });
    } catch (err) {
      console.error("investigation failed", err);
      await step.do("save the failure", async () => {
        await session.finish(event.instanceId, "error", "The investigation failed. Please try again with a shorter log.");
      });
    }
  }
}

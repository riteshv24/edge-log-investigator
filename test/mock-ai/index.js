// Stand-in for Workers AI, used only by `npm run dev:mock`.
// It returns one cause with real evidence and one with an invented quote,
// so the test can prove that the invented one is removed.
import { WorkerEntrypoint } from "cloudflare:workers";

export default class MockAI extends WorkerEntrypoint {
  async run(_model, input) {
    if (input.response_format) {
      return {
        response: {
          summary: "The payment container ran out of memory and was killed.",
          causes: [
            { cause: "Database password expired", confidence: "high", evidence: ["FATAL: password expired for user app"], next_steps: ["Rotate it"] },
            { cause: "Memory leak in payment-api", confidence: "medium", evidence: ["Out of memory: Killed process 4121 (java)"], next_steps: ["Compare memory use with the limit"] },
          ],
        },
      };
    }
    return { response: `Mock reply. Messages received: ${input.messages.length}` };
  }
  fetch() {
    return new Response("mock");
  }
}

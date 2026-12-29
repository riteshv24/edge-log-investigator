# Edge Log Investigator

Paste a Linux or Kubernetes log into a chat and get the likely causes, each backed by lines quoted from your log. Then ask follow-up questions.

Models can invent evidence. This app checks every quote against the log, and removes any cause whose quotes are not really there.

## How it meets the assignment

| Requirement | What is used |
| --- | --- |
| LLM | Llama 3.3 70B on Workers AI (`src/ai.js`) |
| Workflow / coordination | Cloudflare Workflows, 4 durable steps (`src/workflow.js`) |
| User input | Chat page served by the Worker's static assets (`public/index.html`) |
| Memory or state | One Durable Object with SQLite for each session (`src/session.js`) |

## How it works

1. The Worker checks the request and passes it to the session's Durable Object.
2. The Durable Object hides common secrets (passwords, tokens, keys, emails) before anything is stored or sent to the model.
3. A question goes straight to the model, with recent messages as memory.
4. A log starts a Workflow:
   1. Fixed rules find known failure patterns, such as OOM kills, DNS errors and full disks.
   2. The model ranks up to three causes and must quote the log for each.
   3. Every quote is checked against the log.
   4. The report is saved in the session, and the page shows it.

If the model call fails, the Workflow retries only that step.

## Run it

You need Node.js 22 or later and a Cloudflare account.

```sh
npm install
npx wrangler login
npm run dev      # local app; model calls use your Cloudflare account
npm run deploy   # publishes to workers.dev
```

## Test it

```sh
npm test             # unit tests
npm run dev:mock     # the app with a fake model, no account needed
npm run test:e2e     # in a second terminal, while dev:mock runs
```

The end-to-end test makes the fake model invent a quote, and checks that the app removes it.

## Limits

- Hiding secrets is pattern-based and can miss some. Do not paste sensitive logs.
- The quote check proves that a line exists. It does not prove that the conclusion is right.
- There is no login. Each session is limited to 40 messages, but a public deployment should also have rate limiting.

## AI assistance

Built with Claude. See [PROMPTS.md](PROMPTS.md) for the prompt history.

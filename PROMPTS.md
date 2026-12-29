# Prompt history

This project was built with Claude (Claude Opus 5.6) on December 29, 2026.

## Prompt 1

> Optional Assignment: Please share GitHub repo URL for the project here
> We plan to fast track candidates who complete an assignment to build a type of AI-powered application on Cloudflare. An AI-powered application should include the following components:
>
> * LLM (recommend using Llama 3.3 on Workers AI), or an external LLM of your choice
> * Workflow / coordination (recommend using Workflows, Workers or Durable Objects)
> * User input via chat or voice (recommend using Pages or Realtime)
> * Memory or state
>
> Find additional documentation here.
> Note: AI-assisted coding is encouraged, but you have to submit prompt history.

From this prompt, Claude chose the idea (a log investigator, based on my earlier work on log troubleshooting) and wrote the first version of the code, tests and README.

## Prompts used inside the app

The two system prompts sent to Llama 3.3 are in [`src/ai.js`](src/ai.js).

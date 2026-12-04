# AIS-phase3-automations

AIS+ Skool Claude Phase 3 Automations

## Environment variables

Secrets live in `.env`, which git ignores. `.env.example` lists the names and is safe to commit.

1. Create your file: `cp .env.example .env` (skip if `.env` exists).
2. Fill in the values below.
3. Run `npm run dev`, then run the `check-env` task from the Trigger.dev test page. It lists which variables are set and never prints values.

### Using a variable in a task

```ts
import { requireEnv } from "../lib/env";

// inside run()
const apiKey = requireEnv("ANTHROPIC_API_KEY");
```

To add a variable, add its name to `ENV_NAMES` in `src/lib/env.ts` and to `.env.example`.

### Google Sheet

`GOOGLE_SHEET_ID` is the part of the sheet URL between `/d/` and `/edit`. The `research-digest` task writes to the first tab, `Sheet1`, and adds the header row itself if the tab is empty.

### Deployed tasks

`.env` only covers local runs. Before the first deploy, add the same variables in the Trigger.dev dashboard under Environment Variables for Prod.

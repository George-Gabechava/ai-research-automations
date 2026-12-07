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

### Business report (n8n to Google Drive)

The `business-report` task turns an n8n form submission into a `.docx` report in a Google Drive folder. n8n POSTs to a Trigger.dev hosted webhook endpoint, `n8n-business-report`.

Payload, all 4 fields required:

```json
{ "companyName": "Acme", "industry": "Logistics", "mainChallenge": "...", "goal": "..." }
```

Setup:

1. In Google Cloud, enable the Google Drive API for the OAuth client behind `GOOGLE_CLIENT_ID`.
2. On the OAuth consent screen, add the scope `https://www.googleapis.com/auth/drive.file`. Set Publishing status to Production. In Testing, refresh tokens expire after 7 days.
3. In the OAuth Playground (gear icon > "Use your own OAuth credentials"), authorize that scope and exchange the code for tokens. Put the refresh token in `GOOGLE_DRIVE_REFRESH_TOKEN`.
4. Run `npm run dev`, then run the `setup-drive-folder` task. Put the returned id in `GOOGLE_DRIVE_FOLDER_ID` and restart dev. The app must create the folder itself, because `drive.file` can't see folders made by hand.
5. On the Webhooks page, open `n8n-business-report`, copy the Webhook URL, and generate a secret.
6. In n8n, create a Header Auth credential named `x-report-secret` with the secret as its value. Add an HTTP Request node after the Form Trigger: POST, the Webhook URL, that credential, and a JSON body mapping the form fields to the 4 keys above.

Dev and Prod endpoints have different URLs and secrets. Update n8n when you switch.

### Deployed tasks

`.env` only covers local runs. Before the first deploy, add the same variables in the Trigger.dev dashboard under Environment Variables for Prod.

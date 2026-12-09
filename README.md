# AI Research & Report Automations

[![Deploy](https://github.com/George-Gabechava/ai-research-automations/actions/workflows/deploy.yml/badge.svg)](https://github.com/George-Gabechava/ai-research-automations/actions/workflows/deploy.yml)

Background jobs built on [Trigger.dev](https://trigger.dev) v4. They automate 2 manual tasks:

1. **Research digest:** searches the web with Firecrawl, summarizes the results with Claude, and logs them to a Google Sheet 4 times a week.
2. **Business report:** turns a form submission from n8n into a Word report in a Google Drive folder.

## How it works

1. **Research digest:** Schedule (Sun, Mon, Wed, Sat) → Firecrawl search and scrape → Claude summary → new row in Google Sheet
2. **Business report:** n8n form → webhook with secret → Trigger.dev task → Claude writes report → `.docx` in Google Drive

## Example output

**Research digest:** 1 row in the Google Sheet. Each run adds a summary, its sources, a status, and key findings.

![A research digest row in Google Sheets](docs/images/research-sheet.png)

**Business report:** the report for this test submission (inputs shortened):

| Field           | Value                                                                                                       |
| --------------- | ----------------------------------------------------------------------------------------------------------- |
| `companyName`   | ACME Software Corp.                                                                                         |
| `industry`      | Software                                                                                                    |
| `mainChallenge` | Our engineers write solid code but work in silos. Projects stall between engineering, operations and sales. |
| `goal`          | Hire George Gabechava, a full-stack developer who builds AI automations and works across teams.             |

<img src="docs/images/acme-report.png" alt="Generated business report for ACME Software Corp." width="600">

## Tasks

| Task                 | Trigger                                 | What it does                                                                               |
| -------------------- | --------------------------------------- | ------------------------------------------------------------------------------------------ |
| `research-digest`    | Schedule: Sun, Mon, Wed, Sat at 4 AM ET | Searches the web with Firecrawl, summarizes with Claude, and adds a row to a Google Sheet. |
| `business-report`    | Webhook from n8n                        | Turns a form submission into a `.docx` report in a Google Drive folder.                    |
| `setup-drive-folder` | Manual, run once                        | Creates the Drive folder that `business-report` writes to.                                 |
| `check-env`          | Manual                                  | Lists which environment variables are set. It never prints values.                         |
| `hello-world`        | Manual                                  | Sample task.                                                                               |

## Requirements

1. Node 24
2. Trigger.dev account
3. Anthropic API key (Claude), for both tasks
4. Firecrawl API key, for the research digest
5. Google Cloud OAuth client with Sheets and Drive access
6. n8n instance with a form, for the business report

See [External setup](#external-setup) for the Google, n8n and deploy steps.

## Quick start

1. `npm install`
2. Create `.env` in the project root. Add every name from `ENV_NAMES` in [src/lib/env.ts](src/lib/env.ts).
3. `npm run dev`
4. In the Trigger.dev dashboard, run `check-env` to confirm all variables are set.

## Customize the research digest

**Topics:** set `RESEARCH_TOPICS` in `.env` and in the Trigger.dev dashboard for Prod. It's JSON keyed by weekday (0 = Sun to 6 = Sat). `kind` is `research` or `tech`. Example:

```
RESEARCH_TOPICS={"1":{"name":"AI automation news","kind":"tech","query":"new AI automation tools for small businesses"}}
```

**Schedule:** edit the `cron` property in [src/trigger/research-digest.ts](src/trigger/research-digest.ts). It runs at 4 AM ET on Sun, Mon, Wed and Sat (`0 4 * * 0,1,3,6`). Pushing to `main` deploys the change.

Keep the 2 in sync. A topic only runs if its weekday is in the schedule. A scheduled day with no topic uses Monday's topic.

## Scripts

| Script              | What it does                                              |
| ------------------- | --------------------------------------------------------- |
| `npm run dev`       | Runs tasks locally and registers them with the dashboard. |
| `npm run typecheck` | Checks types without building.                            |
| `npm run deploy`    | Deploys to prod by hand.                                  |

## Deploy

Every push to `main` deploys to prod through [.github/workflows/deploy.yml](.github/workflows/deploy.yml).

`.env` only covers local runs. Add the same variables in the Trigger.dev dashboard under Environment Variables for Prod.

## External setup

1. **Google OAuth:** create an OAuth client and get refresh tokens from the OAuth Playground.
   - Sheets uses `GOOGLE_REFRESH_TOKEN`.
   - Drive uses the `drive.file` scope and `GOOGLE_DRIVE_REFRESH_TOKEN`.
   - Set the consent screen to Production. In Testing, tokens expire after 7 days.
2. **Google Sheet:** `GOOGLE_SHEET_ID` is the part of the URL between `/d/` and `/edit`. The task writes the header row itself.
3. **Drive folder:** run `setup-drive-folder` and put the returned id in `GOOGLE_DRIVE_FOLDER_ID`. The app must create the folder itself, because `drive.file` can't see folders made by hand.
4. **n8n webhook:** in the Trigger.dev Webhooks page, copy the `n8n-business-report` URL and generate a secret. In n8n, POST JSON to that URL with an `x-report-secret` header. The body needs 4 fields: `companyName`, `industry`, `mainChallenge`, `goal`. Dev and Prod have different URLs and secrets.
5. **Auto deploy:** the GitHub workflow uses [Trusted publishing](https://trigger.dev/docs/deployment/trusted-publishing), so GitHub stores no Trigger.dev key. In the Trigger.dev dashboard, select Production, then open Security → Trusted publishing. Enter the GitHub owner and repository and save. Then click Enable, choose a scope (for example, the `main` branch), and save.

## Retries

Every task retries 3 times, at about 30s, 60s and 120s with jitter. `setup-drive-folder` never retries. See [trigger.config.ts](trigger.config.ts).

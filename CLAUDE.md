# CLAUDE.md

AIS+ Skool Claude Phase 3 Automations. Background jobs and automations built on Trigger.dev v4.

## Setup

- Trigger.dev project: "Phase 3 Automations" (`proj_svrsfuustwhxcxzquggt`), org `george-gabechava-6182`.
- Node 24, npm, TypeScript, ESM.
- CLI auth lives in `~/.config/trigger` (profile `default`). Never commit keys.
- `.env` holds secrets and is gitignored. `ENV_NAMES` in `src/lib/env.ts` lists the names.

## Layout

- `trigger.config.ts`: project ref, runtime, retries, task dirs.
- `src/trigger/`: every task. Each task is a named export with a unique `id`.
- `.claude/skills/`: Trigger.dev agent skills, version-matched to SDK 4.8.5.
- `.mcp.json`: Trigger.dev MCP server, restricted to the dev environment.

## Commands

- `npm run dev`: run tasks locally and register them with the dashboard.
- `npm run typecheck`: TypeScript check, no emit.
- `npm run deploy`: deploy to prod. Only when George asks.

## Rules

- Keep `trigger.dev`, `@trigger.dev/sdk`, and `@trigger.dev/build` on the same version.
- Import from `@trigger.dev/sdk`, never `@trigger.dev/sdk/v3`.
- Voice for docs and commits: no em dashes, numerals for counts, active voice.

<!-- TRIGGER.DEV SKILLS START -->
## Trigger.dev agent skills

This project has Trigger.dev agent skills installed in `.claude/skills/`. Before writing or changing Trigger.dev code (background tasks, scheduled tasks, realtime, or chat.agent AI agents), load the most relevant skill: `trigger-authoring-tasks`, `trigger-getting-started`, `trigger-cost-savings`.
<!-- TRIGGER.DEV SKILLS END -->

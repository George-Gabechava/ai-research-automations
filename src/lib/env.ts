// 1 list of every variable the tasks use. A typo in a name fails the typecheck.
export const ENV_NAMES = [
  "ANTHROPIC_API_KEY",
  "FIRECRAWL_API_KEY",
  "GOOGLE_CLIENT_ID",
  "GOOGLE_CLIENT_SECRET",
  "GOOGLE_REFRESH_TOKEN",
  "GOOGLE_SHEET_ID",
  "GOOGLE_DRIVE_REFRESH_TOKEN",
  "GOOGLE_DRIVE_FOLDER_ID",
  "RESEARCH_TOPICS",
] as const;

export type EnvName = (typeof ENV_NAMES)[number];

export function hasEnv(name: EnvName): boolean {
  return Boolean(process.env[name]?.trim());
}

// Call this inside a task's run function, not at the top of a file.
// Trigger.dev imports task files while building, when secrets may not exist.
export function requireEnv(name: EnvName): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(
      `Missing environment variable ${name}. Local: add it to .env. Deployed: add it in the Trigger.dev dashboard.`,
    );
  }
  return value;
}

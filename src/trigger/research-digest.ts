import { AbortTaskRunError, logger, schedules } from "@trigger.dev/sdk";
import { requireEnv } from "../lib/env";
import { isPermanentError, step } from "../lib/step";
import { makeFirecrawl, scrapeMany, searchNew } from "../lib/firecrawl";
import {
  appendRow,
  makeSheets,
  readState,
  writeHeader,
  type Sheets,
} from "../lib/sheets";
import { checkClaudeCredit, MODEL, synthesize } from "../lib/synthesize";
import { parseTopics, type Topic } from "../lib/topics";

const TIMEZONE = "America/New_York";
const MAX_ATTEMPTS = 4;

// 1 topic per run day, read from RESEARCH_TOPICS (see src/lib/topics.ts).
// Keys are weekdays: 0 = Sun, 1 = Mon, 3 = Wed, 6 = Sat.
const FALLBACK_DAY = 1;

const WEEKDAYS: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

// Weekday of the scheduled time in New York, not in the server's timezone.
function weekdayIn(date: Date, timeZone: string): number {
  const short = new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "short",
  }).format(date);
  return WEEKDAYS[short] ?? FALLBACK_DAY;
}

function dateIn(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone }).format(date); // YYYY-MM-DD
}

export const researchDigest = schedules.task({
  id: "research-digest",
  // 4 AM plus Trigger.dev's 60-minute default window, so each run finishes by about 5 AM.
  // Adding a day? Also add its topic to RESEARCH_TOPICS (.env and Prod dashboard).
  // Keys are weekdays: 0 = Sun, 1 = Mon, 3 = Wed, 6 = Sat.
  cron: { pattern: "0 4 * * 0,1,3,6", timezone: TIMEZONE },
  maxDuration: 600,
  run: async (payload, { ctx }) => {
    const runId = ctx.run.id;
    // Cron runs pass a Date. Manual test triggers can pass an ISO string. Normalize both.
    const scheduledAt = new Date(payload.timestamp);
    if (Number.isNaN(scheduledAt.getTime())) {
      throw new AbortTaskRunError(
        `Bad payload.timestamp: ${String(payload.timestamp)}`,
      );
    }
    const runDate = dateIn(scheduledAt, TIMEZONE);
    const attempt = ctx.attempt.number;
    logger.log("Run started", {
      runId,
      runDate,
      attempt,
      scheduledFor: scheduledAt.toISOString(),
    });

    // Step 1: secrets. Missing ones never fix themselves, so skip retries.
    let env: Record<
      | "anthropic"
      | "firecrawl"
      | "clientId"
      | "clientSecret"
      | "refreshToken"
      | "sheetId",
      string
    >;
    let topics: Record<number, Topic>;
    try {
      env = {
        anthropic: requireEnv("ANTHROPIC_API_KEY"),
        firecrawl: requireEnv("FIRECRAWL_API_KEY"),
        clientId: requireEnv("GOOGLE_CLIENT_ID"),
        clientSecret: requireEnv("GOOGLE_CLIENT_SECRET"),
        refreshToken: requireEnv("GOOGLE_REFRESH_TOKEN"),
        sheetId: requireEnv("GOOGLE_SHEET_ID"),
      };
      topics = parseTopics(requireEnv("RESEARCH_TOPICS"));
    } catch (err) {
      logger.error("env: failed", { error: String(err) });
      throw new AbortTaskRunError(String(err));
    }
    const sheet = makeSheets(env);

    // Step 2: pick today's topic.
    const day = weekdayIn(scheduledAt, TIMEZONE);
    const fallback = topics[FALLBACK_DAY] ?? Object.values(topics)[0]!;
    const topic = topics[day] ?? fallback;
    if (!topics[day])
      logger.warn("pickTopic: no topic for this weekday, using fallback", {
        day,
        fallback: fallback.name,
      });
    logger.log("pickTopic: done", {
      day,
      topic: topic.name,
      kind: topic.kind,
      query: topic.query,
    });

    try {
      // Step 3: read the sheet once. Gives header state, seen URLs, and past run IDs.
      const state = await step("readSheet", () => readState(sheet, topic.name));
      logger.log("readSheet: state", {
        rows: state.rowCount,
        seenUrlsForTopic: state.seenUrls.size,
        hasHeader: state.hasHeader,
      });
      if (state.runIds.has(runId)) {
        logger.warn(
          "A row for this run already exists, skipping (earlier attempt wrote it)",
          { runId },
        );
        return { status: "ALREADY_WRITTEN", topic: topic.name };
      }
      if (state.isEmpty) {
        await step("writeHeader", () => writeHeader(sheet));
      } else if (!state.hasHeader) {
        logger.warn(
          "Row 1 is not the expected header. Appending anyway, check the sheet.",
        );
      }

      // Step 4: confirm Claude can be paid for before spending Firecrawl credits.
      const preflight = await step("preflight", () =>
        checkClaudeCredit(env.anthropic),
      );
      logger.log("preflight: Claude account OK", preflight);

      // Step 5: search and scrape.
      const fc = makeFirecrawl(env.firecrawl);
      const search = await step("search", () =>
        searchNew(fc, topic.query, state.seenUrls),
      );
      logger.log("search: results", {
        found: search.found,
        fresh: search.fresh.length,
        urls: search.fresh.map((r) => r.url),
      });

      // 0 results for a broad query means the search itself glitched. Throw so the run retries.
      // Results that were all seen before is a real "nothing new" week.
      if (search.found === 0) {
        throw Object.assign(new Error("Search returned 0 results"), {
          step: "search",
        });
      }
      if (search.fresh.length === 0) {
        await step("write", () =>
          appendRow(sheet, {
            Date: runDate,
            Topic: topic.name,
            Status: "NO_NEW_SOURCES",
            "Run ID": runId,
          }),
        );
        return { status: "NO_NEW_SOURCES", topic: topic.name };
      }

      const scraped = await step("scrape", () => scrapeMany(fc, search.fresh));
      logger.log("scrape: results", {
        pages: scraped.pages.map((p) => ({
          url: p.url,
          chars: p.markdown.length,
        })),
        failed: scraped.failed,
      });
      if (scraped.pages.length === 0) {
        throw new Error(`All ${scraped.failed.length} scrapes failed`);
      }

      // Step 6: synthesize with Claude.
      const { digest, usage } = await step("synthesize", () =>
        synthesize(env.anthropic, topic.name, topic.kind, scraped.pages),
      );
      logger.log("synthesize: results", {
        model: MODEL,
        inputTokens: usage.input_tokens,
        outputTokens: usage.output_tokens,
        findings: digest.keyFindings.length,
        sources: digest.sources.length,
      });

      // Step 7: write the row. Sources hold every scraped URL so dedupe works next week,
      // even for pages Claude chose not to cite.
      const sources = [
        ...new Set([...digest.sources, ...scraped.pages.map((p) => p.url)]),
      ];
      await step("write", () =>
        appendRow(sheet, {
          Date: runDate,
          Topic: topic.name,
          "Key findings": digest.keyFindings.map((f) => `• ${f}`).join("\n"),
          Sources: sources.join("\n"),
          Status: scraped.failed.length
            ? `OK (${scraped.failed.length} scrape failed)`
            : "OK",
          "Run ID": runId,
          Summary: digest.summary,
        }),
      );
      logger.log("Run finished", { status: "OK", topic: topic.name });
      return {
        status: "OK",
        topic: topic.name,
        findings: digest.keyFindings.length,
      };
    } catch (err) {
      const failedStep = (err as { step?: string }).step ?? "unknown";
      const permanent = isPermanentError(err);
      // A manual trigger can override the attempt limit, so read the real one from ctx.
      const maxAttempts = ctx.run.maxAttempts ?? MAX_ATTEMPTS;
      const lastAttempt = permanent || attempt >= maxAttempts;
      logger.error("Run failed", {
        failedStep,
        permanent,
        attempt,
        maxAttempts,
        lastAttempt,
        error: String(err),
      });

      // Write the ERROR row only once, on the final attempt, so retries don't spam the sheet.
      if (lastAttempt)
        await writeErrorRow(sheet, runDate, topic.name, failedStep, err, runId);

      // Rethrow so the run shows as failed and the alert fires.
      if (permanent)
        throw new AbortTaskRunError(
          `Permanent error in ${failedStep}: ${String(err)}`,
        );
      throw err;
    }
  },
});

// Best effort. If Sheets itself is the problem this fails too, and we only log it.
async function writeErrorRow(
  sheet: Sheets,
  runDate: string,
  topic: string,
  failedStep: string,
  err: unknown,
  runId: string,
) {
  try {
    const message = String((err as Error)?.message ?? err).slice(0, 500);
    await appendRow(sheet, {
      Date: runDate,
      Topic: topic,
      Status: "ERROR",
      "Run ID": runId,
      Summary: `${failedStep}: ${message}`,
    });
    logger.log("Error row written");
  } catch (writeErr) {
    logger.error("Could not write error row", { error: String(writeErr) });
  }
}

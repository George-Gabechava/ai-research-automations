import {
  AbortTaskRunError,
  logger,
  metadata,
  webhook,
  webhooks,
} from "@trigger.dev/sdk";
import { requireEnv } from "../lib/env";
import {
  findByRunId,
  getFolder,
  makeDrive,
  uploadDocx,
} from "../lib/google-drive";
import { REPORT_MODEL, writeReportContent } from "../lib/report-content";
import { buildReport, ReportInput, reportFileName } from "../lib/report-docx";
import { isPermanentError, step } from "../lib/step";

const TIMEZONE = "America/New_York";
const MAX_ATTEMPTS = 4;

// The hosted URL n8n posts to. Trigger.dev rejects any request whose
// x-report-secret header doesn't match the endpoint's secret, so no run starts for it.
export const n8nBusinessReport = webhooks.endpoint.define({
  id: "n8n-business-report",
  description:
    "n8n form submissions that become a .docx business report in Google Drive.",
  source: webhooks.custom<unknown>(
    {
      scheme: "shared-secret",
      placement: "header",
      fieldName: "x-report-secret",
    },
    {
      setupPrompt:
        "In n8n, add an HTTP Request node after the Form Trigger. POST JSON with companyName, industry, mainChallenge and goal to this URL, and send the secret in an x-report-secret header using a Header Auth credential.",
    },
  ),
});

// Drive answers 400 for a bad request and 404 for a folder this token can't see. Neither fixes itself.
function isPermanentDriveError(err: unknown): boolean {
  if (isPermanentError(err)) return true;
  const e = err as {
    status?: number;
    code?: number | string;
    response?: { status?: number };
  };
  const status =
    e?.status ??
    e?.response?.status ??
    (typeof e?.code === "number" ? e.code : undefined);
  return status === 400 || status === 404;
}

export const businessReport = webhook({
  id: "business-report",
  endpoint: n8nBusinessReport,
  // Claude takes roughly 20 to 60 seconds. 5 minutes leaves room for a retry inside the SDK.
  maxDuration: 300,
  onEvent: async ({ event, endpoint, ctx }) => {
    const runId = ctx.run.id;
    const attempt = ctx.attempt.number;
    logger.log("Run started", {
      runId,
      attempt,
      endpoint: endpoint?.declaredId ?? endpoint?.id,
    });

    // Step 1: validate. Bad input never fixes itself, so skip retries.
    // Logs which fields failed and why, not the submitted text.
    const parsed = ReportInput.safeParse(event);
    if (!parsed.success) {
      const issues = parsed.error.issues.map((i) => ({
        field: i.path.join(".") || "(body)",
        problem: i.message,
      }));
      logger.error("validate: failed", { issues });
      throw new AbortTaskRunError(
        `Invalid payload: ${issues.map((i) => `${i.field} ${i.problem}`).join("; ")}`,
      );
    }
    const input = parsed.data;
    logger.log("validate: done", {
      companyName: input.companyName,
      chars: {
        industry: input.industry.length,
        mainChallenge: input.mainChallenge.length,
        goal: input.goal.length,
      },
    });

    // Step 2: secrets. Missing ones never fix themselves either.
    let env: Record<
      "anthropic" | "clientId" | "clientSecret" | "refreshToken" | "folderId",
      string
    >;
    try {
      env = {
        anthropic: requireEnv("ANTHROPIC_API_KEY"),
        clientId: requireEnv("GOOGLE_CLIENT_ID"),
        clientSecret: requireEnv("GOOGLE_CLIENT_SECRET"),
        refreshToken: requireEnv("GOOGLE_DRIVE_REFRESH_TOKEN"),
        folderId: requireEnv("GOOGLE_DRIVE_FOLDER_ID"),
      };
    } catch (err) {
      logger.error("env: failed", { error: String(err) });
      throw new AbortTaskRunError(String(err));
    }
    const drive = makeDrive(env);
    const date = new Intl.DateTimeFormat("en-CA", {
      timeZone: TIMEZONE,
    }).format(new Date()); // YYYY-MM-DD

    try {
      // Step 3: confirm the folder is reachable before doing any work.
      const folder = await step("checkFolder", () =>
        getFolder(drive, env.folderId),
      );
      logger.log("checkFolder: ok", { folder: folder.name });

      // Step 4: a retry after a successful upload must not create a 2nd file.
      const existing = await step("checkExisting", () =>
        findByRunId(drive, env.folderId, runId),
      );
      if (existing) {
        logger.warn(
          "An earlier attempt already uploaded this report, skipping",
          {
            fileId: existing.id,
            name: existing.name,
          },
        );
        metadata
          .set("status", "ALREADY_UPLOADED")
          .set("fileId", existing.id ?? "")
          .set("link", existing.webViewLink ?? "");
        return;
      }

      // Step 5: Claude writes the summary, recommendations and next steps.
      const { content, usage, model } = await step("writeContent", () =>
        writeReportContent(env.anthropic, input),
      );
      logger.log("writeContent: results", {
        requested: REPORT_MODEL,
        servedBy: model,
        inputTokens: usage.input_tokens,
        outputTokens: usage.output_tokens,
        recommendations: content.recommendations.length,
        nextSteps: content.nextSteps.length,
      });

      // Step 6: build the .docx in memory.
      const buffer = await step("buildDocx", () =>
        buildReport(input, content, date),
      );
      logger.log("buildDocx: size", { bytes: buffer.length });

      // Step 7: upload.
      const name = reportFileName(input.companyName, date);
      const file = await step("upload", () =>
        uploadDocx(drive, env.folderId, name, buffer, runId),
      );
      logger.log("Run finished", {
        status: "OK",
        fileId: file.id,
        name: file.name,
        link: file.webViewLink,
      });
      // onEvent can't return a value, so the link goes in run metadata where the dashboard shows it.
      metadata
        .set("status", "OK")
        .set("fileId", file.id)
        .set("link", file.webViewLink);
    } catch (err) {
      const failedStep = (err as { step?: string }).step ?? "unknown";
      const permanent =
        err instanceof AbortTaskRunError || isPermanentDriveError(err);
      const maxAttempts = ctx.run.maxAttempts ?? MAX_ATTEMPTS;
      logger.error("Run failed", {
        failedStep,
        permanent,
        attempt,
        maxAttempts,
        lastAttempt: permanent || attempt >= maxAttempts,
        error: String(err),
      });
      // Rethrow so the run shows as failed. Permanent errors skip the remaining retries.
      if (permanent)
        throw new AbortTaskRunError(
          `Permanent error in ${failedStep}: ${String(err)}`,
        );
      throw err;
    }
  },
});

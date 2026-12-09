import Anthropic from "@anthropic-ai/sdk";
import { logger } from "@trigger.dev/sdk";

// Errors that fail the same way on every retry: bad keys, expired Google tokens,
// and rejected requests (400s, including "credit balance too low").
export function isPermanentError(err: unknown): boolean {
  if (
    err instanceof Anthropic.AuthenticationError ||
    err instanceof Anthropic.PermissionDeniedError ||
    err instanceof Anthropic.BadRequestError
  ) {
    return true;
  }
  const e = err as {
    status?: number;
    code?: number | string;
    response?: { status?: number };
  };
  const status =
    e?.status ??
    e?.response?.status ??
    (typeof e?.code === "number" ? e.code : undefined);
  if (status === 401 || status === 403) return true;
  return String((err as Error)?.message ?? err).includes("invalid_grant");
}

// Runs 1 named step with start and end logs, so a failed run shows exactly where it stopped.
export async function step<T>(name: string, fn: () => Promise<T>): Promise<T> {
  const start = Date.now();
  logger.log(`${name}: start`);
  try {
    const result = await fn();
    logger.log(`${name}: done`, { ms: Date.now() - start });
    return result;
  } catch (err) {
    logger.error(`${name}: failed`, {
      ms: Date.now() - start,
      error: String(err),
    });
    throw Object.assign(err instanceof Error ? err : new Error(String(err)), {
      step: name,
    });
  }
}

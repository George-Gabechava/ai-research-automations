import { logger, task } from "@trigger.dev/sdk";
import { ENV_NAMES, hasEnv } from "../lib/env";

// Reports which variables are set. It never returns or logs the values.
export const checkEnvTask = task({
  id: "check-env",
  maxDuration: 60,
  run: async () => {
    const missing = ENV_NAMES.filter((name) => !hasEnv(name));
    const set = ENV_NAMES.filter((name) => hasEnv(name));
    logger.log("Environment check", { set, missing });
    return { ok: missing.length === 0, set, missing };
  },
});

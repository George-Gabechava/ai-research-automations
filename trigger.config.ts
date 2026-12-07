import { defineConfig } from "@trigger.dev/sdk";

export default defineConfig({
  project: "proj_svrsfuustwhxcxzquggt",
  runtime: "node-24",
  logLevel: "log",
  // The max compute seconds a task is allowed to run. If the task run exceeds this duration, it will be stopped.
  // You can override this on an individual task.
  // See https://trigger.dev/docs/runs/max-duration
  maxDuration: 3600,
  retries: {
    enabledInDev: true,
    default: {
      maxAttempts: 4,
      minTimeoutInMs: 30_000,
      maxTimeoutInMs: 120_000,
      factor: 2,
      randomize: true,
    },
  },
  dirs: ["./src/trigger"],
});

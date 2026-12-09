import { AbortTaskRunError, logger, task } from "@trigger.dev/sdk";
import { requireEnv } from "../lib/env";
import { createFolder, makeDrive } from "../lib/google-drive";

// Run once. The drive.file scope only sees files this app created, so the app has to
// make the reports folder itself. A folder made by hand in Drive would return 404.
// Paste the returned id into GOOGLE_DRIVE_FOLDER_ID.
export const setupDriveFolder = task({
  id: "setup-drive-folder",
  maxDuration: 60,
  retry: { maxAttempts: 1 },
  run: async (payload: { name?: string }) => {
    let drive;
    try {
      drive = makeDrive({
        clientId: requireEnv("GOOGLE_CLIENT_ID"),
        clientSecret: requireEnv("GOOGLE_CLIENT_SECRET"),
        refreshToken: requireEnv("GOOGLE_DRIVE_REFRESH_TOKEN"),
      });
    } catch (err) {
      throw new AbortTaskRunError(String(err));
    }
    const name = payload?.name?.trim() || "Business Reports";
    logger.log("createFolder: start", { name });
    const folder = await createFolder(drive, name);
    logger.log("createFolder: done", folder);
    return {
      ...folder,
      next: "Set GOOGLE_DRIVE_FOLDER_ID to this id, then restart npm run dev.",
    };
  },
});

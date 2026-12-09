import { Readable } from "node:stream";
import { auth, drive } from "@googleapis/drive";

export const DOCX_MIME =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const FOLDER_MIME = "application/vnd.google-apps.folder";

export type DriveCreds = {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
};

// Same OAuth client as Sheets, but its own refresh token with the drive.file scope.
// drive.file only sees files this app created, so it can't touch anything else in the Drive.
export function makeDrive(c: DriveCreds) {
  const oauth = new auth.OAuth2(c.clientId, c.clientSecret);
  oauth.setCredentials({ refresh_token: c.refreshToken });
  return drive({ version: "v3", auth: oauth });
}
export type Drive = ReturnType<typeof makeDrive>;

// Finds a file an earlier attempt of the same run already uploaded.
// Every upload is tagged with appProperties.runId, which Drive can search on.
export async function findByRunId(d: Drive, folderId: string, runId: string) {
  const res = await d.files.list({
    q: `'${folderId}' in parents and appProperties has { key='runId' and value='${runId}' } and trashed=false`,
    fields: "files(id, name, webViewLink)",
    pageSize: 1,
  });
  return res.data.files?.[0];
}

export async function uploadDocx(
  d: Drive,
  folderId: string,
  name: string,
  body: Buffer,
  runId: string,
) {
  const res = await d.files.create({
    requestBody: {
      name,
      parents: [folderId],
      mimeType: DOCX_MIME,
      appProperties: { runId },
    },
    media: { mimeType: DOCX_MIME, body: Readable.from(body) },
    fields: "id, name, webViewLink",
  });
  return {
    id: res.data.id!,
    name: res.data.name!,
    webViewLink: res.data.webViewLink ?? "",
  };
}

export async function createFolder(d: Drive, name: string) {
  const res = await d.files.create({
    requestBody: { name, mimeType: FOLDER_MIME },
    fields: "id, name, webViewLink",
  });
  return {
    id: res.data.id!,
    name: res.data.name!,
    webViewLink: res.data.webViewLink ?? "",
  };
}

// Checks the folder exists and this token can see it. Gives a clear error before building the doc.
export async function getFolder(d: Drive, folderId: string) {
  const res = await d.files.get({
    fileId: folderId,
    fields: "id, name, mimeType, trashed",
  });
  if (res.data.mimeType !== FOLDER_MIME)
    throw new Error(`${folderId} is not a folder`);
  if (res.data.trashed)
    throw new Error(`Folder ${res.data.name} is in the trash`);
  return { id: res.data.id!, name: res.data.name! };
}

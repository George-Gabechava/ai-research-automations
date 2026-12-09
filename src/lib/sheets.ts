import { auth, sheets } from "@googleapis/sheets";

export const TAB = "Sheet1";
// Key findings is last so its long text can spill into the empty cells to its right.
export const HEADER = [
  "Date",
  "Topic",
  "Summary",
  "Sources",
  "Status",
  "Run ID",
  "Key findings",
] as const;
export type Row = Partial<Record<(typeof HEADER)[number], string>>;

// Column positions, 0-based, derived from HEADER so a reorder only means editing HEADER.
const COL = {
  topic: HEADER.indexOf("Topic"),
  sources: HEADER.indexOf("Sources"),
  runId: HEADER.indexOf("Run ID"),
};

export type SheetCreds = {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  sheetId: string;
};

export function makeSheets(c: SheetCreds) {
  const oauth = new auth.OAuth2(c.clientId, c.clientSecret);
  oauth.setCredentials({ refresh_token: c.refreshToken });
  return { api: sheets({ version: "v4", auth: oauth }), sheetId: c.sheetId };
}
export type Sheets = ReturnType<typeof makeSheets>;

// 1 read of the whole tab gives everything the run needs:
// whether a header exists, which URLs this topic already used, and past run IDs.
export async function readState(s: Sheets, topic: string) {
  const res = await s.api.spreadsheets.values.get({
    spreadsheetId: s.sheetId,
    range: `${TAB}!A:G`,
  });
  const rows = (res.data.values ?? []) as string[][];
  const hasHeader = rows[0]?.[0] === HEADER[0];
  const body = hasHeader ? rows.slice(1) : rows;

  const seenUrls = new Set<string>();
  const runIds = new Set<string>();
  for (const row of body) {
    if (row[COL.runId]) runIds.add(row[COL.runId]!);
    if (row[COL.topic] !== topic) continue;
    for (const url of (row[COL.sources] ?? "").split("\n")) {
      if (url.trim()) seenUrls.add(url.trim());
    }
  }
  return {
    hasHeader,
    isEmpty: rows.length === 0,
    seenUrls,
    runIds,
    rowCount: body.length,
  };
}

export async function writeHeader(s: Sheets) {
  await s.api.spreadsheets.values.update({
    spreadsheetId: s.sheetId,
    range: `${TAB}!A1:G1`,
    valueInputOption: "RAW",
    requestBody: { values: [[...HEADER]] },
  });
}

// Takes named fields and lays them out in HEADER order. Missing fields become empty cells.
export async function appendRow(s: Sheets, row: Row) {
  const values = HEADER.map((name) => row[name] ?? "");
  await s.api.spreadsheets.values.append({
    spreadsheetId: s.sheetId,
    range: `${TAB}!A:G`,
    valueInputOption: "RAW",
    insertDataOption: "INSERT_ROWS",
    requestBody: { values: [values] },
  });
}

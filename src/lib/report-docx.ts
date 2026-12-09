import { Document, HeadingLevel, Packer, Paragraph, TextRun } from "docx";
import { z } from "zod";
import type { ReportContent } from "./report-content";

// The fields the n8n form sends. Keys match the JSON body n8n posts.
export const ReportInput = z.object({
  companyName: z.string().trim().min(1).max(200),
  industry: z.string().trim().min(1).max(200),
  mainChallenge: z.string().trim().min(1).max(5000),
  goal: z.string().trim().min(1).max(5000),
});
export type ReportInput = z.infer<typeof ReportInput>;

// Sizes are in half-points: 24 = 12pt. Without these, Word falls back to a small default.
const STYLES = {
  default: {
    document: {
      run: { font: "Calibri", size: 24 },
      paragraph: { spacing: { after: 160, line: 300 } },
    },
    title: { run: { font: "Calibri", size: 40, bold: true } },
    heading1: {
      run: { font: "Calibri", size: 32, bold: true, color: "1F3864" },
      paragraph: { spacing: { before: 360, after: 160 } },
    },
  },
};

function heading(text: string): Paragraph {
  return new Paragraph({ text, heading: HeadingLevel.HEADING_1 });
}

// Pure: input and Claude's content in, .docx bytes out. No network, so it's easy to test on its own.
export async function buildReport(
  input: ReportInput,
  content: ReportContent,
  date: string,
): Promise<Buffer> {
  const doc = new Document({
    creator: "Phase 3 Automations",
    title: `Business Report: ${input.companyName}`,
    styles: STYLES,
    sections: [
      {
        children: [
          new Paragraph({
            text: `Business Report: ${input.companyName}`,
            heading: HeadingLevel.TITLE,
          }),
          new Paragraph({
            children: [
              new TextRun({
                text: `Prepared ${date}`,
                italics: true,
                color: "595959",
              }),
            ],
          }),

          heading("Summary"),
          new Paragraph(content.summary),

          heading("Top 3 recommendations"),
          ...content.recommendations.flatMap((r, i) => [
            new Paragraph({
              children: [
                new TextRun({ text: `${i + 1}. ${r.title}`, bold: true }),
              ],
              spacing: { after: 60 },
            }),
            new Paragraph(r.why),
          ]),

          heading("Next steps"),
          ...content.nextSteps.map(
            (step) => new Paragraph({ text: step, bullet: { level: 0 } }),
          ),
        ],
      },
    ],
  });
  return Packer.toBuffer(doc);
}

// Drive allows almost any name, but / and control characters cause trouble when the file is downloaded.
export function reportFileName(companyName: string, date: string): string {
  const safe = companyName
    .replace(/[\/\\:*?"<>|\x00-\x1f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 100);
  return `${date} ${safe} report.docx`;
}

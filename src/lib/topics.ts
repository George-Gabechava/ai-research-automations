import type { TopicKind } from "./synthesize";

export type Topic = { name: string; kind: TopicKind; query: string };

// Topics live in the RESEARCH_TOPICS environment variable, not in the code.
// The value is JSON keyed by weekday (0 = Sun ... 6 = Sat), for example:
// {"1":{"name":"AI automation news","kind":"tech","query":"new AI automation tools for small businesses"}}
export function parseTopics(raw: string): Record<number, Topic> {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    throw new Error("RESEARCH_TOPICS is not valid JSON.");
  }
  if (typeof data !== "object" || data === null || Array.isArray(data)) {
    throw new Error(
      "RESEARCH_TOPICS must be a JSON object keyed by weekday number.",
    );
  }
  const topics: Record<number, Topic> = {};
  for (const [key, value] of Object.entries(data)) {
    const day = Number(key);
    if (!Number.isInteger(day) || day < 0 || day > 6) {
      throw new Error(
        `RESEARCH_TOPICS key "${key}" must be a weekday number from 0 to 6.`,
      );
    }
    const t = value as Partial<Topic>;
    if (
      typeof t?.name !== "string" ||
      !t.name.trim() ||
      typeof t.query !== "string" ||
      !t.query.trim()
    ) {
      throw new Error(
        `RESEARCH_TOPICS day ${day} needs a non-empty "name" and "query".`,
      );
    }
    if (t.kind !== "research" && t.kind !== "tech") {
      throw new Error(
        `RESEARCH_TOPICS day ${day} "kind" must be "research" or "tech".`,
      );
    }
    topics[day] = { name: t.name, kind: t.kind, query: t.query };
  }
  if (Object.keys(topics).length === 0)
    throw new Error("RESEARCH_TOPICS has no topics.");
  return topics;
}

import { guidance, isCheckCode, parsePriority, type CheckSummary } from "../../audit";

const maxBodyBytes = 4096;
const callsPerMinute = 10;
let resetAt = 0;
let calls = 0;

async function readGroups(request: Request): Promise<CheckSummary[] | null> {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const decoder = new TextDecoder();
  let body = "";
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBodyBytes) return null;
      body += decoder.decode(value, { stream: true });
    }
    const groups: unknown = JSON.parse(body + decoder.decode()).groups;
    if (!Array.isArray(groups) || !groups.length || groups.length > Object.keys(guidance).length) return null;
    const clean: CheckSummary[] = [];
    const codes = new Set<string>();
    for (const group of groups) {
      if (!group || !isCheckCode(group.code) || codes.has(group.code)) return null;
      const { code, errors, warnings } = group;
      const validCount = (count: unknown) =>
        typeof count === "number" && Number.isInteger(count) && count >= 0 && count <= 20_000;
      if (!validCount(errors) || !validCount(warnings) || !errors && !warnings) return null;
      codes.add(code);
      clean.push({ code, errors, warnings });
    }
    return clean;
  } catch {
    return null;
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

export async function POST(request: Request) {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) return Response.json({ error: "AI review is unavailable." }, { status: 503 });
  if (request.headers.get("sec-fetch-site") === "cross-site"
    || request.headers.get("content-type")?.split(";")[0].trim() !== "application/json") {
    return Response.json({ error: "Send a JSON audit summary." }, { status: 400 });
  }
  const groups = await readGroups(request);
  if (!groups) return Response.json({ error: "Invalid audit summary." }, { status: 400 });

  const now = Date.now();
  if (now >= resetAt) {
    resetAt = now + 60_000;
    calls = 0;
  }
  if (calls >= callsPerMinute) {
    return Response.json({ error: "AI review is temporarily busy." }, {
      status: 429, headers: { "Retry-After": String(Math.ceil((resetAt - now) / 1000)) },
    });
  }
  calls++;

  const available = groups.map(({ code }) => code);
  try {
    const response = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: process.env.OPENAI_AUDIT_MODEL?.trim() || "gpt-4.1-mini",
        store: false,
        max_output_tokens: 256,
        instructions: "Rank up to three unique catalog checks from the supplied summary. Prioritize errors over warnings and prefer defects that affect many rows or make offers hard to identify. Return only the selected codes in order.",
        input: JSON.stringify(groups),
        text: { format: {
          type: "json_schema",
          name: "audit_priorities",
          strict: true,
          schema: {
            type: "object",
            additionalProperties: false,
            required: ["codes"],
            properties: { codes: { type: "array", items: { type: "string", enum: available } } },
          },
        } },
      }),
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) return Response.json({ error: "AI review is unavailable." }, { status: 502 });
    const result: {
      status?: string;
      output?: { type: string; content?: { type: string; text?: string }[] }[];
    } = await response.json();
    const text = result.output
      ?.filter(({ type }) => type === "message")
      .flatMap(({ content }) => content ?? [])
      .find(({ type }) => type === "output_text")?.text;
    const codes = result.status === "completed" && text ? parsePriority(JSON.parse(text).codes, available) : null;
    return codes ? Response.json({ codes })
      : Response.json({ error: "AI review is unavailable." }, { status: 502 });
  } catch {
    return Response.json({ error: "AI review is unavailable." }, { status: 502 });
  }
}

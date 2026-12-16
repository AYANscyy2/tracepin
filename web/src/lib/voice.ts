export type Turn = {
  speaker: "user" | "agent";
  start_ms: number;
  end_ms: number;
  text: string;
};
export type Call = {
  turns: Turn[];
  tools?: { name: string; status: "ok" | "error" }[];
  completed?: boolean;
};
type Row = Turn & { flags: string[]; gap?: number };

function record(x: unknown): x is Record<string, unknown> {
  return x !== null && typeof x === "object" && !Array.isArray(x);
}
function time(x: unknown): x is number {
  return (
    typeof x === "number" && Number.isSafeInteger(x) && x >= 0 && x <= 86400000
  );
}

export function parseCall(input: unknown): Call {
  if (
    !record(input) ||
    !Array.isArray(input.turns) ||
    !input.turns.length ||
    input.turns.length > 2000
  )
    throw new Error("Expected a turns array with 1–2,000 entries.");
  const turns = input.turns
    .map((t: unknown, i): Turn => {
      if (
        !record(t) ||
        (t.speaker !== "user" && t.speaker !== "agent") ||
        !time(t.start_ms) ||
        !time(t.end_ms) ||
        t.start_ms >= t.end_ms ||
        typeof t.text !== "string" ||
        !t.text.trim() ||
        t.text.length > 5000
      )
        throw new Error(
          "Invalid turn " +
            (i + 1) +
            ". Check speaker, start_ms, end_ms and text.",
        );
      return {
        speaker: t.speaker,
        start_ms: t.start_ms,
        end_ms: t.end_ms,
        text: t.text.trim(),
      };
    })
    .sort((a, b) => a.start_ms - b.start_ms || a.end_ms - b.end_ms);

  const end = { user: 0, agent: 0 };
  for (const t of turns) {
    if (t.start_ms < end[t.speaker])
      throw new Error("Merge overlapping turns from the same speaker first.");
    end[t.speaker] = t.end_ms;
  }
  const call: Call = { turns };
  if (input.completed != null) {
    if (typeof input.completed !== "boolean")
      throw new Error("completed must be true, false or null.");
    call.completed = input.completed;
  }
  if (input.tools != null) {
    if (!Array.isArray(input.tools) || input.tools.length > 2000)
      throw new Error("Expected up to 2,000 tools.");
    call.tools = input.tools.map((tool: unknown) => {
      if (
        !record(tool) ||
        typeof tool.name !== "string" ||
        !tool.name.trim() ||
        (tool.status !== "ok" && tool.status !== "error")
      )
        throw new Error("Each tool needs a name and status of ok or error.");
      return { name: tool.name, status: tool.status };
    });
  }
  return call;
}

// Input is normalized by parseCall. Same-speaker turns cannot intersect,
// so the latest opposite turn is the only possible overlap at each start.
export function evaluateCall(call: Call, limit = 1000) {
  if (!time(limit) || !limit) throw new Error("Invalid reply threshold.");
  const last: Partial<Record<Turn["speaker"], Turn>> = {};
  const gaps: number[] = [];
  const asked = new Set<string>();
  let pending: Turn | undefined;
  let overlaps = 0,
    slow = 0,
    repeats = 0;
  const rows = call.turns.map((t) => {
    const row: Row = { ...t, flags: [] };
    const other = last[t.speaker === "user" ? "agent" : "user"];
    if (other && other.end_ms > t.start_ms) {
      overlaps++;
      row.flags.push(
        "Overlap " + (Math.min(t.end_ms, other.end_ms) - t.start_ms) + " ms",
      );
    }
    last[t.speaker] = t;
    if (t.speaker === "user") {
      pending = t;
    } else {
      if (pending && t.start_ms >= pending.end_ms) {
        row.gap = t.start_ms - pending.end_ms;
        gaps.push(row.gap);
        if (row.gap > limit) {
          slow++;
          row.flags.push("Slow reply");
        }
      }
      pending = undefined;
      const key = t.text
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, " ")
        .trim();
      if (key && /[?？]$/u.test(t.text)) {
        if (asked.has(key)) {
          repeats++;
          row.flags.push("Repeated question");
        }
        asked.add(key);
      }
    }
    return row;
  });
  gaps.sort((a, b) => a - b);
  const pct = (p: number) => gaps[Math.ceil(gaps.length * p) - 1] ?? null;
  const failed = call.tools
    ?.filter((t) => t.status === "error")
    .map((t) => t.name);
  return {
    rows,
    failed,
    summary: {
      p50: pct(0.5),
      p95: pct(0.95),
      replies: gaps.length,
      slow,
      overlaps,
      repeats,
      errors: failed?.length ?? null,
      completed: call.completed ?? null,
    },
  };
}

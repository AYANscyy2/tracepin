"use client";

import { useMemo, useState } from "react";
import { evaluateCall, parseCall } from "@/lib/voice";
import original from "../../../public/voice-example.json";
import revised from "./revised.json";

const demo = [
  { name: "Synthetic · original", call: parseCall(original) },
  { name: "Synthetic · revision", call: parseCall(revised) },
];
const metrics = {
  p50: "Median gap",
  p95: "P95 gap",
  replies: "Timed replies",
  slow: "Slow replies",
  overlaps: "Overlaps",
  repeats: "Repeated questions",
  errors: "Tool errors",
  completed: "Completed",
};
const keys = Object.keys(metrics) as (keyof typeof metrics)[];
const button =
  "cursor-pointer rounded border hairline bg-panel px-3 py-1.5 hover:bg-accent-soft focus-within:ring-2";
const seconds = (ms: number) => (ms / 1000).toFixed(2) + "s";

function format(value: number | boolean | null, key: string) {
  if (value == null) return "—";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  return String(value) + (key === "p50" || key === "p95" ? " ms" : "");
}

export default function VoicePage() {
  const [runs, setRuns] = useState(demo);
  const [active, setActive] = useState(0);
  const [limit, setLimit] = useState(1000);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [flagged, setFlagged] = useState(false);
  const reports = useMemo(
    () => runs.map((r) => evaluateCall(r.call, limit)),
    [runs, limit],
  );
  const { rows, failed } = reports[active];
  const duration = Math.max(...rows.map((t) => t.end_ms));

  async function load(file: File, index: number) {
    setBusy(true);
    try {
      if (file.size > 2000000) throw new Error("Maximum file size is 2 MB.");
      const call = parseCall(JSON.parse(await file.text()));
      setRuns((old) =>
        old.map((r, i) => (i === index ? { name: file.name, call } : r)),
      );
      setActive(index);
      setFlagged(false);
      setError("");
    } catch (e) {
      const message =
        e instanceof SyntaxError
          ? "Invalid JSON."
          : e instanceof Error
            ? e.message
            : "Read failed.";
      setError("Call unchanged. " + message);
    } finally {
      setBusy(false);
    }
  }

  function download() {
    const payload = {
      slow_ms: limit,
      A: reports[0].summary,
      B: reports[1].summary,
    };
    const link = document.createElement("a");
    link.href = URL.createObjectURL(
      new Blob([JSON.stringify(payload, null, 2)], {
        type: "application/json",
      }),
    );
    link.download = "tracepin-voice-metrics.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-base font-semibold">Voice evaluation</h1>
          <p className="text-ink-2">
            Compare two timestamped transcripts. Files stay in this tab.{" "}
            <a className="underline" href="/voice-example.json" download>
              Example JSON
            </a>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label>
            Slow above{" "}
            <select
              className={button}
              value={limit}
              onChange={(e) => setLimit(Number(e.target.value))}
            >
              {[250, 500, 750, 1000, 1500, 2000, 3000].map((v) => (
                <option key={v} value={v}>
                  {v} ms
                </option>
              ))}
            </select>
          </label>
          <button
            className={button}
            disabled={busy}
            onClick={() => {
              setRuns(demo);
              setLimit(1000);
              setActive(0);
              setError("");
              setFlagged(false);
            }}
          >
            Reset demo
          </button>
          <button
            className="cursor-pointer rounded bg-accent px-3 py-1.5 text-white"
            disabled={busy}
            onClick={download}
          >
            Export metrics
          </button>
        </div>
      </div>
      {error && (
        <p role="alert" className="text-error">
          {error}
        </p>
      )}
      <div className="grid gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
        <aside className="space-y-3">
          {runs.map((run, i) => (
            <div
              key={i}
              className="flex items-center gap-2 rounded border hairline bg-panel p-3"
            >
              <span className="mono font-semibold text-accent">{"AB"[i]}</span>
              <span className="flex-1 truncate" title={run.name}>
                {run.name}
              </span>
              <label className={button}>
                Load {"AB"[i]}
                <input
                  className="sr-only"
                  type="file"
                  disabled={busy}
                  accept=".json,application/json"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (file) void load(file, i);
                  }}
                />
              </label>
            </div>
          ))}
          <section className="rounded border hairline bg-panel p-3">
            <table className="w-full">
              <thead>
                <tr>
                  <th>Metric</th>
                  <th>A</th>
                  <th>B</th>
                </tr>
              </thead>
              <tbody>
                {keys.map((k) => (
                  <tr key={k}>
                    <td>{metrics[k]}</td>
                    {reports.map((r, i) => (
                      <td key={i} className="mono whitespace-nowrap">
                        {format(r.summary[k], k)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
          <details className="text-ink-2">
            <summary className="cursor-pointer font-medium">
              How scoring works
            </summary>
            <p className="mt-2">
              Gaps measure silence from the last user turn to the next agent
              turn. Overlapping replies are excluded. Percentiles use nearest
              rank and can be noisy with few samples.
            </p>
            <p className="mt-2">
              Overlaps can be natural. Repeats match normalized questions ending
              in a question mark. Tool errors and completion use supplied
              labels. A dash means unavailable.
            </p>
          </details>
        </aside>
        <section className="min-w-0 rounded border hairline bg-panel">
          <div className="flex flex-wrap items-center gap-2 border-b hairline p-3">
            <h2 className="mr-auto font-semibold">Conversation timeline</h2>
            {[0, 1].map((i) => (
              <button
                key={i}
                aria-pressed={active === i}
                className={
                  button +
                  " aria-pressed:bg-accent-soft aria-pressed:font-semibold"
                }
                onClick={() => setActive(i)}
              >
                Call {"AB"[i]}
              </button>
            ))}
            <label>
              <input
                type="checkbox"
                checked={flagged}
                onChange={(e) => setFlagged(e.target.checked)}
              />{" "}
              Flagged only
            </label>
          </div>
          <div className="space-y-2 border-b hairline p-4">
            {["user", "agent"].map((side) => (
              <div key={side} className="flex items-center">
                <span className="mono w-14 text-ink-2">{side}</span>
                <div className="relative h-5 flex-1 rounded bg-bg">
                  {rows.map(
                    (t, i) =>
                      t.speaker === side && (
                        <button
                          key={i}
                          title={t.text}
                          aria-label={"Show turn " + (i + 1)}
                          className={
                            "absolute h-full cursor-pointer rounded-sm border border-panel " +
                            (t.flags.length
                              ? "bg-error"
                              : side === "agent"
                                ? "bg-accent"
                                : "bg-ink-2")
                          }
                          style={{
                            left: (t.start_ms / duration) * 100 + "%",
                            width:
                              ((t.end_ms - t.start_ms) / duration) * 100 + "%",
                          }}
                          onClick={() => {
                            setFlagged(false);
                            requestAnimationFrame(() =>
                              document.getElementById("turn-" + i)?.focus(),
                            );
                          }}
                        />
                      ),
                  )}
                </div>
              </div>
            ))}
            <div className="mono ml-14 flex justify-between text-ink-2">
              <span>0s</span>
              <span className="text-error">● flagged turn</span>
              {seconds(duration)}
            </div>
          </div>
          {failed?.length ? (
            <p className="break-all bg-error-soft px-4 py-2 text-error">
              Failed tools · {failed.join(", ")}
            </p>
          ) : null}
          {flagged && !rows.some((t) => t.flags.length) && (
            <p className="p-4">No flagged turns.</p>
          )}
          <ol className="max-h-[58vh] overflow-auto">
            {rows.map((t, i) =>
              flagged && !t.flags.length ? null : (
                <li
                  key={i}
                  tabIndex={-1}
                  id={"turn-" + i}
                  className="grid gap-1 border-b hairline px-4 py-3 last:border-0 focus:bg-accent-soft sm:grid-cols-[120px_1fr]"
                >
                  <span className="mono text-ink-2">
                    {seconds(t.start_ms)} · {t.speaker}
                  </span>
                  <div className="min-w-0 [overflow-wrap:anywhere]">
                    {t.text}
                    {t.gap != null && (
                      <span className="mono ml-2 text-ink-2">
                        {t.gap} ms gap
                      </span>
                    )}
                    {t.flags.length > 0 && (
                      <div className="text-error">{t.flags.join(" · ")}</div>
                    )}
                  </div>
                </li>
              ),
            )}
          </ol>
        </section>
      </div>
    </div>
  );
}

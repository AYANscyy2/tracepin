import { expect, test } from "vitest";
import { evaluateCall, parseCall } from "../src/lib/voice";
import sample from "../public/voice-example.json";
import revised from "../src/app/voice/revised.json";

const score = (data: unknown, ms = 1000) =>
  evaluateCall(parseCall(data), ms).summary;
const [user, agent] = sample.turns;
test("booking fixture", () =>
  expect(score(sample)).toEqual({
    p50: 1400,
    p95: 1700,
    replies: 2,
    slow: 2,
    overlaps: 1,
    repeats: 1,
    errors: 1,
    completed: false,
  }));
test("revision", () =>
  expect(score(revised)).toEqual({
    p50: 300,
    p95: 400,
    replies: 3,
    slow: 0,
    overlaps: 0,
    repeats: 0,
    errors: 0,
    completed: true,
  }));
test("sort input", () =>
  expect(score({ ...sample, turns: sample.turns.toReversed() })).toEqual(
    score(sample),
  ));
test("strict threshold", () => expect(score(sample, 1400).slow).toBe(1));
test("unknown is distinct from zero", () =>
  expect(score({ turns: [user] })).toMatchObject({
    p95: null,
    errors: null,
    completed: null,
  }));
test("invalid turns", () => expect(() => parseCall({ turns: [{}] })).toThrow());
test("same-speaker overlap", () =>
  expect(() => parseCall({ turns: [user, user] })).toThrow());
test("zero gap", () =>
  expect(
    score({ turns: [user, { ...agent, start_ms: user.end_ms }] }).p95,
  ).toBe(0));
test("invalid tools", () =>
  expect(() => parseCall({ ...sample, tools: [{}] })).toThrow());
test("last user segment wins", () =>
  expect(
    score({ turns: [user, { ...user, start_ms: 1800, end_ms: 2100 }, agent] })
      .p50,
  ).toBe(900));
test("overlap alone yields no measured gap", () =>
  expect(score({ turns: [user, { ...agent, start_ms: 1500 }] })).toMatchObject({
    overlaps: 1,
    replies: 0,
    p50: null,
  }));

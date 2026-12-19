import { describe, expect, it } from "vitest";
import type { ActiveTask } from "../src/main";
import { taskProgressPercent } from "../src/ui/progress-overlay";

function task(overrides: Partial<ActiveTask>): ActiveTask {
  return {
    kind: "backup",
    planId: "plan-0123456789abcdef",
    planName: "Test plan",
    phase: "preparing",
    mode: "full",
    startedAt: Date.now(),
    ...overrides,
  };
}

describe("top-right backup progress percentage", () => {
  it("maps backup phases to a monotonic 0–100 percentage with file/count ratios", () => {
    expect(taskProgressPercent(null)).toBe(0);
    expect(taskProgressPercent(task({ phase: "preparing" }))).toBe(2);
    expect(taskProgressPercent(task({ phase: "scanning", processed: 0, total: 10 }))).toBe(5);
    expect(taskProgressPercent(task({ phase: "scanning", processed: 5, total: 10 }))).toBe(45);
    expect(taskProgressPercent(task({ phase: "uploading", processed: 9, total: 10 }))).toBe(76);
    expect(taskProgressPercent(task({ phase: "scanning", processed: 10, total: 10 }))).toBe(84);
    expect(taskProgressPercent(task({ phase: "sealing" }))).toBe(88);
    expect(taskProgressPercent(task({ phase: "publishing", processed: 0, total: 4 }))).toBe(90);
    expect(taskProgressPercent(task({ phase: "publishing", processed: 4, total: 4 }))).toBe(97);
    expect(taskProgressPercent(task({ phase: "cleaning" }))).toBe(98);
    expect(taskProgressPercent(task({ phase: "done" }))).toBe(100);
  });

  it("shows verification and restore percentages from completed vs total items", () => {
    expect(taskProgressPercent(task({ kind: "verify", phase: "verifying", processed: 3, total: 4 }))).toBe(75);
    expect(taskProgressPercent(task({ kind: "restore", phase: "restoring", processed: 1, total: 5 }))).toBe(20);
    expect(taskProgressPercent(task({ kind: "verify", phase: "verifying", processed: 0, total: 0 }))).toBe(0);
  });
});

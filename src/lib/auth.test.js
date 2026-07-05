import { describe, expect, it, vi } from "vitest";

vi.mock("../utils/supabase.js", () => ({
  supabase: {},
}));

const { isDetailsComplete } = await import("./auth.js");

describe("isDetailsComplete", () => {
  it("returns false when profile is missing required fields", () => {
    expect(isDetailsComplete(null)).toBe(false);
    expect(isDetailsComplete({})).toBe(false);
    expect(isDetailsComplete({ university_id: "u" })).toBe(false);
    expect(
      isDetailsComplete({
        university_id: "u",
        program_id: "p",
        branch_id: "b",
        current_sem: 3,
      }),
    ).toBe(false);
  });

  it("returns true when university, program, branch, semester, and phone are set", () => {
    expect(
      isDetailsComplete({
        university_id: "u",
        program_id: "p",
        branch_id: "b",
        current_sem: 5,
        phone: "9876543210",
      }),
    ).toBe(true);
  });
});

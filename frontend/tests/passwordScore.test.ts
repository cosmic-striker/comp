import test from "node:test";
import assert from "node:assert/strict";
import {
  computePasswordScore,
  getStrengthLevel,
} from "../src/shared/modules/auth/utils/passwordScore.ts";

test("computePasswordScore returns zero for empty password", () => {
  assert.equal(computePasswordScore(""), 0);
});

test("computePasswordScore gives maximum score for long mixed password", () => {
  assert.equal(computePasswordScore("Abcdefgh1!234"), 6);
});

test("computePasswordScore counts length boundaries", () => {
  assert.equal(computePasswordScore("abcdefg"), 1);
  assert.equal(computePasswordScore("abcdefgh"), 2);
  assert.equal(computePasswordScore("abcdefghijkl"), 3);
});

test("computePasswordScore counts uppercase, digit and special characters", () => {
  assert.equal(computePasswordScore("A"), 1);
  assert.equal(computePasswordScore("1"), 1);
  assert.equal(computePasswordScore("!"), 1);
});

test("getStrengthLevel maps scores 1 through 6 to labels", () => {
  const labels = [1, 2, 3, 4, 5, 6].map((s) => getStrengthLevel(s).label);
  assert.deepEqual(labels, ["Poor", "Weak", "Fair", "Good", "Strong", "Perfect"]);
});

test("getStrengthLevel returns empty result for unknown score", () => {
  assert.deepEqual(getStrengthLevel(0), { label: "", colour: "" });
});

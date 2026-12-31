import test from "node:test";
import assert from "node:assert/strict";
import { normalizeTeamList, shouldShowTeamEmptyState } from "../src/shared/lib/teamList.ts";

test("normalizes API teams for the join screen and does not show empty state", () => {
  const teams = normalizeTeamList({
    teams: [
      { id: "team-1", name: "vish", status: "active", memberCount: 1, members: [{ username: "vish" }] },
    ],
  });
  assert.equal(teams.length, 1);
  assert.equal(teams[0].name, "vish");
  assert.equal(teams[0].teamName, "vish");
  assert.equal(teams[0].memberCount, 1);
  assert.equal(teams[0].status, "active");
  assert.equal(shouldShowTeamEmptyState({ teams: [{ id: "team-1", name: "vish" }] }), false);
});

test("shows empty state only when the API returns no teams", () => {
  assert.equal(shouldShowTeamEmptyState({ teams: [] }), true);
  assert.equal(shouldShowTeamEmptyState([]), true);
  assert.equal(shouldShowTeamEmptyState(null), true);
});

test("accepts legacy teamName teams and preserves member count", () => {
  const teams = normalizeTeamList([{ teamId: "t1", teamName: "Alpha", status: "active", members: [{ username: "a" }, { username: "b" }] }]);
  assert.equal(teams[0].teamName, "Alpha");
  assert.equal(teams[0].memberCount, 2);
});

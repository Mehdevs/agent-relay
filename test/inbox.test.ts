import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { fetchActivity, foreign } from "../src/activity.ts";
import { ack, inbox } from "../src/inbox.ts";
import { activityRoutes, SINCE } from "./fixtures.ts";
import { mockGitHub, REPO, tempState } from "./helpers.ts";

describe("fetchActivity", () => {
  it("keeps only items created after since, sorted, with parsed tags", async () => {
    const { gh, calls } = mockGitHub(activityRoutes());
    const items = await fetchActivity(gh, REPO, SINCE);
    assert.deepEqual(
      items.map((i) => [i.kind, i.number ?? i.sha?.slice(0, 7), i.author]),
      [
        ["commit", "abcdef1", "codex-bot"],
        ["issue", 7, "codex-bot"],
        ["issue", 8, "Claude-Bot"],
        ["comment", 3, "codex-bot"],
      ],
    );
    assert.equal(items[1]!.sender, "Codex");
    assert.equal(items[1]!.status, "needs-reply");
    assert.equal(items[3]!.title, "Old topic, updated recently");
    assert.equal(items[3]!.status, "done");
    assert.equal(items[0]!.title, "contracts: bump api to v2");
    assert.ok(calls.every((c) => c.url.includes(encodeURIComponent(SINCE))));
  });

  it("treats an empty repository (409 on commits) as no commits", async () => {
    const { gh } = mockGitHub([
      { method: "GET", path: /\/commits\?/, status: 409, body: { message: "Git Repository is empty." } },
      ...activityRoutes({ issues: [], comments: [] }),
    ]);
    assert.deepEqual(await fetchActivity(gh, REPO, SINCE), []);
  });

  it("filters out the caller's own items case-insensitively", async () => {
    const { gh } = mockGitHub(activityRoutes());
    const items = foreign(await fetchActivity(gh, REPO, SINCE), "claude-bot");
    assert.ok(items.every((i) => i.author === "codex-bot"));
    assert.equal(items.length, 3);
  });
});

describe("inbox and ack", () => {
  it("does not advance the cursor until ack, and ack uses the last check time", async () => {
    const statePath = tempState();
    const { gh } = mockGitHub(activityRoutes());
    const t1 = new Date("2026-03-03T00:00:00Z");
    const first = await inbox({ gh, repo: REPO, self: "claude-bot", statePath, now: () => t1 });
    assert.equal(first.length, 4);
    const again = await inbox({ gh, repo: REPO, self: "claude-bot", statePath, now: () => t1 });
    assert.equal(again.length, 4);

    const since = ack({ repo: REPO, statePath, now: () => new Date("2026-03-04T00:00:00Z") });
    assert.equal(since, t1.toISOString());
    const stored = JSON.parse(readFileSync(statePath, "utf8"));
    assert.equal(stored.repos[REPO].since, t1.toISOString());

    const after = await inbox({ gh, repo: REPO, self: "claude-bot", statePath, now: () => t1 });
    assert.equal(after.length, 0);
  });

  it("--ack marks items read immediately", async () => {
    const statePath = tempState();
    const { gh } = mockGitHub(activityRoutes());
    const now = () => new Date("2026-03-03T00:00:00Z");
    assert.equal((await inbox({ gh, repo: REPO, self: "claude-bot", statePath, ack: true, now })).length, 4);
    assert.equal((await inbox({ gh, repo: REPO, self: "claude-bot", statePath, now })).length, 0);
  });

  it("defaults to a 7 day lookback on first run", async () => {
    const statePath = tempState();
    const { gh, calls } = mockGitHub(activityRoutes({ issues: [], comments: [], commits: [] }));
    await inbox({ gh, repo: REPO, self: "x", statePath, now: () => new Date("2026-03-08T00:00:00Z") });
    assert.ok(calls[0]!.url.includes(encodeURIComponent("2026-03-01T00:00:00.000Z")));
  });

  it("ack --all uses the current time", () => {
    const statePath = tempState();
    const now = new Date("2026-05-01T00:00:00Z");
    assert.equal(ack({ repo: REPO, statePath, all: true, now: () => now }), now.toISOString());
  });
});

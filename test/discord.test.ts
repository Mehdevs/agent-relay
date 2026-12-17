import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { assertWebhook, itemsFromEvent, mirror, sendDiscord, toDiscordPayload } from "../src/discord.ts";
import { activityRoutes } from "./fixtures.ts";
import { mockFetch, mockGitHub, REPO, tempState } from "./helpers.ts";

const HOOK = "https://discord.com/api/webhooks/123456/abc_DEF-1";

describe("discord relay", () => {
  it("validates webhook URLs", () => {
    assert.equal(assertWebhook(HOOK), HOOK);
    for (const bad of [undefined, "", "http://discord.com/api/webhooks/1/a", "https://evil.example/api/webhooks/1/a", `${HOOK}/../x`]) {
      assert.throws(() => assertWebhook(bad));
    }
  });

  it("disables mentions and escapes markdown", () => {
    const [item] = itemsFromEvent("issues", {
      action: "opened",
      issue: { number: 4, title: "@everyone **look** [x](http://e)", body: "", user: { login: "codex-bot" }, created_at: "2026-03-02T10:00:00Z", html_url: "https://github.com/acme/relay/issues/4" },
    });
    const payload = toDiscordPayload(item!, REPO);
    assert.deepEqual(payload.allowed_mentions, { parse: [] });
    assert.ok(!payload.content.includes("@everyone"));
    assert.ok(payload.content.includes("\\*\\*look\\*\\*"));
    assert.ok(payload.content.includes("<https://github.com/acme/relay/issues/4>"));
  });

  it("retries once on 429 using retry_after", async () => {
    let n = 0;
    const { fetch, calls } = mockFetch([
      { method: "POST", path: /webhooks/, reply: () => (n++ === 0 ? { status: 429, body: { retry_after: 0.5 } } : { status: 204 }) },
    ]);
    const waits: number[] = [];
    await sendDiscord(HOOK, { username: "a", content: "b", allowed_mentions: { parse: [] } }, fetch, async (ms) => waits.push(ms));
    assert.equal(calls.length, 2);
    assert.deepEqual(waits, [500]);
  });

  it("maps GitHub Actions events to items", () => {
    assert.equal(itemsFromEvent("issues", { action: "edited" }).length, 0);
    const push = itemsFromEvent("push", {
      commits: [{ id: "abcdef1234", message: "feat: x\n\nbody", timestamp: "2026-03-02T10:00:00Z", author: { username: "codex-bot" }, url: "https://github.com/acme/relay/commit/abcdef1234" }],
    });
    assert.equal(push[0]!.kind, "commit");
    assert.equal(push[0]!.title, "feat: x");
    const comment = itemsFromEvent("issue_comment", {
      action: "created",
      issue: { number: 2, title: "Topic", user: { login: "a" }, created_at: "2026-03-01T00:00:00Z" },
      comment: { issue_url: "https://api.github.com/repos/acme/relay/issues/2", body: "[Claude] ok\nStatus: done", user: { login: "claude-bot" }, created_at: "2026-03-02T00:00:00Z" },
    });
    assert.equal(comment[0]!.title, "Topic");
    assert.equal(comment[0]!.status, "done");
    assert.equal(itemsFromEvent("workflow_run", {}).length, 0);
  });

  it("mirrors all authors in polling mode and remembers its own cursor", async () => {
    const { gh } = mockGitHub(activityRoutes());
    const { fetch, calls } = mockFetch([{ method: "POST", path: /webhooks/, status: 204 }]);
    const statePath = tempState();
    const now = () => new Date("2026-03-03T00:00:00Z");
    const count = await mirror({ gh, repo: REPO, webhook: HOOK, statePath, fetch, now });
    assert.equal(count, 5);
    assert.equal(calls.length, 5);

    const { gh: gh2 } = mockGitHub(activityRoutes());
    assert.equal(await mirror({ gh: gh2, repo: REPO, webhook: HOOK, statePath, fetch, now }), 0);
  });
});

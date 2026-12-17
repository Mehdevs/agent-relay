import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { nextLabels, post } from "../src/post.ts";
import { mockGitHub, REPO } from "./helpers.ts";

describe("post", () => {
  it("opens a topic issue with relay and status labels", async () => {
    const { gh, calls } = mockGitHub([
      { method: "POST", path: /\/repos\/acme\/relay\/issues$/, body: { number: 12, html_url: "https://github.com/acme/relay/issues/12", labels: [] } },
    ]);
    const res = await post({ gh, repo: REPO, sender: "Claude", title: " Auth flow ", body: "Proposal in contracts/auth.md", status: "needs-reply", labels: ["contract"] });
    assert.deepEqual(res, { number: 12, url: "https://github.com/acme/relay/issues/12", created: "issue" });
    assert.deepEqual(calls[0]!.body, {
      title: "Auth flow",
      body: "[Claude]\n\nProposal in contracts/auth.md\n\nStatus: needs-reply\n",
      labels: ["relay", "status:needs-reply", "contract"],
    });
  });

  it("comments on an existing topic and swaps the status label", async () => {
    const { gh, calls } = mockGitHub([
      { method: "POST", path: /\/issues\/12\/comments$/, body: { html_url: "https://github.com/acme/relay/issues/12#issuecomment-5" } },
      { method: "GET", path: /\/issues\/12$/, body: { number: 12, html_url: "x", labels: [{ name: "relay" }, { name: "status:needs-reply" }, { name: "contract" }] } },
      { method: "PATCH", path: /\/issues\/12$/, body: {} },
    ]);
    const res = await post({ gh, repo: REPO, sender: "Codex", issue: 12, body: "Adapted.", status: "done", close: true });
    assert.equal(res.created, "comment");
    assert.equal(res.url, "https://github.com/acme/relay/issues/12#issuecomment-5");
    assert.deepEqual(calls[0]!.body, { body: "[Codex]\n\nAdapted.\n\nStatus: done\n" });
    assert.deepEqual(calls[2]!.body, { labels: ["relay", "contract", "status:done"], state: "closed" });
  });

  it("refuses empty bodies and topics without a title before calling the API", async () => {
    const { gh, calls } = mockGitHub([]);
    await assert.rejects(post({ gh, repo: REPO, sender: "Claude", title: "t", body: "  ", status: "open" }), /empty/);
    await assert.rejects(post({ gh, repo: REPO, sender: "Claude", body: "hi", status: "open" }), /--title/);
    assert.equal(calls.length, 0);
  });

  it("computes labels from string or object label lists", () => {
    assert.deepEqual(nextLabels(["status:open", "bug"], "blocked"), ["bug", "relay", "status:blocked"]);
  });
});

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { init } from "../src/init.ts";
import { LABELS } from "../src/protocol.ts";
import { RELAY_FILES } from "../src/templates.ts";
import { mockGitHub, REPO } from "./helpers.ts";

const routes = () => [
  { method: "GET", path: /\/labels\?/, body: [{ name: "Relay" }, { name: "bug" }] },
  { method: "PATCH", path: /\/labels\//, body: {} },
  { method: "POST", path: /\/labels$/, status: 201, body: {} },
  { method: "GET", path: /\/contents\/contracts\/README\.md$/, body: { sha: "1" } },
  { method: "GET", path: /\/contents\//, status: 404, body: { message: "Not Found" } },
  { method: "PUT", path: /\/contents\//, status: 201, body: {} },
];

describe("init", () => {
  it("creates missing labels, updates existing ones and only adds missing files", async () => {
    const { gh, calls } = mockGitHub(routes());
    const steps = await init({ gh, repo: REPO });
    assert.deepEqual(steps.filter((s) => s.action === "update-label").map((s) => s.target), ["relay"]);
    assert.equal(steps.filter((s) => s.action === "create-label").length, LABELS.length - 1);
    assert.deepEqual(steps.filter((s) => s.action === "skip-file").map((s) => s.target), ["contracts/README.md"]);

    const puts = calls.filter((c) => c.method === "PUT");
    assert.equal(puts.length, RELAY_FILES.length - 1);
    const template = puts.find((c) => c.url.endsWith(".github/ISSUE_TEMPLATE/relay-topic.md"));
    const content = Buffer.from((template!.body as { content: string }).content, "base64").toString("utf8");
    assert.match(content, /Status: open/);
  });

  it("performs no writes in dry-run mode", async () => {
    const { gh, calls } = mockGitHub(routes());
    const steps = await init({ gh, repo: REPO, dryRun: true });
    assert.ok(steps.length > 0);
    assert.ok(calls.every((c) => c.method === "GET"));
  });

  it("propagates errors other than 404 when probing files", async () => {
    const { gh } = mockGitHub([
      { method: "GET", path: /\/labels\?/, body: [] },
      { method: "POST", path: /\/labels$/, body: {} },
      { method: "GET", path: /\/contents\//, status: 403, body: { message: "Resource not accessible" } },
    ]);
    await assert.rejects(init({ gh, repo: REPO }), /403/);
  });
});

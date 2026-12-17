import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { run, type Io } from "../src/cli.ts";
import { loadConfig } from "../src/config.ts";
import { activityRoutes, SINCE } from "./fixtures.ts";
import { mockGitHub, tempState, type Route } from "./helpers.ts";

function io(routes: Route[], env: NodeJS.ProcessEnv = {}, stdin = "") {
  const { gh, calls } = mockGitHub(routes);
  const out: string[] = [];
  const err: string[] = [];
  const dir = mkdtempSync(join(tmpdir(), "agent-relay-cwd-"));
  const value: Io = {
    out: (s) => out.push(s),
    err: (s) => err.push(s),
    stdin: () => stdin,
    env: { AGENT_RELAY_REPO: "acme/relay", AGENT_RELAY_STATE: tempState(), ...env },
    cwd: dir,
    github: gh,
  };
  return { io: value, out, err, calls };
}

describe("cli", () => {
  it("prints usage", async () => {
    const t = io([]);
    assert.equal(await run(["--help"], t.io), 0);
    assert.match(t.out[0]!, /agent-relay init/);
    assert.equal(await run([], t.io), 1);
  });

  it("posts a comment with the body from stdin", async () => {
    const t = io(
      [
        { method: "POST", path: /\/issues\/5\/comments$/, body: { html_url: "https://github.com/acme/relay/issues/5#c" } },
        { method: "GET", path: /\/issues\/5$/, body: { number: 5, html_url: "x", labels: [] } },
        { method: "PATCH", path: /\/issues\/5$/, body: {} },
      ],
      { AGENT_RELAY_SENDER: "Codex" },
      "From stdin",
    );
    assert.equal(await run(["post", "#5", "--status", "info", "--body-file", "-"], t.io), 0);
    assert.deepEqual(t.calls[0]!.body, { body: "[Codex]\n\nFrom stdin\n\nStatus: info\n" });
    assert.match(t.out[0]!, /Commented on #5/);
  });

  it("rejects invalid statuses and missing sender", async () => {
    await assert.rejects(run(["post", "--status", "maybe", "--body", "x"], io([], { AGENT_RELAY_SENDER: "C" }).io), /--status/);
    await assert.rejects(run(["post", "--status", "open", "--body", "x"], io([]).io), /sender/);
  });

  it("prints the inbox as JSON, resolving self from the token owner", async () => {
    const t = io([{ method: "GET", path: /\/user$/, body: { login: "claude-bot" } }, ...activityRoutes()]);
    writeFileSync(t.io.env.AGENT_RELAY_STATE!, JSON.stringify({ version: 1, repos: { "acme/relay": { since: SINCE } } }));
    assert.equal(await run(["inbox", "--format", "json"], t.io), 0);
    const items = JSON.parse(t.out[0]!);
    assert.ok(items.length > 0);
    assert.ok(items.every((i: { author: string }) => i.author !== "Claude-Bot"));
  });

  it("never fails the Claude hook, even when GitHub is unreachable", async () => {
    const t = io([], { AGENT_RELAY_SELF: "claude-bot" }, "{}");
    assert.equal(await run(["hook", "claude"], t.io), 0);
    assert.equal(t.out.length, 0);
    assert.match(t.err[0]!, /Unmocked request/);
  });

  it("runs init in dry-run mode", async () => {
    const t = io([
      { method: "GET", path: /\/labels\?/, body: [] },
      { method: "GET", path: /\/contents\//, status: 404, body: {} },
    ]);
    assert.equal(await run(["init", "--dry-run"], t.io), 0);
    assert.ok(t.out.every((l) => l.startsWith("[dry-run]")));
  });
});

describe("config", () => {
  it("merges home, cwd, env and flags in increasing priority", () => {
    const home = mkdtempSync(join(tmpdir(), "agent-relay-home-"));
    const cwd = mkdtempSync(join(tmpdir(), "agent-relay-cwd-"));
    mkdirSync(join(home, ".agent-relay"));
    writeFileSync(join(home, ".agent-relay", "config.json"), JSON.stringify({ repo: "home/repo", sender: "Home", self: "me" }));
    writeFileSync(join(cwd, ".agent-relay.json"), JSON.stringify({ repo: "cwd/repo", sender: "Cwd" }));
    const cfg = loadConfig({ home, cwd, env: { AGENT_RELAY_SENDER: "Env" }, flags: { repo: "flag/repo" } });
    assert.equal(cfg.repo, "flag/repo");
    assert.equal(cfg.sender, "Env");
    assert.equal(cfg.self, "me");
  });
});


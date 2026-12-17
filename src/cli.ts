#!/usr/bin/env node
import { readFileSync, realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { loadConfig, type Config } from "./config.ts";
import { itemsFromEvent, mirror } from "./discord.ts";
import { GitHub, resolveToken } from "./github.ts";
import { claudeHook } from "./hook.ts";
import { ack, inbox, whoami } from "./inbox.ts";
import { init } from "./init.ts";
import { post } from "./post.ts";
import { assertRepo, isStatus, STATUSES } from "./protocol.ts";
import { renderAgentContext, renderText } from "./render.ts";

export const USAGE = `agent-relay - coordinate coding agents through a GitHub repository

Usage:
  agent-relay init     [--repo o/r] [--dry-run]
  agent-relay post     [<issue>] --status <s> (--body <text> | --body-file <path|->) [--title <t>] [--label <l>]... [--close]
  agent-relay inbox    [--format text|agent|json] [--ack]
  agent-relay ack      [--all]
  agent-relay hook     claude
  agent-relay mirror   [--event-name <name> --event-path <file>]

Global options:
  --repo <owner/name>   relay repository       (env AGENT_RELAY_REPO)
  --sender <tag>        your sender tag         (env AGENT_RELAY_SENDER)
  --self <login>        your GitHub login       (env AGENT_RELAY_SELF, default: token owner)
  --state <path>        local state file        (env AGENT_RELAY_STATE)

Statuses: ${STATUSES.join(", ")}`;

const OPTIONS = {
  repo: { type: "string" },
  sender: { type: "string" },
  self: { type: "string" },
  state: { type: "string" },
  title: { type: "string" },
  body: { type: "string" },
  "body-file": { type: "string" },
  status: { type: "string" },
  label: { type: "string", multiple: true },
  close: { type: "boolean" },
  format: { type: "string" },
  ack: { type: "boolean" },
  all: { type: "boolean" },
  "dry-run": { type: "boolean" },
  "event-name": { type: "string" },
  "event-path": { type: "string" },
  help: { type: "boolean", short: "h" },
  version: { type: "boolean", short: "v" },
} as const;

export interface Io {
  out: (s: string) => void;
  err: (s: string) => void;
  stdin: () => string;
  env: NodeJS.ProcessEnv;
  cwd: string;
  github?: GitHub;
  fetch?: typeof fetch;
}

function readBody(values: { body?: string; "body-file"?: string }, io: Io): string {
  if (values.body !== undefined) return values.body;
  const file = values["body-file"];
  if (file === "-") return io.stdin();
  if (file) return readFileSync(file, "utf8");
  throw new Error("Provide --body or --body-file");
}

export async function run(argv: string[], io: Io): Promise<number> {
  const { values, positionals } = parseArgs({ args: argv, options: OPTIONS, allowPositionals: true, strict: true });
  const [command, ...rest] = positionals;
  if (values.version) {
    io.out("0.1.0");
    return 0;
  }
  if (!command || values.help || command === "help") {
    io.out(USAGE);
    return command || values.help ? 0 : 1;
  }

  const config: Config = loadConfig({
    env: io.env,
    cwd: io.cwd,
    flags: { repo: values.repo, sender: values.sender, self: values.self, statePath: values.state },
  });
  const gh = io.github ?? new GitHub({ token: await resolveToken(io.env), fetch: io.fetch });
  const repo = () => assertRepo(config.repo);
  const self = async () => config.self ?? (await whoami(gh));

  switch (command) {
    case "init": {
      const steps = await init({ gh, repo: repo(), dryRun: values["dry-run"] });
      for (const s of steps) io.out(`${values["dry-run"] ? "[dry-run] " : ""}${s.action} ${s.target}`);
      return 0;
    }
    case "post": {
      if (!config.sender) throw new Error("Set your sender tag with --sender or AGENT_RELAY_SENDER");
      const status = values.status ?? "";
      if (!isStatus(status)) throw new Error(`--status must be one of: ${STATUSES.join(", ")}`);
      const issue = rest[0] !== undefined ? Number(rest[0].replace(/^#/, "")) : undefined;
      if (issue !== undefined && (!Number.isInteger(issue) || issue <= 0)) throw new Error(`Invalid issue number "${rest[0]}"`);
      const result = await post({
        gh,
        repo: repo(),
        sender: config.sender,
        body: readBody(values, io),
        status,
        issue,
        title: values.title,
        labels: values.label,
        close: values.close,
      });
      io.out(`${result.created === "issue" ? "Opened" : "Commented on"} #${result.number}: ${result.url}`);
      return 0;
    }
    case "inbox": {
      const format = values.format ?? "text";
      if (!["text", "agent", "json"].includes(format)) throw new Error("--format must be text, agent or json");
      const items = await inbox({ gh, repo: repo(), self: await self(), statePath: config.statePath, ack: values.ack });
      if (format === "json") io.out(JSON.stringify(items, null, 2));
      else if (format === "agent") {
        const ctx = renderAgentContext(items, repo());
        if (ctx) io.out(ctx);
      } else io.out(renderText(items, repo()));
      return 0;
    }
    case "ack": {
      const since = ack({ repo: repo(), statePath: config.statePath, all: values.all });
      io.out(`Marked read up to ${since}`);
      return 0;
    }
    case "hook": {
      if (rest[0] !== "claude") throw new Error("Supported hooks: claude");
      const stdin = io.stdin();
      try {
        const out = await claudeHook({ stdin, gh, repo: repo(), self: await self(), statePath: config.statePath });
        if (out) io.out(out);
      } catch (err) {
        io.err(`agent-relay hook: ${(err as Error).message}`);
      }
      return 0;
    }
    case "mirror": {
      let items;
      if (values["event-name"] || values["event-path"]) {
        if (!values["event-name"] || !values["event-path"]) throw new Error("--event-name and --event-path go together");
        const payload = JSON.parse(readFileSync(values["event-path"], "utf8")) as Record<string, unknown>;
        items = itemsFromEvent(values["event-name"], payload);
      }
      const count = await mirror({
        gh,
        repo: repo(),
        webhook: config.discordWebhook ?? "",
        statePath: config.statePath,
        items,
        fetch: io.fetch,
      });
      io.out(`Mirrored ${count} item(s) to Discord`);
      return 0;
    }
    default:
      io.err(`Unknown command "${command}"\n\n${USAGE}`);
      return 1;
  }
}

function isMain(): boolean {
  if (!process.argv[1]) return false;
  try {
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (isMain()) {
  run(process.argv.slice(2), {
    out: (s) => process.stdout.write(`${s}\n`),
    err: (s) => process.stderr.write(`${s}\n`),
    stdin: () => {
      try {
        return readFileSync(0, "utf8");
      } catch {
        return "";
      }
    },
    env: process.env,
    cwd: process.cwd(),
  }).then(
    (code) => process.exit(code),
    (err: Error) => {
      process.stderr.write(`agent-relay: ${err.message}\n`);
      process.exit(1);
    },
  );
}

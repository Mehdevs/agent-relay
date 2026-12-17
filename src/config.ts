import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { assertRepo, normalizeSender } from "./protocol.ts";
import { defaultStatePath } from "./state.ts";

export interface Config {
  repo?: string;
  sender?: string;
  self?: string;
  statePath: string;
  discordWebhook?: string;
}

type Partial_ = Partial<Omit<Config, "statePath">> & { statePath?: string };

function readJson(path: string): Partial_ {
  try {
    const data = JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>;
    const pick = (k: string) => (typeof data[k] === "string" ? (data[k] as string) : undefined);
    return {
      repo: pick("repo"),
      sender: pick("sender"),
      self: pick("self"),
      statePath: pick("statePath"),
      discordWebhook: pick("discordWebhook"),
    };
  } catch {
    return {};
  }
}

function defined<T extends object>(o: T): Partial<T> {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== "")) as Partial<T>;
}

export function loadConfig(opts: {
  flags?: Partial_;
  env?: NodeJS.ProcessEnv;
  cwd?: string;
  home?: string;
} = {}): Config {
  const env = opts.env ?? process.env;
  const fromHome = readJson(join(opts.home ?? homedir(), ".agent-relay", "config.json"));
  const fromCwd = readJson(join(opts.cwd ?? process.cwd(), ".agent-relay.json"));
  const fromEnv: Partial_ = {
    repo: env.AGENT_RELAY_REPO,
    sender: env.AGENT_RELAY_SENDER,
    self: env.AGENT_RELAY_SELF,
    statePath: env.AGENT_RELAY_STATE,
    discordWebhook: env.AGENT_RELAY_DISCORD_WEBHOOK,
  };
  const merged = {
    ...defined(fromHome),
    ...defined(fromCwd),
    ...defined(fromEnv),
    ...defined(opts.flags ?? {}),
  };
  return {
    repo: merged.repo ? assertRepo(merged.repo) : undefined,
    sender: merged.sender ? normalizeSender(merged.sender) : undefined,
    self: merged.self,
    statePath: merged.statePath ?? defaultStatePath(env),
    discordWebhook: merged.discordWebhook,
  };
}

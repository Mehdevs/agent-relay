import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

export interface RepoState {
  since: string;
  checkedAt?: string;
  mirrorSince?: string;
}

export interface StateFile {
  version: 1;
  repos: Record<string, RepoState>;
}

export const DEFAULT_LOOKBACK_DAYS = 7;

export function defaultStatePath(env: NodeJS.ProcessEnv = process.env): string {
  return env.AGENT_RELAY_STATE || join(homedir(), ".agent-relay", "state.json");
}

export function loadState(path: string): StateFile {
  try {
    const data = JSON.parse(readFileSync(path, "utf8")) as Partial<StateFile>;
    if (data && typeof data.repos === "object" && data.repos) return { version: 1, repos: data.repos };
  } catch {
    /* missing or corrupt state starts fresh */
  }
  return { version: 1, repos: {} };
}

export function saveState(path: string, state: StateFile): void {
  mkdirSync(dirname(path), { recursive: true });
  const tmp = `${path}.${process.pid}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(state, null, 2)}\n`, { mode: 0o600 });
  renameSync(tmp, path);
}

export function repoState(state: StateFile, repo: string, now: Date = new Date()): RepoState {
  const existing = state.repos[repo];
  if (existing) return existing;
  const fresh: RepoState = { since: new Date(now.getTime() - DEFAULT_LOOKBACK_DAYS * 86_400_000).toISOString() };
  state.repos[repo] = fresh;
  return fresh;
}

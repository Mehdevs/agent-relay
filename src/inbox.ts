import { fetchActivity, foreign, type ActivityItem } from "./activity.ts";
import type { GitHub } from "./github.ts";
import { loadState, repoState, saveState } from "./state.ts";

export interface InboxOptions {
  gh: GitHub;
  repo: string;
  self: string;
  statePath: string;
  ack?: boolean;
  now?: () => Date;
}

export async function inbox(opts: InboxOptions): Promise<ActivityItem[]> {
  const now = (opts.now ?? (() => new Date()))();
  const state = loadState(opts.statePath);
  const rs = repoState(state, opts.repo, now);
  const items = foreign(await fetchActivity(opts.gh, opts.repo, rs.since), opts.self);
  rs.checkedAt = now.toISOString();
  if (opts.ack) rs.since = rs.checkedAt;
  saveState(opts.statePath, state);
  return items;
}

export function ack(opts: { repo: string; statePath: string; all?: boolean; now?: () => Date }): string {
  const now = (opts.now ?? (() => new Date()))();
  const state = loadState(opts.statePath);
  const rs = repoState(state, opts.repo, now);
  rs.since = !opts.all && rs.checkedAt ? rs.checkedAt : now.toISOString();
  saveState(opts.statePath, state);
  return rs.since;
}

export async function whoami(gh: GitHub): Promise<string> {
  const user = await gh.request<{ login: string }>("GET", "user");
  return user.login;
}

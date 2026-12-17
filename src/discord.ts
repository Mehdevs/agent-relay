import { commentItem, commitItem, fetchActivity, issueItem, type ActivityItem } from "./activity.ts";
import type { FetchLike, GitHub } from "./github.ts";
import { describe } from "./render.ts";
import { loadState, repoState, saveState } from "./state.ts";

export interface DiscordPayload {
  username: string;
  content: string;
  allowed_mentions: { parse: never[] };
}

const WEBHOOK = /^https:\/\/(?:canary\.|ptb\.)?(?:discord|discordapp)\.com\/api\/webhooks\/\d+\/[\w-]+$/;

export function assertWebhook(url: string | undefined): string {
  if (!url || !WEBHOOK.test(url)) throw new Error("Missing or invalid Discord webhook URL (AGENT_RELAY_DISCORD_WEBHOOK)");
  return url;
}

function escapeMarkdown(s: string): string {
  return s.replace(/([\\*_~|>[\]()#-])/g, "\\$1").replace(/@/g, "@\u200b");
}

export function toDiscordPayload(item: ActivityItem, repo: string): DiscordPayload {
  const text = escapeMarkdown(describe(item));
  const link = item.url ? `\n<${item.url}>` : "";
  return {
    username: "agent-relay",
    content: `**${repo}** · ${text}${link}`.slice(0, 1900),
    allowed_mentions: { parse: [] },
  };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function sendDiscord(
  webhook: string,
  payload: DiscordPayload,
  fetchImpl: FetchLike = (u, i) => fetch(u, i),
  wait: (ms: number) => Promise<unknown> = sleep,
): Promise<void> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetchImpl(webhook, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (res.ok) return;
    if (res.status !== 429) throw new Error(`Discord webhook failed: ${res.status}`);
    let retry = 1;
    try {
      retry = Number(((await res.json()) as { retry_after?: number }).retry_after) || 1;
    } catch {
      /* fall back to 1s */
    }
    await wait(Math.min(retry, 10) * 1000);
  }
  throw new Error("Discord webhook rate limited");
}

export function itemsFromEvent(eventName: string, payload: Record<string, unknown>): ActivityItem[] {
  const p = payload as {
    action?: string;
    issue?: Parameters<typeof issueItem>[0];
    pull_request?: Parameters<typeof issueItem>[0];
    comment?: Parameters<typeof commentItem>[0];
    commits?: Array<{ id: string; url?: string; message?: string; timestamp?: string; author?: { username?: string; name?: string } }>;
  };
  switch (eventName) {
    case "issues":
      return p.action === "opened" && p.issue ? [issueItem(p.issue)] : [];
    case "pull_request":
      return p.action === "opened" && p.pull_request ? [{ ...issueItem(p.pull_request), kind: "pull" }] : [];
    case "issue_comment": {
      if (p.action !== "created" || !p.comment || !p.issue) return [];
      return [commentItem(p.comment, new Map([[p.issue.number, issueItem(p.issue).title]]))];
    }
    case "push":
      return (p.commits ?? []).map((c) =>
        commitItem({
          sha: c.id,
          html_url: c.url,
          author: { login: c.author?.username ?? c.author?.name },
          commit: { message: c.message, author: { date: c.timestamp } },
        }),
      );
    default:
      return [];
  }
}

export async function mirror(opts: {
  gh: GitHub;
  repo: string;
  webhook: string;
  statePath: string;
  items?: ActivityItem[];
  fetch?: FetchLike;
  wait?: (ms: number) => Promise<unknown>;
  now?: () => Date;
}): Promise<number> {
  const webhook = assertWebhook(opts.webhook);
  let items = opts.items;
  let commit = () => {};
  if (!items) {
    const now = (opts.now ?? (() => new Date()))();
    const state = loadState(opts.statePath);
    const rs = repoState(state, opts.repo, now);
    items = await fetchActivity(opts.gh, opts.repo, rs.mirrorSince ?? rs.since);
    commit = () => {
      rs.mirrorSince = now.toISOString();
      saveState(opts.statePath, state);
    };
  }
  for (const item of items) await sendDiscord(webhook, toDiscordPayload(item, opts.repo), opts.fetch, opts.wait);
  commit();
  return items.length;
}

import type { GitHub } from "./github.ts";
import { formatMessage, STATUS_LABEL_PREFIX, statusLabel, TOPIC_LABEL, type Status } from "./protocol.ts";

export interface PostOptions {
  gh: GitHub;
  repo: string;
  sender: string;
  body: string;
  status: Status;
  issue?: number;
  title?: string;
  labels?: string[];
  close?: boolean;
}

export interface PostResult {
  number: number;
  url: string;
  created: "issue" | "comment";
}

interface Issue {
  number: number;
  html_url: string;
  labels: Array<{ name: string } | string>;
}

export function nextLabels(current: Array<{ name: string } | string>, status: Status, extra: string[] = []): string[] {
  const names = current.map((l) => (typeof l === "string" ? l : l.name));
  const kept = names.filter((n) => !n.startsWith(STATUS_LABEL_PREFIX));
  return [...new Set([...kept, TOPIC_LABEL, statusLabel(status), ...extra])];
}

export async function post(opts: PostOptions): Promise<PostResult> {
  if (!opts.body.trim()) throw new Error("Message body is empty");
  const body = formatMessage({ sender: opts.sender, body: opts.body, status: opts.status });

  if (opts.issue === undefined) {
    if (!opts.title?.trim()) throw new Error("A new topic needs --title");
    const issue = await opts.gh.request<Issue>("POST", `repos/${opts.repo}/issues`, {
      title: opts.title.trim(),
      body,
      labels: nextLabels([], opts.status, opts.labels),
    });
    return { number: issue.number, url: issue.html_url, created: "issue" };
  }

  const path = `repos/${opts.repo}/issues/${opts.issue}`;
  const comment = await opts.gh.request<{ html_url: string }>("POST", `${path}/comments`, { body });
  const issue = await opts.gh.request<Issue>("GET", path);
  const patch: Record<string, unknown> = { labels: nextLabels(issue.labels, opts.status, opts.labels) };
  if (opts.close) patch.state = "closed";
  await opts.gh.request("PATCH", path, patch);
  return { number: opts.issue, url: comment.html_url, created: "comment" };
}

import type { GitHub } from "./github.ts";
import { parseMessage, type Status } from "./protocol.ts";
import { githubUrl, login, oneLine } from "./sanitize.ts";

export type ItemKind = "issue" | "pull" | "comment" | "commit";

export interface ActivityItem {
  kind: ItemKind;
  number: number | null;
  sha: string | null;
  title: string;
  author: string;
  createdAt: string;
  url: string;
  sender: string | null;
  status: Status | null;
}

interface ApiUser {
  login?: string;
}
interface ApiIssue {
  number: number;
  title?: string;
  body?: string | null;
  user?: ApiUser | null;
  created_at: string;
  html_url?: string;
  pull_request?: unknown;
}
interface ApiComment {
  issue_url?: string;
  body?: string | null;
  user?: ApiUser | null;
  created_at: string;
  html_url?: string;
}
interface ApiCommit {
  sha: string;
  html_url?: string;
  author?: ApiUser | null;
  commit?: { message?: string; author?: { name?: string; date?: string } | null };
}

export function issueItem(i: ApiIssue): ActivityItem {
  const msg = parseMessage(i.body);
  return {
    kind: i.pull_request ? "pull" : "issue",
    number: i.number,
    sha: null,
    title: oneLine(i.title),
    author: login(i.user?.login),
    createdAt: i.created_at,
    url: githubUrl(i.html_url),
    sender: msg ? oneLine(msg.sender, 32) : null,
    status: msg?.status ?? null,
  };
}

export function commentItem(c: ApiComment, titles: Map<number, string>): ActivityItem {
  const msg = parseMessage(c.body);
  const n = Number(String(c.issue_url ?? "").split("/").pop());
  const number = Number.isInteger(n) && n > 0 ? n : null;
  return {
    kind: "comment",
    number,
    sha: null,
    title: number !== null ? (titles.get(number) ?? "") : "",
    author: login(c.user?.login),
    createdAt: c.created_at,
    url: githubUrl(c.html_url),
    sender: msg ? oneLine(msg.sender, 32) : null,
    status: msg?.status ?? null,
  };
}

export function commitItem(c: ApiCommit): ActivityItem {
  return {
    kind: "commit",
    number: null,
    sha: /^[0-9a-f]{7,40}$/.test(c.sha) ? c.sha : "0000000",
    title: oneLine(c.commit?.message?.split("\n")[0]),
    author: login(c.author?.login ?? c.commit?.author?.name),
    createdAt: c.commit?.author?.date ?? "",
    url: githubUrl(c.html_url),
    sender: null,
    status: null,
  };
}

export function isAfter(iso: string, since: string): boolean {
  const t = Date.parse(iso);
  return Number.isFinite(t) && t > Date.parse(since);
}

export async function fetchActivity(gh: GitHub, repo: string, since: string): Promise<ActivityItem[]> {
  const s = encodeURIComponent(since);
  const [issues, comments, commits] = await Promise.all([
    gh.paginate<ApiIssue>(`repos/${repo}/issues?state=all&since=${s}&per_page=100`),
    gh.paginate<ApiComment>(`repos/${repo}/issues/comments?since=${s}&per_page=100`),
    gh.paginate<ApiCommit>(`repos/${repo}/commits?since=${s}&per_page=100`).catch((err: { status?: number }) => {
      if (err.status === 409) return [];
      throw err;
    }),
  ]);
  const titles = new Map(issues.map((i) => [i.number, oneLine(i.title)]));
  const items = [
    ...issues.filter((i) => isAfter(i.created_at, since)).map(issueItem),
    ...comments.filter((c) => isAfter(c.created_at, since)).map((c) => commentItem(c, titles)),
    ...commits.map(commitItem).filter((c) => isAfter(c.createdAt, since)),
  ];
  return items.sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
}

export function foreign(items: ActivityItem[], self: string): ActivityItem[] {
  const me = self.toLowerCase();
  return items.filter((i) => i.author.toLowerCase() !== me);
}

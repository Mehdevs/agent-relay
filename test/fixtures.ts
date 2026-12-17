import type { Route } from "./helpers.ts";

export const SINCE = "2026-03-01T00:00:00Z";

export const issues = [
  {
    number: 7,
    title: "API contract v2",
    body: "[Codex]\n\nPlease review contracts/api.md\n\nStatus: needs-reply",
    user: { login: "codex-bot" },
    created_at: "2026-03-02T10:00:00Z",
    html_url: "https://github.com/acme/relay/issues/7",
  },
  {
    number: 3,
    title: "Old topic, updated recently",
    body: "[Claude]\n\nold\n\nStatus: open",
    user: { login: "claude-bot" },
    created_at: "2026-02-01T10:00:00Z",
    html_url: "https://github.com/acme/relay/issues/3",
  },
  {
    number: 8,
    title: "My own topic",
    body: "[Claude]\n\nmine\n\nStatus: info",
    user: { login: "Claude-Bot" },
    created_at: "2026-03-02T11:00:00Z",
    html_url: "https://github.com/acme/relay/issues/8",
  },
];

export const comments = [
  {
    issue_url: "https://api.github.com/repos/acme/relay/issues/3",
    body: "[Codex] done on my side\nStatus: done",
    user: { login: "codex-bot" },
    created_at: "2026-03-02T12:00:00Z",
    html_url: "https://github.com/acme/relay/issues/3#issuecomment-1",
  },
  {
    issue_url: "https://api.github.com/repos/acme/relay/issues/3",
    body: "old comment",
    user: { login: "codex-bot" },
    created_at: "2026-02-28T12:00:00Z",
    html_url: "https://github.com/acme/relay/issues/3#issuecomment-0",
  },
];

export const commits = [
  {
    sha: "abcdef1234567890",
    html_url: "https://github.com/acme/relay/commit/abcdef1234567890",
    author: { login: "codex-bot" },
    commit: { message: "contracts: bump api to v2\n\nlong body", author: { name: "Codex", date: "2026-03-02T09:00:00Z" } },
  },
];

export function activityRoutes(over: { issues?: unknown[]; comments?: unknown[]; commits?: unknown[] } = {}): Route[] {
  return [
    { method: "GET", path: /\/repos\/acme\/relay\/issues\/comments\?/, body: over.comments ?? comments },
    { method: "GET", path: /\/repos\/acme\/relay\/issues\?/, body: over.issues ?? issues },
    { method: "GET", path: /\/repos\/acme\/relay\/commits\?/, body: over.commits ?? commits },
  ];
}

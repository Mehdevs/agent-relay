import { execFile } from "node:child_process";

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

export class GitHubError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = "GitHubError";
    this.status = status;
  }
}

export interface GitHubOptions {
  token?: string;
  fetch?: FetchLike;
  baseUrl?: string;
}

export class GitHub {
  private readonly token: string | undefined;
  private readonly fetchImpl: FetchLike;
  private readonly baseUrl: string;

  constructor(opts: GitHubOptions = {}) {
    this.token = opts.token;
    this.fetchImpl = opts.fetch ?? ((url, init) => fetch(url, init));
    this.baseUrl = (opts.baseUrl ?? "https://api.github.com").replace(/\/$/, "");
  }

  private headers(): Record<string, string> {
    const h: Record<string, string> = {
      accept: "application/vnd.github+json",
      "x-github-api-version": "2022-11-28",
      "user-agent": "agent-relay",
    };
    if (this.token) h.authorization = `Bearer ${this.token}`;
    return h;
  }

  private url(path: string): string {
    return path.startsWith("https://") ? path : `${this.baseUrl}/${path.replace(/^\//, "")}`;
  }

  async raw(method: string, path: string, body?: unknown): Promise<Response> {
    const init: RequestInit = { method, headers: this.headers() };
    if (body !== undefined) {
      init.body = JSON.stringify(body);
      (init.headers as Record<string, string>)["content-type"] = "application/json";
    }
    return this.fetchImpl(this.url(path), init);
  }

  async request<T>(method: string, path: string, body?: unknown): Promise<T> {
    const res = await this.raw(method, path, body);
    if (!res.ok) {
      let detail = res.statusText;
      try {
        const data = (await res.json()) as { message?: string };
        if (data.message) detail = data.message;
      } catch {
        /* non-JSON error body */
      }
      throw new GitHubError(res.status, `GitHub ${method} ${path} failed: ${res.status} ${detail}`);
    }
    if (res.status === 204) return undefined as T;
    return (await res.json()) as T;
  }

  async paginate<T>(path: string, maxPages = 5): Promise<T[]> {
    const out: T[] = [];
    let next: string | null = path;
    for (let page = 0; next && page < maxPages; page++) {
      const res = await this.raw("GET", next);
      if (!res.ok) throw new GitHubError(res.status, `GitHub GET ${next} failed: ${res.status}`);
      out.push(...((await res.json()) as T[]));
      next = nextLink(res.headers.get("link"));
    }
    return out;
  }
}

export function nextLink(header: string | null): string | null {
  if (!header) return null;
  for (const part of header.split(",")) {
    const m = /<([^>]+)>\s*;\s*rel="next"/.exec(part);
    if (m) return m[1]!;
  }
  return null;
}

export async function resolveToken(env: NodeJS.ProcessEnv = process.env): Promise<string | undefined> {
  const fromEnv = env.AGENT_RELAY_TOKEN || env.GITHUB_TOKEN || env.GH_TOKEN;
  if (fromEnv) return fromEnv;
  return new Promise((resolve) => {
    execFile("gh", ["auth", "token"], { timeout: 5000, windowsHide: true }, (err, stdout) => {
      resolve(err ? undefined : stdout.trim() || undefined);
    });
  });
}

import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { GitHub, type FetchLike } from "../src/github.ts";

export interface Call {
  method: string;
  url: string;
  body: unknown;
  headers: Record<string, string>;
}

export interface Route {
  method: string;
  path: RegExp;
  status?: number;
  body?: unknown;
  headers?: Record<string, string>;
  reply?: (call: Call) => { status?: number; body?: unknown; headers?: Record<string, string> };
}

export function mockFetch(routes: Route[]): { fetch: FetchLike; calls: Call[] } {
  const calls: Call[] = [];
  const fetch: FetchLike = async (url, init) => {
    const call: Call = {
      method: init?.method ?? "GET",
      url,
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
      headers: (init?.headers ?? {}) as Record<string, string>,
    };
    calls.push(call);
    const route = routes.find((r) => r.method === call.method && r.path.test(url));
    if (!route) throw new Error(`Unmocked request: ${call.method} ${url}`);
    const r = route.reply ? route.reply(call) : route;
    const status = r.status ?? 200;
    const body = status === 204 ? null : JSON.stringify(r.body ?? {});
    return new Response(body, { status, headers: { "content-type": "application/json", ...(r.headers ?? {}) } });
  };
  return { fetch, calls };
}

export function mockGitHub(routes: Route[]): { gh: GitHub; calls: Call[] } {
  const { fetch, calls } = mockFetch(routes);
  return { gh: new GitHub({ token: "test-token", fetch }), calls };
}

export function tempState(): string {
  return join(mkdtempSync(join(tmpdir(), "agent-relay-")), "state.json");
}

export const REPO = "acme/relay";

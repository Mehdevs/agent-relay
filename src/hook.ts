import type { GitHub } from "./github.ts";
import { inbox } from "./inbox.ts";
import { renderAgentContext } from "./render.ts";

const EVENTS = new Set(["SessionStart", "UserPromptSubmit"]);

export function hookEventName(stdin: string): string {
  try {
    const name = (JSON.parse(stdin || "{}") as { hook_event_name?: unknown }).hook_event_name;
    if (typeof name === "string" && EVENTS.has(name)) return name;
  } catch {
    /* hooks must never fail on malformed input */
  }
  return "UserPromptSubmit";
}

export async function claudeHook(opts: {
  stdin: string;
  gh: GitHub;
  repo: string;
  self: string;
  statePath: string;
  now?: () => Date;
}): Promise<string> {
  const items = await inbox({ ...opts, ack: true });
  const context = renderAgentContext(items, opts.repo);
  if (!context) return "";
  return JSON.stringify({
    hookSpecificOutput: { hookEventName: hookEventName(opts.stdin), additionalContext: context },
  });
}

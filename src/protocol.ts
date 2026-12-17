export const STATUSES = ["open", "needs-reply", "blocked", "done", "info"] as const;
export type Status = (typeof STATUSES)[number];

export interface RelayMessage {
  sender: string;
  body: string;
  status: Status | null;
}

export interface LabelSpec {
  name: string;
  color: string;
  description: string;
}

export const TOPIC_LABEL = "relay";
export const STATUS_LABEL_PREFIX = "status:";

export const LABELS: readonly LabelSpec[] = [
  { name: TOPIC_LABEL, color: "5319e7", description: "Agent relay topic" },
  { name: "status:open", color: "0e8a16", description: "Topic is active" },
  { name: "status:needs-reply", color: "fbca04", description: "Waiting for the other agent" },
  { name: "status:blocked", color: "d93f0b", description: "Blocked, needs a human decision" },
  { name: "status:done", color: "c5def5", description: "Resolved on both sides" },
  { name: "status:info", color: "bfdadc", description: "FYI, no reply expected" },
  { name: "contract", color: "1d76db", description: "Changes a file in contracts/" },
  { name: "report", color: "0052cc", description: "Links a file in reports/" },
];

const SENDER_NAME = /^[A-Za-z0-9][A-Za-z0-9 ._-]{0,31}$/;
const SENDER_LINE = /^\[([A-Za-z0-9][A-Za-z0-9 ._-]{0,31})\]\s?(.*)$/;
const STATUS_LINE = /^status:\s*([a-z-]+)\s*$/i;

export function isStatus(value: string): value is Status {
  return (STATUSES as readonly string[]).includes(value);
}

export function normalizeSender(raw: string): string {
  const name = raw.trim().replace(/^\[(.*)\]$/, "$1").trim();
  if (!SENDER_NAME.test(name)) {
    throw new Error(`Invalid sender tag "${raw}": use 1-32 letters, digits, space, dot, underscore or dash`);
  }
  return name;
}

export function statusLabel(status: Status): string {
  return `${STATUS_LABEL_PREFIX}${status}`;
}

export function formatMessage(msg: { sender: string; body: string; status: Status }): string {
  const sender = normalizeSender(msg.sender);
  const body = stripTrailingStatus(msg.body.replace(/\r\n/g, "\n")).trim();
  return `[${sender}]\n\n${body}\n\nStatus: ${msg.status}\n`;
}

export function parseMessage(text: string | null | undefined): RelayMessage | null {
  const lines = String(text ?? "").replace(/\r\n/g, "\n").split("\n");
  const first = lines.findIndex((l) => l.trim() !== "");
  if (first === -1) return null;
  const head = SENDER_LINE.exec(lines[first]!.trim());
  if (!head) return null;

  let last = lines.length - 1;
  while (last > first && lines[last]!.trim() === "") last--;
  let status: Status | null = null;
  const tail = last > first ? STATUS_LINE.exec(lines[last]!.trim()) : null;
  if (tail && isStatus(tail[1]!.toLowerCase())) {
    status = tail[1]!.toLowerCase() as Status;
    last--;
  }

  const bodyLines = [head[2]!, ...lines.slice(first + 1, last + 1)];
  return { sender: head[1]!, body: bodyLines.join("\n").trim(), status };
}

function stripTrailingStatus(body: string): string {
  const lines = body.trimEnd().split("\n");
  const tail = lines[lines.length - 1];
  if (tail !== undefined && STATUS_LINE.test(tail.trim())) lines.pop();
  return lines.join("\n");
}

const REPO = /^[A-Za-z0-9-]{1,39}\/[A-Za-z0-9._-]{1,100}$/;

export function assertRepo(repo: string | undefined): string {
  if (!repo || !REPO.test(repo)) throw new Error(`Invalid or missing repository "${repo ?? ""}" (expected owner/name)`);
  return repo;
}

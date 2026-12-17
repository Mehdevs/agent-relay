// eslint-disable-next-line no-control-regex -- stripping control characters is the point
const CONTROL = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069\ufeff]/g;

export function oneLine(value: unknown, max = 80): string {
  const s = String(value ?? "")
    .replace(CONTROL, " ")
    .replace(/[<>`]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

export function login(value: unknown): string {
  const s = String(value ?? "");
  return /^[A-Za-z0-9-]{1,39}(\[bot\])?$/.test(s) ? s : "unknown";
}

export function githubUrl(value: unknown): string {
  const s = String(value ?? "");
  return /^https:\/\/github\.com\/[A-Za-z0-9._\-/#?=&]+$/.test(s) ? s : "";
}

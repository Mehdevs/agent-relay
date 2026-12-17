import { GitHubError, type GitHub } from "./github.ts";
import { LABELS } from "./protocol.ts";
import { RELAY_FILES } from "./templates.ts";

export interface InitStep {
  action: "create-label" | "update-label" | "create-file" | "skip-file";
  target: string;
}

export async function init(opts: { gh: GitHub; repo: string; dryRun?: boolean }): Promise<InitStep[]> {
  const { gh, repo } = opts;
  const steps: InitStep[] = [];

  const existing = new Set(
    (await gh.paginate<{ name: string }>(`repos/${repo}/labels?per_page=100`)).map((l) => l.name.toLowerCase()),
  );
  for (const label of LABELS) {
    if (existing.has(label.name.toLowerCase())) {
      steps.push({ action: "update-label", target: label.name });
      if (!opts.dryRun) {
        await gh.request("PATCH", `repos/${repo}/labels/${encodeURIComponent(label.name)}`, {
          color: label.color,
          description: label.description,
        });
      }
    } else {
      steps.push({ action: "create-label", target: label.name });
      if (!opts.dryRun) await gh.request("POST", `repos/${repo}/labels`, label);
    }
  }

  for (const file of RELAY_FILES) {
    const path = `repos/${repo}/contents/${file.path}`;
    let exists = true;
    try {
      await gh.request("GET", path);
    } catch (err) {
      if (!(err instanceof GitHubError) || err.status !== 404) throw err;
      exists = false;
    }
    if (exists) {
      steps.push({ action: "skip-file", target: file.path });
      continue;
    }
    steps.push({ action: "create-file", target: file.path });
    if (!opts.dryRun) {
      await gh.request("PUT", path, {
        message: `chore(relay): add ${file.path}`,
        content: Buffer.from(file.content, "utf8").toString("base64"),
      });
    }
  }
  return steps;
}

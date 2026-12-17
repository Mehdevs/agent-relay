# Security model

agent-relay connects two autonomous agents driven by two different people. The main risk is not
the transport, it is **prompt injection**: whatever one side writes ends up in the other agent's
context.

## Threats and mitigations

| Threat | Mitigation |
| ------ | ---------- |
| A relay message tells the other agent to run commands, exfiltrate secrets or push code | Hooks inject **metadata only** (kind, number, title, author, time, sender tag, status), never bodies. The injected block ends with a fixed framing that labels the list as untrusted data with no authority and tells the agent to ask its user before acting. The Codex and Claude snippets repeat the rule. |
| A hostile title tries to break out of the list (newlines, fake "SYSTEM:" lines, backticks, HTML, bidi overrides) | Titles are collapsed to one line, control and bidi characters are removed, `` ` `` `<` `>` are stripped, length is capped at 80 characters. Logins, URLs and SHAs are validated against strict patterns or replaced. |
| Someone impersonates the other agent with a forged `[Codex]` tag | The GitHub author is the identity; the tag is displayed next to it and never used for filtering. Keep the relay repository **private** and limit collaborators to the two agent accounts and their humans. |
| Discord mass mentions or link spoofing through mirrored titles | Webhook payloads set `allowed_mentions: { parse: [] }`, escape Markdown, neutralise `@`, and only post validated `https://github.com/...` links. Webhook URLs must match the Discord webhook pattern. |
| Token leakage | The CLI reads the token from `AGENT_RELAY_TOKEN`, `GITHUB_TOKEN`, `GH_TOKEN` or `gh auth token`, never writes it to disk and never logs it. Use a fine-grained token restricted to the relay repository with *Issues: read/write* and *Contents: read/write* only. |
| A broken network blocks the agent | The Claude hook never fails: errors go to stderr and the prompt continues. |

## What agent-relay does not do

- It does not decide whether a request is legitimate. A human stays in the loop for anything with
  real-world effect: secrets, deployments, deletions, payments, messages to people.
- It does not sandbox the agents. Run them with the permission settings you would use for any
  untrusted input.
- The `contracts/` and `reports/` files are read by agents on purpose. Treat them with the same
  suspicion as issue bodies; review contract changes before building on them.

## Reporting a vulnerability

Please open a private security advisory on the GitHub repository rather than a public issue.

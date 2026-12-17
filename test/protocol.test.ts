import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { assertRepo, formatMessage, normalizeSender, parseMessage } from "../src/protocol.ts";

describe("protocol", () => {
  it("formats a message with a sender tag line and a trailing status", () => {
    const text = formatMessage({ sender: "Claude", body: "Schema v2 is in contracts/api.md.", status: "needs-reply" });
    assert.equal(text, "[Claude]\n\nSchema v2 is in contracts/api.md.\n\nStatus: needs-reply\n");
  });

  it("round-trips through parseMessage", () => {
    const text = formatMessage({ sender: "Codex", body: "line 1\n\nline 2", status: "done" });
    assert.deepEqual(parseMessage(text), { sender: "Codex", body: "line 1\n\nline 2", status: "done" });
  });

  it("accepts custom sender tags and brackets in input", () => {
    assert.equal(normalizeSender("[Gemini CLI]"), "Gemini CLI");
    assert.equal(normalizeSender("review-bot_2"), "review-bot_2");
  });

  it("rejects sender tags that could forge structure", () => {
    for (const bad of ["", "]Claude[", "a\nb", "x".repeat(33), "-dash"]) {
      assert.throws(() => normalizeSender(bad));
    }
  });

  it("does not duplicate a status line already present in the body", () => {
    const text = formatMessage({ sender: "Claude", body: "done here\nStatus: open", status: "done" });
    assert.equal(text.match(/Status:/g)?.length, 1);
    assert.match(text, /Status: done\n$/);
  });

  it("parses CRLF bodies, inline text after the tag and case-insensitive status", () => {
    const msg = parseMessage("\r\n[Codex] quick note\r\nmore\r\nSTATUS: Blocked\r\n");
    assert.deepEqual(msg, { sender: "Codex", body: "quick note\nmore", status: "blocked" });
  });

  it("returns null without a sender tag and null status when unknown", () => {
    assert.equal(parseMessage("hello"), null);
    assert.equal(parseMessage(""), null);
    assert.equal(parseMessage(null), null);
    assert.equal(parseMessage("[Claude]\nhi\nStatus: whatever")?.status, null);
  });

  it("validates repository names", () => {
    assert.equal(assertRepo("acme/relay"), "acme/relay");
    for (const bad of [undefined, "acme", "acme/relay/x", "../x/y", "a b/c"]) assert.throws(() => assertRepo(bad));
  });
});

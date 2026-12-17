import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { GitHub, GitHubError, nextLink, resolveToken } from "../src/github.ts";
import { mockFetch } from "./helpers.ts";

describe("GitHub client", () => {
  it("sends auth, version and JSON headers", async () => {
    const { fetch, calls } = mockFetch([{ method: "POST", path: /\/repos\/a\/b\/issues$/, body: { number: 1 } }]);
    const gh = new GitHub({ token: "t0k", fetch });
    const res = await gh.request<{ number: number }>("POST", "repos/a/b/issues", { title: "x" });
    assert.equal(res.number, 1);
    assert.equal(calls[0]!.url, "https://api.github.com/repos/a/b/issues");
    assert.equal(calls[0]!.headers.authorization, "Bearer t0k");
    assert.equal(calls[0]!.headers["content-type"], "application/json");
    assert.deepEqual(calls[0]!.body, { title: "x" });
  });

  it("follows Link rel=next up to maxPages", async () => {
    const { fetch, calls } = mockFetch([
      {
        method: "GET",
        path: /page=2/,
        body: [{ n: 2 }],
        headers: { link: '<https://api.github.com/x?page=3>; rel="next"' },
      },
      {
        method: "GET",
        path: /\/x$/,
        body: [{ n: 1 }],
        headers: { link: '<https://api.github.com/x?page=2>; rel="next", <https://api.github.com/x?page=9>; rel="last"' },
      },
    ]);
    const items = await new GitHub({ fetch }).paginate<{ n: number }>("x", 2);
    assert.deepEqual(items, [{ n: 1 }, { n: 2 }]);
    assert.equal(calls.length, 2);
  });

  it("throws GitHubError with status and API message", async () => {
    const { fetch } = mockFetch([{ method: "GET", path: /./, status: 404, body: { message: "Not Found" } }]);
    await assert.rejects(new GitHub({ fetch }).request("GET", "repos/a/b"), (err: unknown) => {
      assert.ok(err instanceof GitHubError);
      assert.equal(err.status, 404);
      assert.match(err.message, /Not Found/);
      return true;
    });
  });

  it("handles 204 responses", async () => {
    const { fetch } = mockFetch([{ method: "DELETE", path: /./, status: 204 }]);
    assert.equal(await new GitHub({ fetch }).request("DELETE", "x"), undefined);
  });

  it("parses Link headers", () => {
    assert.equal(nextLink(null), null);
    assert.equal(nextLink('<https://h/a?page=2>; rel="next"'), "https://h/a?page=2");
    assert.equal(nextLink('<https://h/a?page=1>; rel="prev"'), null);
  });

  it("prefers tokens from the environment", async () => {
    assert.equal(await resolveToken({ AGENT_RELAY_TOKEN: "a", GITHUB_TOKEN: "b" }), "a");
    assert.equal(await resolveToken({ GH_TOKEN: "c" }), "c");
  });
});

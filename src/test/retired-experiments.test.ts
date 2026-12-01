// @vitest-environment node
import { expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import ts from "typescript";

const endpoints = ["generate-avatar", "process-clothing-image", "render-3d-clothing", "dress-digital-human"];

async function invoke(slug: string, token?: string, method = "POST") {
  const source = readFileSync(resolve(`supabase/functions/${slug}/index.ts`), "utf8")
    .replace(/^import .*from "https:[^\n]+\n/gm, "");
  const js = ts.transpile(source, { target: ts.ScriptTarget.ES2022 });
  let handler!: (request: Request) => Promise<Response>;
  const provider = vi.fn(() => { throw new Error("Retired feature reached a paid provider"); });
  new Function("Deno", "createClient", "fetch", js)(
    { serve: (value: typeof handler) => { handler = value; }, env: { get: () => "fixture-only" } },
    () => ({ auth: { getUser: async (jwt: string) => ({
      data: { user: jwt === "valid-user" ? { id: "disposable-user" } : null },
      error: jwt === "valid-user" ? null : new Error("Unauthorized"),
    }) } }),
    provider,
  );
  const response = await handler(new Request("https://local.test", {
    method,
    headers: token ? { authorization: `Bearer ${token}` } : {},
    ...(method === "POST" ? { body: "not-even-json" } : {}),
  }));
  expect(provider).not.toHaveBeenCalled();
  return response;
}

it.each(endpoints)("%s rejects unauthenticated requests before processing uploaded content", async slug => {
  expect((await invoke(slug)).status).toBe(401);
});
it.each(endpoints)("%s rejects anonymous and expired credentials", async slug => {
  expect((await invoke(slug, "anonymous-key")).status).toBe(401);
});
it.each(endpoints)("%s gives authenticated users an explicit unavailable response without AI requests", async slug => {
  const response = await invoke(slug, "valid-user");
  expect(response.status).toBe(410);
  expect((await response.json()).error).toMatch(/当前版本|本机抠图/);
});
it.each(endpoints)("%s keeps CORS preflight working", async slug => {
  const response = await invoke(slug, undefined, "OPTIONS");
  expect(response.status).toBe(200);
  expect(response.headers.get("access-control-allow-origin")).toBe("*");
});

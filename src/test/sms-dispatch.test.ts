// @vitest-environment node
import { expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { webcrypto } from "node:crypto";
import ts from "typescript";

async function handlerFor(providerCode: string, active = false) {
  const source = readFileSync(resolve("supabase/functions/send-sms-code/index.ts"), "utf8")
    .replace(/^import .*from "https:[^\n]+\n/gm, "");
  const js = ts.transpile(source, { target: ts.ScriptTarget.ES2022 });
  const removed = vi.fn(async () => ({ error: null }));
  const table = {
    select: () => ({ eq: () => ({ gt: () => ({ limit: async () => ({ data: active ? [{ id: "existing-code" }] : [] }) }) }) }),
    insert: () => ({ select: () => ({ single: async () => ({ data: { id: "new-reservation" }, error: null }) }) }),
    delete: () => ({ eq: removed }),
  };
  let handler!: (req: Request) => Promise<Response>;
  const provider = vi.fn(async () => new Response(JSON.stringify({ Code: providerCode, Message: "test provider response" })));
  new Function("serve", "createClient", "Deno", "crypto", "fetch", js)(
    (h: typeof handler) => { handler = h; },
    () => ({ from: () => table }),
    { env: { get: () => btoa("test-config") } },
    webcrypto, provider,
  );
  const response = await handler(new Request("https://local.test", { method: "POST", body: JSON.stringify({ phone: "19900000001" }) }));
  return { response, removed, provider };
}
it("removes only the new reservation when the SMS gateway rejects dispatch", async () => {
  const { response, removed } = await handlerFor("isv.TEST_FAILURE");
  expect(response.status).toBe(502);
  expect((await response.json()).ok).toBe(false);
  expect(removed).toHaveBeenCalledWith("id", "new-reservation");
});
it("keeps the valid code only after the gateway accepts dispatch", async () => {
  const { response, removed, provider } = await handlerFor("OK");
  expect(response.status).toBe(200);
  expect((await response.json()).ok).toBe(true);
  expect(provider).toHaveBeenCalledOnce();
  expect(removed).not.toHaveBeenCalled();
});

it("does not dispatch again while an existing code is valid", async () => {
  const { response, provider } = await handlerFor("OK", true);
  expect((await response.json()).alreadySent).toBe(true);
  expect(provider).not.toHaveBeenCalled();
});

it("shows a user-facing service message for provider balance failure", async () => {
  const { response, removed } = await handlerFor("isv.AMOUNT_NOT_ENOUGH");
  const result = await response.json();
  expect(result.error).toBe("短信服务暂不可用，请稍后重试，或使用密码登录");
  expect(result.error).not.toContain("AMOUNT_NOT_ENOUGH");
  expect(removed).toHaveBeenCalledWith("id", "new-reservation");
});

import { beforeEach, expect, it, vi } from "vitest";
import { saveSettings } from "@/lib/store";
import { setCloudSyncEnabled } from "@/lib/syncPreference";
const auth = vi.hoisted(() => ({ getSession: vi.fn() }));
vi.mock("@/lib/supabase", () => ({ sb: { auth } }));
import { syncDelete } from "@/lib/sync";

beforeEach(() => { localStorage.clear(); vi.clearAllMocks(); });
it("retains a deletion made with sync disabled and removes its pending upload", async () => {
  saveSettings({ priceVisible: true, activeProfileId: "account-a" });
  setCloudSyncEnabled(false);
  localStorage.setItem("sk_pending_wardrobe_account-a", '["deleted-item","other-item"]');
  await syncDelete("deleted-item");
  expect(JSON.parse(localStorage.getItem("sk_deleted_ids_account-a")!)).toEqual(["deleted-item"]);
  expect(JSON.parse(localStorage.getItem("sk_pending_wardrobe_account-a")!)).toEqual(["other-item"]);
  expect(auth.getSession).not.toHaveBeenCalled();
});
it("retains the deletion in its original account if the account changes while obtaining the session", async () => {
  saveSettings({ priceVisible: true, activeProfileId: "account-a" });
  auth.getSession.mockImplementation(async () => {
    saveSettings({ priceVisible: true, activeProfileId: "account-b" });
    return { data: { session: { user: { id: "account-b" } } } };
  });
  await syncDelete("deleted-item");
  expect(JSON.parse(localStorage.getItem("sk_deleted_ids_account-a")!)).toEqual(["deleted-item"]);
  expect(localStorage.getItem("sk_deleted_ids_account-b")).toBeNull();
});

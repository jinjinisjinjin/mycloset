import { beforeEach, expect, it, vi } from "vitest";
import { saveSettings, saveWardrobe, type ClothingItem } from "@/lib/store";
import { setCloudSyncEnabled } from "@/lib/syncPreference";
const database = vi.hoisted(() => ({ from: vi.fn() }));
const auth = vi.hoisted(() => ({ getSession: vi.fn() }));
vi.mock("@/lib/supabase", () => ({ sb: { auth, from: database.from, rpc: async () => ({data:true,error:null}) } }));
import { syncDelete, syncLoad } from "@/lib/sync";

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

it("retains an old local wardrobe when its first cloud response is empty", async () => {
  saveSettings({ priceVisible: true, activeProfileId: "account-a" });
  const original = { id: "legacy-item", imageUrl:"", category: "上衣", tags: [], price: 0, tempRange: [10, 25], addedAt: "2026-12-01" } as ClothingItem;
  saveWardrobe([original]);
  auth.getSession.mockResolvedValue({ data: { session: { user: { id: "account-a" } } } });
  database.from.mockReturnValue({ select: () => ({ eq: () => ({ order: () => ({ range: async () => ({ data: [], error: null }) }) }) }) });
  expect(await syncLoad()).toEqual([original]);
  expect(JSON.parse(localStorage.getItem("sk_pending_wardrobe_account-a")!)).toEqual([original.id]);
});
it("reflects cloud-side deletion once an established wardrobe has no local changes", async () => {
  saveSettings({ priceVisible: true, activeProfileId: "account-a" });
  saveWardrobe([{ id: "previously-synced", category:"上衣", imageUrl:"", tags:[], price:0, tempRange:[10,25], addedAt:"2026-12-01" } as ClothingItem]);
  localStorage.setItem("sk_wardrobe_sync_initialized_account-a", "true");
  auth.getSession.mockResolvedValue({ data: { session: { user: { id: "account-a" } } } });
  database.from.mockReturnValue({ select: () => ({ eq: () => ({ order: () => ({ range: async () => ({ data: [], error: null }) }) }) }) });
  expect(await syncLoad()).toEqual([]);
});

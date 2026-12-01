import { beforeEach, expect, it, vi } from "vitest";
const backend = vi.hoisted(() => ({ from: vi.fn() }));
vi.mock("@/lib/supabase", () => ({ sb: { from: backend.from, auth: { getSession: async () => ({ data: { session: { user: { id: "account-a" } } } }) } }, TABLES: { OUTFITS: "outfits", FAVORITES: "favorites" } }));
import { getOutfits, getFavorites, hasPendingRecords } from "@/lib/storage";
import { saveSettings, saveOutfits, saveFavorites } from "@/lib/store";
beforeEach(() => { localStorage.clear(); vi.clearAllMocks(); saveSettings({ activeProfileId: "account-a", priceVisible: true }); });
it("preserves legacy local outfit records before the first cloud read", async () => {
  const records = [{ date: "2026-12-01", items: [] }];
  saveOutfits(records);
  expect(await getOutfits()).toEqual(records);
  expect(hasPendingRecords("outfits")).toBe(true);
  expect(backend.from).not.toHaveBeenCalled();
});
it("preserves legacy favorites before the first cloud read", async () => {
  const records = [{ date: "2026-12-01", items: [], thumbnail: "", favoritedAt: "2026-12-01T10:00:00Z" }];
  saveFavorites(records);
  expect(await getFavorites()).toEqual(records);
  expect(hasPendingRecords("favorites")).toBe(true);
  expect(backend.from).not.toHaveBeenCalled();
});

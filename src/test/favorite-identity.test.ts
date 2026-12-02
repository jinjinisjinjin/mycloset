import { beforeEach, expect, it, vi } from "vitest";
import type { ClothingItem, FavoriteRecord } from "@/lib/store";

const backend = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@/lib/supabase", () => ({
  sb: { rpc: backend.rpc, auth: { getSession: async () => ({ data: { session: { user: { id: "account-a" } } } }) } },
  TABLES: { OUTFITS: "outfits", FAVORITES: "favorites" },
}));
import { favoriteRecordKey, matchesFavorite } from "@/lib/favoriteIdentity";
import { saveFavorites as saveCloudFavorites, hasPendingRecords } from "@/lib/storage";
import { saveFavorites, loadFavorites, saveSettings } from "@/lib/store";

const item = (id: string) => ({ id, category: "上衣", imageUrl:"", tags:[], price:0, tempRange:[10,25], addedAt:"2026-12-01" } as ClothingItem);
const first: FavoriteRecord = { date: "2026-12-01", favoritedAt: "2026-12-01T08:00:00.000Z", items: [item("shirt")], thumbnail: "first" };
const second: FavoriteRecord = { date: first.date, favoritedAt: "2026-12-01T09:00:00.000Z", items: [item("dress")], thumbnail: "second" };

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  saveSettings({ activeProfileId: "account-a", priceVisible: true });
  backend.rpc.mockImplementation(async (name) => name==="is_current_session_active" ? {data:true,error:null} : {error:null});
});

it("distinguishes different favorites from the same day", () => {
  expect(favoriteRecordKey(first)).not.toBe(favoriteRecordKey(second));
  expect(matchesFavorite(first, [item("dress")])).toBe(false);
  expect(matchesFavorite(second, [item("dress")])).toBe(true);
});

it("recognizes an outfit regardless of selection order, including scene and season", () => {
  const favorite = { ...first, items: [item("shirt"), item("shoe")], scene: "通勤", season: "冬" };
  expect(matchesFavorite(favorite, [item("shoe"), item("shirt")], "通勤", "冬")).toBe(true);
  expect(matchesFavorite(favorite, [item("shoe"), item("shirt")], "约会", "冬")).toBe(false);
  expect(matchesFavorite(favorite, [], "通勤", "冬")).toBe(false);
});

it("deletes only the selected favorite rather than every favorite from that date", async () => {
  saveFavorites([first, second]);
  await saveCloudFavorites([second]);
  expect(backend.rpc).toHaveBeenCalledWith("save_account_records", expect.objectContaining({
    record_kind: "favorites", records: [second], deleted_dates: [first.favoritedAt],
  }));
  expect(loadFavorites()).toEqual([second]);
  expect(hasPendingRecords("favorites")).toBe(false);
});

it("keeps an exact offline deletion pending, and cancels it if that favorite is restored", async () => {
  saveFavorites([first, second]);
  backend.rpc.mockImplementation(async name => name==="is_current_session_active" ? {data:true,error:null} : {error:{message:"private database details"}});
  const failure = await saveCloudFavorites([second]).catch(error => error);
  expect(failure.message).toContain("本机记录已保留");
  expect(failure.message).not.toContain("private database details");
  expect(loadFavorites()).toEqual([second]);
  expect(hasPendingRecords("favorites")).toBe(true);
  backend.rpc.mockImplementation(async name => name==="is_current_session_active" ? {data:true,error:null} : {error:null});
  await saveCloudFavorites([first, second]);
  expect(backend.rpc).toHaveBeenLastCalledWith("save_account_records", expect.objectContaining({
    records: [first, second], deleted_dates: [],
  }));
  expect(hasPendingRecords("favorites")).toBe(false);
});

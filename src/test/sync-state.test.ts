import { beforeEach, expect, it, vi } from "vitest";
import { getActiveProfile, saveSettings, saveProfiles, migrateAccountScope } from "@/lib/store";
import { isCloudSyncEnabled, setCloudSyncEnabled } from "@/lib/syncPreference";

beforeEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

it("keeps the sync setting per account across navigation and reloads", () => {
  saveSettings({ priceVisible: true, activeProfileId: "account-a" });
  expect(setCloudSyncEnabled(false)).toBe(true);
  expect(isCloudSyncEnabled()).toBe(false);
  saveSettings({ priceVisible: true, activeProfileId: "account-b" });
  expect(isCloudSyncEnabled()).toBe(true);
  saveSettings({ priceVisible: true, activeProfileId: "account-a" });
  expect(isCloudSyncEnabled()).toBe(false);
});

it("does not display a previous account profile when the active profile is missing", () => {
  saveProfiles([{ id: "account-a", name: "Private A" }]);
  saveSettings({ priceVisible: true, activeProfileId: "account-b" });
  expect(getActiveProfile()).toEqual({ id: "account-b", name: "自己" });
});


it("preserves legacy phone data when adopting the canonical account scope", () => {
  localStorage.setItem("sk_wardrobe_+8619900000001", '[{"id":"legacy-item"}]');
  localStorage.setItem("sk_wardrobe_other", '[{"id":"private-other"}]');
  migrateAccountScope(["19900000001", "+8619900000001"], "8619900000001");
  expect(localStorage.getItem("sk_wardrobe_8619900000001")).toBe('[{"id":"legacy-item"}]');
  expect(localStorage.getItem("sk_wardrobe_+8619900000001")).toBe('[{"id":"legacy-item"}]');
  expect(localStorage.getItem("sk_wardrobe_other")).toBe('[{"id":"private-other"}]');
});

import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  native: vi.fn(() => false),
  keys: vi.fn(async () => ({ keys: ["sk_auth_session"] })),
  remove: vi.fn(async () => {}),
  clearImages: vi.fn(async () => {}),
}));
vi.mock("@capacitor/core", () => ({ Capacitor: { isNativePlatform: mocks.native } }));
vi.mock("@capacitor/preferences", () => ({ Preferences: { keys: mocks.keys, remove: mocks.remove } }));
vi.mock("@/lib/imageCache", () => ({ clearAllImageCache: mocks.clearImages }));

vi.mock("@/lib/nativeDataProtection", () => ({NativeDataProtection:{clearSessions:async()=>{}}}));
vi.mock("@/lib/recoveryJournal", () => ({clearRecoverySnapshots:async()=>{}}));

import { clearAllLocalAccountData } from "@/lib/accountDeletion";

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  mocks.native.mockReturnValue(false);
  mocks.clearImages.mockResolvedValue(undefined);
});

it("clears business records and the SDK token while preserving unrelated keys", async () => {
  for (const key of ["sk_wardrobe_old", "sk_auth_session", "sb-example-auth-token", "wardrobe_photo_guide_seen"]) {
    localStorage.setItem(key, "private data");
  }
  localStorage.setItem("unrelated", "keep");
  expect(await clearAllLocalAccountData()).toBe(true);
  expect(Object.keys(localStorage)).toEqual(["unrelated"]);
  expect(mocks.clearImages).toHaveBeenCalledOnce();
});

it("clears native preferences as well as browser storage", async () => {
  mocks.native.mockReturnValue(true);
  expect(await clearAllLocalAccountData()).toBe(true);
  expect(mocks.remove).toHaveBeenCalledWith({ key: "sk_auth_session" });
});

it("reports a failed image cleanup instead of claiming full success", async () => {
  mocks.clearImages.mockRejectedValueOnce(new Error("database unavailable"));
  expect(await clearAllLocalAccountData()).toBe(false);
});

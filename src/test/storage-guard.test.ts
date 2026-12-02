import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { safeSetItem, setQuotaToastHandler } from "@/lib/storageGuard";
import { loadFavorites, type FavoriteRecord } from "@/lib/store";

describe("localStorage 存储保护", () => {
  beforeEach(() => {
    localStorage.clear();
    setQuotaToastHandler(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("正常写入会明确返回成功", () => {
    expect(safeSetItem("test-key", "value")).toBe(true);
    expect(localStorage.getItem("test-key")).toBe("value");
  });

  it("容量不足时会清完全部可重建缓存后重试", () => {
    localStorage.setItem("sk_model_cache_a", "a");
    localStorage.setItem("sk_model_cache_b", "b");
    const originalSetItem = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, "setItem")
      .mockImplementationOnce(() => {
        throw new DOMException("quota exceeded", "QuotaExceededError");
      })
      .mockImplementation(function (key: string, value: string) {
        return originalSetItem.call(this, key, value);
      });

    expect(safeSetItem("important", "kept")).toBe(true);
    expect(localStorage.getItem("important")).toBe("kept");
    expect(localStorage.getItem("sk_model_cache_a")).toBeNull();
    expect(localStorage.getItem("sk_model_cache_b")).toBeNull();
  });

  it("清理后仍无法写入时返回失败且不谎报已保存", () => {
    const toast = vi.fn();
    setQuotaToastHandler(toast);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("quota exceeded", "QuotaExceededError");
    });

    expect(safeSetItem("important", "lost")).toBe(false);
    expect(toast).toHaveBeenCalledWith(expect.stringContaining("本次更改未保存"));
    expect(toast).not.toHaveBeenCalledWith(expect.stringContaining("已保存至云端"));
  });
  it("migrates favorites only after the scoped copy is written", () => {
    const records: FavoriteRecord[] = [{
      date: "2026-07-19",
      items: [],
      thumbnail: "",
      favoritedAt: "2026-07-19T00:00:00.000Z",
    }];
    localStorage.setItem("sk_favorites", JSON.stringify(records));

    expect(loadFavorites()).toEqual(records);
    expect(localStorage.getItem("sk_favorites")).toBeNull();
    expect(localStorage.getItem("sk_favorites_default")).toBe(JSON.stringify(records));
  });

  it("keeps legacy favorites when the scoped write fails", () => {
    const records: FavoriteRecord[] = [{
      date: "2026-07-19",
      items: [],
      thumbnail: "",
      favoritedAt: "2026-07-19T00:00:00.000Z",
    }];
    const payload = JSON.stringify(records);
    localStorage.setItem("sk_favorites", payload);
    const originalSetItem = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (key: string, value: string) {
      if (key === "sk_favorites_default") {
        throw new DOMException("quota exceeded", "QuotaExceededError");
      }
      return originalSetItem.call(this, key, value);
    });

    expect(loadFavorites()).toEqual(records);
    expect(localStorage.getItem("sk_favorites")).toBe(payload);
    expect(localStorage.getItem("sk_favorites_default")).toBeNull();
  });
});

it("never removes a sole local avatar or unverified legacy photo when storage fills up",()=>{
 localStorage.clear();localStorage.setItem("sk_profiles",JSON.stringify([{id:"default",name:"自己",avatarUrl:"data:image/png;base64,original"}]));localStorage.setItem("sk_img_legacy","sole image");
 const before=localStorage.getItem("sk_profiles");vi.spyOn(Storage.prototype,"setItem").mockImplementation(()=>{throw new DOMException("quota","QuotaExceededError")});
 expect(safeSetItem("record","new")).toBe(false);expect(localStorage.getItem("sk_profiles")).toBe(before);expect(localStorage.getItem("sk_img_legacy")).toBe("sole image");vi.restoreAllMocks();
});

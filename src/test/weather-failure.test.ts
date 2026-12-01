import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { getWeather } from "@/lib/weather";
beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal("navigator", { geolocation: { getCurrentPosition: (_ok: unknown, fail: (e: Error) => void) => fail(new Error("denied")) } });
});
afterEach(() => { vi.unstubAllGlobals(); });
it("reports unavailable weather rather than fabricating a temperature on service failure", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 503 }));
  await expect(getWeather()).rejects.toThrow("天气暂不可用");
  expect(localStorage.getItem("sk_weather2")).toBeNull();
});
it("identifies actual weather for a default city when location permission is denied", async () => {
  vi.stubGlobal("fetch", vi.fn().mockImplementation(async (url: string) => url.includes("open-meteo")
    ? { ok: true, json: async () => ({ current_weather: { temperature: 3, weathercode: 1 } }) }
    : { ok: false }));
  const result = await getWeather();
  expect(result.current.temp).toBe(3);
  expect(result.current.city).toContain("默认");
  expect(result.current.locationFallback).toBe(true);
  expect(result.current.advice).toContain("定位失败");
});

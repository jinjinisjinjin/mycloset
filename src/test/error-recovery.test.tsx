import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import ErrorBoundary from "@/components/ErrorBoundary";

const originalLocation = window.location;
const reload = vi.fn();

function BrokenPage(): never { throw new Error("Page rendering failed"); }

beforeEach(() => {
  reload.mockClear();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubGlobal("requestAnimationFrame", () => 1);
  Object.defineProperty(window, "location", {
    configurable: true,
    value: { hash: "#/broken", reload },
  });
});
afterEach(() => {
  cleanup();
  Object.defineProperty(window, "location", { configurable: true, value: originalLocation });
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("recovers a crashed page by reloading the home route and preserves saved data", () => {
  localStorage.setItem("recovery-test-saved-data", "keep");
  render(<ErrorBoundary><BrokenPage /></ErrorBoundary>);
  expect(screen.getByText("页面出了一点小问题")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "返回首页" }));
  expect(window.location.hash).toBe("#/");
  expect(reload).toHaveBeenCalledOnce();
  expect(localStorage.getItem("recovery-test-saved-data")).toBe("keep");
  localStorage.removeItem("recovery-test-saved-data");
});

it("can retry the current page without changing its route", () => {
  render(<ErrorBoundary><BrokenPage /></ErrorBoundary>);
  fireEvent.click(screen.getByRole("button", { name: "重试" }));
  expect(window.location.hash).toBe("#/broken");
  expect(reload).toHaveBeenCalledOnce();
});

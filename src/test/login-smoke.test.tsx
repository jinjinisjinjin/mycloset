import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import WelcomePage from "@/pages/WelcomePage";

// 用假实现替换真实 AuthContext，避免触碰 Supabase / 网络
const mockLoginWithWechat = vi.fn().mockResolvedValue({ ok: true });

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ loginWithWechat: mockLoginWithWechat }),
}));

describe("登录页 smoke test", () => {
  beforeEach(() => {
    mockLoginWithWechat.mockClear();
    window.alert = vi.fn();
  });

  it("渲染微信登录按钮与隐私政策勾选框", () => {
    render(
      <MemoryRouter>
        <WelcomePage />
      </MemoryRouter>
    );
    expect(screen.getByText("微信登录")).toBeInTheDocument();
    expect(screen.getByText(/我已阅读并同意/)).toBeInTheDocument();
  });

  it("未勾选隐私政策时微信按钮禁用；勾选后可点击并触发登录", async () => {
    render(
      <MemoryRouter>
        <WelcomePage />
      </MemoryRouter>
    );

    const wechatBtn = screen.getByText("微信登录").closest("button")!;
    expect(wechatBtn).toBeDisabled();

    const checkbox = screen.getByRole("checkbox");
    fireEvent.click(checkbox);
    expect(wechatBtn).not.toBeDisabled();

    fireEvent.click(wechatBtn);
    // 等待异步登录处理结束（按钮文案从"跳转中..."恢复）
    await screen.findByText("微信登录");
    expect(mockLoginWithWechat).toHaveBeenCalledTimes(1);
  });

  it("未勾选时点击不应触发登录（隐私门禁）", () => {
    render(
      <MemoryRouter>
        <WelcomePage />
      </MemoryRouter>
    );
    const wechatBtn = screen.getByText("微信登录").closest("button")!;
    // 按钮处于 disabled 状态，fireEvent 不会触发表单提交
    expect(wechatBtn).toBeDisabled();
    expect(mockLoginWithWechat).not.toHaveBeenCalled();
  });
});

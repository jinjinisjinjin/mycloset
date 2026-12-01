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
    expect(screen.getByText("微信登录（审核中）")).toBeInTheDocument();
    expect(screen.getByText(/我已阅读并同意/)).toBeInTheDocument();
  });

  it("微信审核期间入口保持禁用，勾选协议也不会发起无效授权", async () => {
    render(
      <MemoryRouter>
        <WelcomePage />
      </MemoryRouter>
    );

    const wechatBtn = screen.getByText("微信登录（审核中）").closest("button")!;
    expect(wechatBtn).toBeDisabled();

    const checkbox = screen.getByRole("checkbox");
    fireEvent.click(checkbox);
    expect(wechatBtn).toBeDisabled();

    fireEvent.click(wechatBtn);
    // 等待异步登录处理结束（按钮文案从"跳转中..."恢复）
    await screen.findByText("微信登录（审核中）");
    expect(mockLoginWithWechat).not.toHaveBeenCalled();
  });

  it("未勾选时点击不应触发登录（隐私门禁）", () => {
    render(
      <MemoryRouter>
        <WelcomePage />
      </MemoryRouter>
    );
    const wechatBtn = screen.getByText("微信登录（审核中）").closest("button")!;
    // 按钮处于 disabled 状态，fireEvent 不会触发表单提交
    expect(wechatBtn).toBeDisabled();
    expect(mockLoginWithWechat).not.toHaveBeenCalled();
  });
});

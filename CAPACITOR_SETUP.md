# Capacitor 接入清单（mycloset / 穿什么呀）

> 目标：把现有 Vite + React + TS + Supabase web 工程，包成 iOS / Android 原生 app。
> 现状：当前代码**纯 web，无原生壳**（`vite.config.ts` 未设 `build.outDir` → 构建产物默认在 `dist/`）。
> 路线：**Capacitor**（web 代码几乎不重写，装进原生 WebView）。React Native 是重写，不选。

---

## 0. 前置环境

| 平台 | 需要 |
|---|---|
| 通用 | Node 已具备（Capacitor CLI 用 `npx`/`bunx` 跑，与 Bun 开发不冲突） |
| iOS | macOS + Xcode + Command Line Tools（`xcode-select --install`）；真机调试需 Apple 开发者账号 |
| Android | Android Studio + Android SDK；配置 `ANDROID_HOME` / `JAVA_HOME` |

> 说明：开发期前端仍用 `bun run dev`（端口 8080）预览 web；接原生壳后用 `npx cap run ios/android` 在模拟器/真机跑。

---

## 1. 安装 Capacitor 包

```bash
bun add @capacitor/core @capacitor/cli
bun add @capacitor/ios @capacitor/android
```

---

## 2. 初始化（生成 capacitor.config.ts）

```bash
npx cap init com.yourapp.mycloset "穿什么呀" --web-dir dist
```

`com.yourapp.mycloset` 换成你自己的 reverse-domain（上架标识，后不可随意改）。
生成的 `capacitor.config.ts` 至少包含：

```ts
import type { CapacitorConfig } from '@capacitor/core';

const config: CapacitorConfig = {
  appId: 'com.yourapp.mycloset',
  appName: '穿什么呀',
  webDir: 'dist',          // 对应 Vite 默认构建产物
  server: {
    // iOS 原生 WebView 用 capacitor://localhost，Android 用 http://localhost
    // 若以后接 Supabase OAuth 回调，需要在这里配 hostname / androidScheme 并加 URL Scheme
    androidScheme: 'https',
  },
};
```

---

## 3. 调整 vite.config.ts（关键一步，别漏）

当前 `vite.config.ts` 没设 `base`，默认 `/`。为兼容原生 WebView 的资源加载，建议改成相对路径：

```ts
export default defineConfig(({ mode }) => ({
  base: './',            // ← 新增：让资源以相对路径引用，原生壳里更稳
  server: { /* 保持原样 */ host: "0.0.0.0", port: 8080, ... },
  plugins: [react(), mode === "development" && componentTagger()].filter(Boolean),
  resolve: { alias: { "@": path.resolve(__dirname, "./src") } },
}));
```

> ⚠️ `server.headers` 里的 `Cross-Origin-Opener-Policy` / `Cross-Origin-Embedder-Policy` 只在 **dev server** 生效，用于给 `@imgly` WASM 开多线程。原生 WebView 默认**不**开 cross-origin isolation → WASM 只能单线程跑，手机上更慢（见第 9 条）。

---

## 4. 构建 + 同步

```bash
bun run build      # 产物进 dist/
npx cap sync       # 把 dist/ 拷进 ios/ android/ 的 www，并更新原生依赖
```

> 以后每次改完前端：`bun run build && npx cap sync`，再跑原生。

---

## 5. 添加原生平台

```bash
npx cap add ios
npx cap add android
```

生成 `ios/`（Xcode 工程）和 `android/`（Android Studio 工程）。这两个目录就是原生壳，正常应纳入 git 但**不手改**（用 Capacitor 命令和插件管理）。

---

## 6. 跑起来测试

```bash
npx cap run ios       # 开 Xcode，跑模拟器/真机（需 macOS）
npx cap run android   # 开 Android Studio，跑模拟器/真机
```

开发期热更新（连 dev server）：

```bash
npx cap run ios -l --external   # Live Reload
```

---

## 7. 按需加原生插件

| 能力 | 插件 | 备注 |
|---|---|---|
| 相机/相册 | `@capacitor/camera` | 比 `<input capture>` 体验好、权限处理全；`<input>` 在 WebView 也能用 |
| 图片落盘 | `@capacitor/filesystem` | **推荐**：未登录用户图片存设备文件，不塞进 JSON（解决之前讨论的本地存储问题） |
| 推送 | `@capacitor/push-notifications` | 国内上架注意厂商通道 |
| 启动屏 | `@capacitor/splash-screen` | |
| 状态栏 | `@capacitor/status-bar` | |
| 震动 | `@capacitor/haptics` | |
| 本地通知 | `@capacitor/local-notifications` | 穿搭提醒可用 |

装法（以相机为例）：

```bash
bun add @capacitor/camera
npx cap sync
```

---

## 8. Supabase 在原生壳里的注意点

- **数据库 / 登录 / Edge Function**：纯 HTTP，WebView 里照常工作，无需插件。
- **Supabase 后台「重定向 URL」**：若用邮箱 magic link / OAuth，要把原生回调加进允许列表（如 `com.yourapp.mycloset://**` 或 `capacitor://localhost`）。邮箱 OTP / 短信验证码（你计划的阿里云 Edge Function）是纯 API 调用，无需回调，WebView 内直接可用。
- **ATS（iOS App Transport Security）**：Supabase 是 HTTPS，没问题；若以后有 HTTP 端点需在 `Info.plist` 加 ATS 例外。
- **原生社交登录（Apple/Google）**：需额外配 `@capacitor/oauth2` + 深链，工作量比 web OTP 大；建议先用短信/邮箱验证码登录（你已规划短信方案）。

---

## 9. 本项目特有关卡（提前知道）

1. **75MB 的 `@imgly/background-removal` WASM**：
   - 打进 app 包会让 IPA/AAB 体积暴涨（安装包直接 +75MB+）。
   - 手机上加载 75MB WASM + 跑推理，中低端机可能慢/卡/内存不足。
   - **建议**：把抠图挪到后端 Gemini（`gemini-2.5-flash-image`，你已规划），手机只传图收图。也顺带绕开第 3 条的 COOP/COEP 多线程限制。
2. **跨域隔离在原生壳不生效** → 前端 WASM 抠图只能单线程，进一步说明该挪后端。
3. **SPA 路由**：react-router-dom 的 history 模式在原生 WebView 内本地服务下正常；外部 OAuth 回调才需第 8 条配置。

---

## 10. 签名与上架

- **iOS**：Apple 开发者账号（$99/年）→ Xcode 里配证书 + Provisioning Profile → Archive → App Store Connect / Transporter 上传。Beta 用 TestFlight。
- **Android**：生成上传用 keystore → `bun run build && npx cap sync && npx cap build android`（产出 AAB）→ Play Console 上传。Beta 用内部测试轨道。
- 应用图标 / 启动屏通过 Capacitor 资源命令或手动替换 `ios/App/App/Assets.xcassets`、`android/app/src/main/res`。

---

## 11. 推荐的开发工作流脚本（加进 package.json）

```json
{
  "scripts": {
    "build": "vite build",
    "cap:sync": "cap sync",
    "cap:ios": "bun run build && cap sync && cap run ios",
    "cap:android": "bun run build && cap sync && cap run android"
  }
}
```

> `cap` 命令走 npx 即可（`npx cap sync`），不依赖 Bun。

---

## 12. 接入后的目录结构

```
mycloset重新研发版/
  src/              # React web 代码（基本不动）
  dist/             # 构建产物，Capacitor 消费
  capacitor.config.ts
  ios/              # Xcode 原生工程（Capacitor 管理，勿手改）
  android/          # Android Studio 原生工程（Capacitor 管理，勿手改）
  supabase/         # 后端（不变）
```

---

## 执行顺序建议

1. 环境就绪（Xcode / Android Studio）→ 步骤 1–2
2. 改 `vite.config.ts` 加 `base: './'`（步骤 3）→ `bun run build` 验证 web 仍正常
3. 步骤 4–5 加平台 → 步骤 6 跑通一个空壳 app
4. 接插件（相机 / 文件系统，步骤 7）
5. 联调 Supabase（步骤 8）
6. 决定抠图后端化（步骤 9）→ 再走签名上架（步骤 10）

> 当前阻塞：核心功能（登录后云端衣橱加载）还在等 VPN 回来 apply migration 联调，建议先把那块收尾，再启动原生壳接入。

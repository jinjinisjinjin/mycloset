# 穿什么呀·穿搭日记（mycloset）

你的数字衣橱与穿搭灵感助手。

拍照入库、智能抠图、3D 衣物预览、个性化穿搭推荐，让每天的穿衣不再纠结。

## 功能

- **数字衣橱**：拍照自动识别、抠图、归档每一件衣物；支持 EXIF 自动校正、手动 90° 旋转、四点透视拉直，实拍歪斜图也能摆平
- **今日穿搭**：平铺画布自由搭配；3D 衣物预览
- **智能推荐**：根据场景、风格、季节生成穿搭建议
- **数字人换装**：3D 数字人试穿，远程也能看效果

## 技术栈

- **前端**：Vite + React + TypeScript + shadcn-ui + Tailwind CSS
- **后端**：Supabase（Postgres + Auth + Storage + Edge Functions）
- **AI 抠图**：`@imgly/background-removal`（本地 WASM，零按量费用）
- **云端 AI**：Gemini（用于 3D 渲染、穿搭推荐、数字人换装；按量计费）
- **包管理**：Bun

## 本地开发

```bash
# 安装依赖
bun install

# 启动开发服务器
bun run dev
# 默认 http://localhost:5173；被占用时 Vite 会顺延到 8080 等可用端口

# 构建生产版本
bun run build

# 类型检查
bunx tsc -b

# 运行测试（vitest，需 jsdom 环境）
bun run test

# 代码检查
bun run lint
```

> CI：仓库已配置 GitHub Actions（`.github/workflows/ci.yml`），push 到 `main` 或开 PR 时
> 自动跑 类型检查 → 构建 → 测试。

> 如果用 npm：`npm i` → `npm run dev` 也能跑（Vite 通用），但推荐 Bun 更快。

## 环境变量

项目根目录创建 `.env`，写入你的 Supabase 配置：

```env
VITE_SUPABASE_URL=https://<你的项目>.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=<你的 anon key>
```

> anon key 暴露在前端是 Supabase 官方设计，**务必**先在远程把 `clothing_items` / `storage.objects` 的 RLS 策略收紧到「按 user_id 隔离」，再上线。

## 目录结构

```
src/
  pages/         页面（Wardrobe 衣橱、Outfit 穿搭、Dashboard 等）
  components/    复用 UI（CropModal、PerspectiveModal、CachedImage…）
  lib/           工具与业务逻辑（imagePreprocess、processClothing、storage…）
  hooks/         React hooks
supabase/
  migrations/    数据库迁移（建表 / RLS 策略）
  functions/     Edge Functions
    process-clothing-image/   衣物图片处理（分类 + 抠图）
    render-3d-clothing/        3D 衣物预览
    recommend-outfit/          穿搭推荐
    dress-digital-human/       数字人换装
    generate-avatar/           头像生成
public/
  logo.png       应用 Logo（同时作为 og / twitter 分享图）
```

## 上线前检查清单

- [ ] 把 `index.html` 中 `og:image` / `twitter:image` 的 `/logo.png` 改为带域名的绝对 URL（如 `https://你的域名/logo.png`），社交通常抓取不到相对路径
- [ ] 确认远程 Supabase 已 apply RLS 用户隔离迁移（`clothing_items` / `wardrobe` / `storage.objects`）
- [ ] 如启用云端 Gemini 功能，设置用量上限与失败降级（避免额度爆掉影响核心录入链路）
- [ ] **Vercel 必须配置环境变量** `VITE_SUPABASE_URL` / `VITE_SUPABASE_PUBLISHABLE_KEY`（见 `.env.example`；`.env` 不进仓库，缺这两项 App 启动即报错）
- [ ] **Supabase Secrets 配置**后端密钥：阿里云短信四件套 + `GEMINI_API_KEY`（不要写进前端 `.env`）
- [ ] **公开隐私政策 URL**：部署后 `public/privacy.html` 可直接访问 `https://你的域名/privacy.html`，应用商店上架需填此链接（文案已就绪，仅需补「客服联系方式」）

## 版权与署名

作者：jinjinisjinjin

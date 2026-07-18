# Codex 接手说明 — mycloset「穿什么呀」

> 写于 2026-07-18。本文档用于把项目当前真实状态交接给下一位开发者（Codex）。  
> 路径：`/Users/zhuangjin/Desktop/mycloset重新研发版/`

---

## 1. 项目是什么

手机衣橱穿搭 App（**最终形态是手机 app，不是网站**，当前代码是纯 web SPA，待接 Capacitor 原生壳）。  
用户上传衣物照片 → 抠图去背景 → 存进数字衣橱 → 用于「今日穿搭」「AI 推荐」等。

## 2. 技术栈

- Vite + React + TypeScript + shadcn-ui + Tailwind CSS
- 后端 Supabase：Postgres + 多个 Edge Functions（`process-clothing-image` / `render-3d-clothing` / `recommend-outfit` / `dress-digital-human` / `generate-avatar`）
- 包管理器：**Bun**（`bun run dev`），`package.json` 里有 `packageManager: bun@1.3.14`
- 抠图：前端 `@imgly/background-removal`（WASM，模型 ~75MB，从 CDN 下载）

## 3. 当前未提交的改动（git status）

> 所有路径均相对于项目根目录 `/Users/zhuangjin/Desktop/mycloset重新研发版/`

**已修改（M）：**

- `src/lib/processClothing.ts` — 加了 try/catch + console 日志；逻辑未改
- `src/lib/imagePreprocess.ts` — 加了 EXIF 自动校正（`createImageBitmap({imageOrientation:'from-image'})`）+ `rotateImage` + `perspectiveTransform`
- `src/lib/storage.ts` — `uploadToStorage` 加了未登录分流（见 §5）
- `src/lib/sync.ts` — 修复 `supabase`→`sb` 笔误；写入 `data` 列；新增 `syncLoad()`
- `src/lib/imageCache.ts` — 新增 `LOCAL_PREFIX` / `getCachedBlob` / `resolveImageSrc`（支持 `local://` 引用）
- `src/components/CachedImage.tsx` / `LazyImage.tsx` / `ImageLightbox.tsx` / `CropModal.tsx` / `src/lib/autoCrop.ts` — 接入 `local://` 解析
- `src/pages/Wardrobe.tsx` — 预览格加旋转/透视按钮；mount effect 调 `syncLoad()`；登录态分流
- `src/pages/WelcomePage.tsx`、`README.md`、`index.html`、`package.json`、`bun.lock`

**新增（??，未跟踪）：**

- `CAPACITOR_SETUP.md` + `capacitor.config.ts` — 原生壳接入清单（还没正式接）
- `supabase/migrations/20260717040000_clothing_items_add_data_jsonb.sql` — 待 apply
- `public/privacy.html`、`public/*.png`、`vite.config.ts.timestamp-*.mjs`（**后两个是 Vite 构建临时产物，建议删掉或加进 .gitignore**）
- `.env.example`、`.github/`

### 关键文件路径速查

**抠图 / 图片处理**

- `/Users/zhuangjin/Desktop/mycloset重新研发版/src/lib/processClothing.ts` — 抠图主管线
- `/Users/zhuangjin/Desktop/mycloset重新研发版/src/lib/imagePreprocess.ts` — EXIF 校正 / 旋转 / 透视
- `/Users/zhuangjin/Desktop/mycloset重新研发版/src/lib/removeBg.ts` — flood fill 去白底兜底
- `/Users/zhuangjin/Desktop/mycloset重新研发版/src/lib/autoCrop.ts` — canvas 自动裁白边

**上传 / 存储 / 同步**

- `/Users/zhuangjin/Desktop/mycloset重新研发版/src/pages/Wardrobe.tsx` — 数字衣橱上传入口（`processImage` @ 278，`handleFileChange` @ 211）
- `/Users/zhuangjin/Desktop/mycloset重新研发版/src/lib/storage.ts` — `uploadToStorage`（登录态分流）
- `/Users/zhuangjin/Desktop/mycloset重新研发版/src/lib/imageCache.ts` — IndexedDB 缓存 + `local://` 引用解析
- `/Users/zhuangjin/Desktop/mycloset重新研发版/src/lib/sync.ts` — `clothing_items` 云端同步 + `syncLoad`
- `/Users/zhuangjin/Desktop/mycloset重新研发版/src/lib/store.ts` — 本地 localStorage（`loadWardrobe`/`saveWardrobe`/`ClothingItem`）

**显示组件**

- `/Users/zhuangjin/Desktop/mycloset重新研发版/src/components/CachedImage.tsx`
- `/Users/zhuangjin/Desktop/mycloset重新研发版/src/components/LazyImage.tsx`
- `/Users/zhuangjin/Desktop/mycloset重新研发版/src/components/ImageLightbox.tsx`
- `/Users/zhuangjin/Desktop/mycloset重新研发版/src/components/CropModal.tsx`
- `/Users/zhuangjin/Desktop/mycloset重新研发版/src/components/PerspectiveModal.tsx` — 四点透视校正弹窗

**后端 / 配置**

- `/Users/zhuangjin/Desktop/mycloset重新研发版/supabase/migrations/20260717040000_clothing_items_add_data_jsonb.sql` — 待 apply
- `/Users/zhuangjin/Desktop/mycloset重新研发版/supabase/migrations/20260716233000_rls_user_isolation.sql` — 待 apply（RLS 用户隔离）
- `/Users/zhuangjin/Desktop/mycloset重新研发版/supabase/functions/process-clothing-image/index.ts` — 后端 Gemini 抠图（规划中，未启用前端）
- `/Users/zhuangjin/Desktop/mycloset重新研发版/supabase/functions/recommend-outfit/index.ts` — 直接查 `clothing_items` 结构化列（决定双表收敛约束）
- `/Users/zhuangjin/Desktop/mycloset重新研发版/capacitor.config.ts` + `/Users/zhuangjin/Desktop/mycloset重新研发版/CAPACITOR_SETUP.md` — 原生壳接入
- `/Users/zhuangjin/Desktop/mycloset重新研发版/vite.config.ts` — `base` 等，注意根目录有 `vite.config.ts.timestamp-*.mjs` 临时产物需清理

> ⚠️ 所有改动**都未 commit、未 push**（因为 VPN 故障无法推 GitHub）。接手前建议先 `git stash` 或 `git diff` 审阅。

---

## 4. 抠图管线现状（本次交接的核心问题）

### 流程（代码逻辑完整，未断）

```
用户上传多张 → uploadedPreviews: string[] (base64)
  ↓ 点「开始抠图」 → processImage()  [src/pages/Wardrobe.tsx:278]
processClothingImage(dataUrl)  [src/lib/processClothing.ts:36]
  1. preprocessImage()      → 缩放≤1200px + EXIF 校正  [src/lib/imagePreprocess.ts]
  2. aiRemoveBg()           → @imgly WASM 抠图 → 透明 PNG  [src/lib/processClothing.ts:103]
  3. bboxTrim()             → 裁掉透明留白  [src/lib/processClothing.ts:129]
  4. compositeOnWhite()     → 合成 1024×1024 白底图  [src/lib/processClothing.ts:186]
  ↓ 返回 { transparentUrl, whiteBgUrl }
processImage 里：results.push({ url: r.whiteBgUrl, transparentUrl: r.transparentUrl })  [src/pages/Wardrobe.tsx:315]
  ↓ 存衣橱时 imageUrl = whiteBgUrl, transparentUrl = transparentUrl  [src/pages/Wardrobe.tsx:602-609]
```

### 当前「整张图上传、抠不出来」最可能的原因

**不是代码逻辑断了，是 @imgly 模型下载失败（环境问题）。**

- `aiRemoveBg()` 首次运行要从 CDN 下载 ~75MB WASM 模型。
- 这台开发机的 Shadowrocket/VPN 处于**节点全超时**状态（所有节点连不通），CDN 请求大概率失败。
- 失败时走兜底：`aiRemoveBg` 抛错 → `removeWhiteBackground`(flood fill) 兜底 → **若衣物照片背景不是纯白，flood fill 也失败** → 最终返回 `{ transparentUrl: preprocessed, whiteBgUrl: preprocessed }`，即**整张缩放后的原图**。这就是用户看到的「整图上传、没抠」。

### 给 Codex 的验证步骤（务必先做，别凭猜）

1. 启动 `bun run dev`，浏览器开数字衣橱，上传一张**纯白背景**的衣物图，点「开始抠图」。
2. 打开浏览器 Console，看日志：
   - `[processClothing] starting AI removeBackground...` 后出现 `done` → 抠图正常，是网络/模型问题
   - 出现 `[processClothing] AI抠图失败，启用 flood fill 去白底` → 模型下载失败
   - 再出现 `[processClothing] flood fill 也失败` → 连兜底都失败，存整图
3. 打开 DevTools → Network，过滤 model 文件（jsdelivr / staticimgly），看是否 200 还是失败/超时。
4. 如果确认是模型 CDN 不可达：**根因是开发机网络，不是代码**。两个方向：
   - (a) 修好网络/VPN 后再测；
   - (b) 按产品规划把抠图**迁到后端 Gemini**（`gemini-2.5-flash-image`，见 `process-clothing-image` Edge Function），手机只传图收图，避开前端 75MB WASM 在移动端的性能/体积问题。

> 注：曾建过临时测试页 `/test-cutout` 用于验证，已删除，路由已恢复，不在代码里。

---

## 5. 图片存储现状（已完成，待联调）

- `uploadToStorage()` [storage.ts]：未登录直接返回 base64（不撞 Storage RLS）；登录才上传云端。
- **未登录图片升级为存 IndexedDB**：`imageUrl` 存 `local://<itemId>_<variant>` 引用，渲染时由 `resolveImageSrc()` 从 IndexedDB 取（CachedImage/LazyImage/ImageLightbox/CropModal/autoCrop 都已接入）。大 base64 不再进 localStorage。
- ⚠️ 登录后若本地图是 `local://`，`uploadToStorage` 会自动从 IndexedDB 取 Blob 推上云端返回真 URL。

---

## 6. 数据同步现状（双表收敛，代码写完但未 apply）

- 实锤：`recommend-outfit` Edge Function（`supabase/functions/recommend-outfit/index.ts`）直接查 `clothing_items` 表用结构化列（season/thickness/category…）筛选 → 结构化列必须保留。
- 已写但未 apply 的 migration：`supabase/migrations/20260717040000_clothing_items_add_data_jsonb.sql`（给 `clothing_items` 加 `data JSONB` 列存完整 ClothingItem 对象）。
- `src/lib/sync.ts`：`syncInsert/syncUpdate` 已写 `data` 列；新增 `syncLoad()` 从云端读、用 `data` 还原。
- `src/pages/Wardrobe.tsx`：mount effect 调 `syncLoad()` 覆盖本地（未登录/null/空数组不覆盖）。
- **卡点**：远程 Supabase schema 变更需要联网/VPN；`supabase/migrations/20260716233000_rls_user_isolation.sql`(RLS 用户隔离) 也还没 apply。两件事都要等 VPN 回来后 apply + 联调。

---

## 7. 待办清单（按优先级）

| 优先级  | 事项                                                                      | 卡点        |
| ---- | ----------------------------------------------------------------------- | --------- |
| 🔴 高 | 确认抠图到底坏没坏（§4 验证步骤），修好端到端上传-抠图-存衣橱                                       | 先排除网络/VPN |
| 🔴 高 | 修好网络后 apply 两个 migration（`20260716233000` + `20260717040000`）并联调登录后云端加载 | 需要 VPN    |
| 🟡 中 | 清理 `storage.ts` 里读 `wardrobe` 表的死代码（双表已收敛到 `clothing_items`）            | 联调通过后再删   |
| 🟡 中 | 删除 `vite.config.ts.timestamp-*.mjs` 两个构建临时产物 / 加进 .gitignore            | 无         |
| 🟢 低 | 接 Capacitor 原生壳（见 `CAPACITOR_SETUP.md`）                                 | 核心功能联调完再做 |
| 🟢 低 | iOS 数据持久化（@capacitor/filesystem 存设备文件）                                  | 接原生壳时     |

---

## 8. 已知坑（接手前必读）

- **Vite 启动被 WorkBuddy 护栏拦**：`bun run dev` 若卡在清 `.vite` 缓存，先 `rm -rf node_modules/.vite` 再启动。
- **端口**：默认 5173 常被占，实际用 8080 或 8081。
- **@imgly 75MB WASM**：桌面开发机能跑，手机上会重（印证「抠图迁后端」的规划）。
- **Shadowrocket/VPN**：这台机当前所有节点超时，CDN/外网可能不通，影响模型下载和 Supabase 远程操作。排查网络类问题先确认 VPN 状态。

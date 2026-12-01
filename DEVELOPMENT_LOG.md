# 开发日志

## 2026-07-19：移除未使用的 `OutfitSwiper`

### 变更

- 删除 `src/components/OutfitSwiper.tsx`。
- 当前“今日穿搭 → 穿搭记录”继续使用 `src/pages/TodayOutfit.tsx` 内的三列历史缩略图网格。
- 用户点击历史记录后，仍通过 `handleHistoryReuse()` 将整套穿搭重新载入主画布；现有功能没有删减。

### 原因

- 全项目没有任何页面或组件引用 `OutfitSwiper`。
- 它实现的是旧版“完整穿搭左右轮播”方案，与目前的历史缩略图网格功能重复。
- 组件内部还存在条件调用 `useMemo` 的 Hook 顺序问题；虽然当前未被加载，但继续保留会增加维护成本。

### 对照与恢复

- 删除前源码备份：`/Users/zhuangjin/Desktop/mycloset重新研发版-上传流程重构前备份-2026-07-19/src/components/OutfitSwiper.tsx`
- 原文件 SHA-1：`f2f455c5ea3cc0cd2894e8c38c4c9507aba317fe`
- 如未来需要“多套穿搭全屏左右滑动”功能，可从上述备份恢复后，先将所有 Hook 移到空数据提前返回之前，再重新接入页面。

## 2026-07-19：清理衣橱上传与今日穿搭异步流程

### 涉及文件

- `src/pages/Wardrobe.tsx`
- `src/pages/TodayOutfit.tsx`

### 变更

- 将异常处理中的 `any` 改为 `unknown`，统一安全提取错误信息。
- 清除空 `catch`：可降级的云端同步、图片缓存、缩略图生成会保留原有降级行为，同时记录明确的失败上下文。
- 稳定衣橱粘贴图片和图片处理续跑的 Hook 依赖，避免重复注册快捷键或因函数引用变化重复启动处理链。
- 修正今日穿搭的数据依赖：穿搭历史加载完成后可补载最近记录；天气变化后 AI 推荐使用最新温度、天气代码和描述。
- 天气城市后台重试改用最新值引用，避免为了消除 Hook 警告而反复重建定时任务。

### 验证

- 两个目标文件 ESLint：0 错误、0 警告。
- TypeScript：0 错误。
- Vitest：4 个测试文件、14 项测试全部通过。
- Vite 生产构建成功；仍有既有的 CSS `@import` 顺序和包体积提示，与本次修改无关。

## 2026-07-19：收紧登录错误类型与会话恢复流程

### 涉及文件

- `src/contexts/AuthContext.tsx`

### 变更

- 清除登录流程中的 8 处显式 `any`，用户元数据、捕获异常和 OAuth Provider 均改为明确类型或 `unknown` 后安全缩窄。
- 为 `send-sms-code`、`verify-sms-code` 建立独立响应类型，并校验 access token 与 refresh token 是否完整。
- 区分 Edge Function HTTP 错误、Relay 故障、网络连接错误和 Supabase Auth 错误码；优先保留服务端返回的具体失败原因。
- 修正 `refresh()` 原本不返回异步任务的问题；验证码验证成功后现在会真正等待会话恢复完成。
- 会话恢复、登录后资料同步、退出登录失败均留下明确日志，不再静默吞掉异常。

### 验证

- `AuthContext.tsx` ESLint：0 错误、0 警告。
- TypeScript：0 错误。
- Vitest：4 个测试文件、14 项测试全部通过。
- Vite 生产构建成功；既有 CSS `@import` 顺序和包体积提示仍存在，与本次修改无关。

## 2026-07-19：修复本地存储与云端同步的静默失败

### 涉及文件

- `src/lib/imageCache.ts`
- `src/lib/storage.ts`
- `src/lib/storageGuard.ts`
- `src/lib/store.ts`
- `src/lib/sync.ts`
- `src/components/CachedImage.tsx`
- `src/pages/ProfilePage.tsx`
- `src/test/storage-guard.test.ts`

### 根因与修复

- IndexedDB 图片写入原先会吞掉事务失败，但上层仍生成 `local://` 地址，可能形成“记录存在、原图不存在”的失效引用。现在必须等写事务完成后才返回本地地址；失败时保留原始 base64，不伪造本地引用。
- Supabase 数据查询错误原先只依赖 `catch`，但 Supabase 通常通过返回值中的 `error` 报错。现在所有关键读写都显式检查 `error`。
- 穿搭与收藏原先先删除云端旧记录再写入，新写入失败可能留下空表。现在先保存本地副本、备份云端旧值，覆盖失败时尽力回滚。
- 手动衣橱同步与恢复原先仍使用废弃的 `wardrobe` 表。现在统一使用主表 `clothing_items`，同步写入改为按衣物 ID upsert。
- `safeSetItem()` 的失败返回值现在能传到衣橱、穿搭、收藏和资料保存函数；容量不足的提示不再错误宣称“已保存至云端”。
- 清理本地缓存时先收集键再删除，避免遍历 `localStorage` 时因索引变化漏删相邻项目。
- 个人主页头像上传失败时保留原头像，不再用空字符串覆盖。

### 验证

- TypeScript：0 错误。
- 目标文件 ESLint：0 错误、0 警告。
- Vitest：5 个测试文件、17 项测试全部通过，其中新增 3 项存储保护回归测试。
- Vite 生产构建成功。
- 全项目 ESLint 仍会报告其他旧文件中的既有问题（主要位于 `EditProfilePage.tsx`、`profileSync.ts` 和 Supabase Edge Functions），不属于本次存储链路修改。

## 2026-07-19：清理三处低风险 UI 代码规范问题

- `CommandDialogProps` 与 `TextareaProps` 从无成员空接口改为等价类型别名，组件对外类型与运行行为不变。
- `WardrobeStats` 改用 `Object.prototype.hasOwnProperty.call()` 检查季节键，避免对象自身同名属性造成误判。
- 三个目标文件 ESLint 通过，TypeScript 0 错误，17 项测试全部通过。

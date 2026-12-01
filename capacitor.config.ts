import type { CapacitorConfig } from '@capacitor/core';

const config: CapacitorConfig = {
  // 占位包名：等你用 Android Studio 打出真包后，改成与微信开放平台「移动应用」一致的包名
  appId: 'com.mycloset.app',
  appName: '穿什么呀',
  // Vite 构建产物目录
  webDir: 'dist',
  // Bridge logs include plugin arguments, including persisted login sessions.
  loggingBehavior: 'none',
  // ⚠️ 封装前必须移除 server.url：正式包不能让原生壳去访问电脑上的 Vite 开发服务器
  // （localhost 在手机上指手机自身，没有 Vite → 白屏）。
  // 本地开发热更新时，可临时取消下面注释块：
  // server: {
  //   url: 'http://localhost:5173',
  //   cleartext: true,
  // },
};

export default config;

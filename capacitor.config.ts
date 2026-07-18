import type { CapacitorConfig } from '@capacitor/core';

const config: CapacitorConfig = {
  // 占位包名：等你用 Android Studio 打出真包后，改成与微信开放平台「移动应用」一致的包名
  appId: 'com.mycloset.app',
  appName: '穿什么呀',
  // Vite 构建产物目录
  webDir: 'dist',
  server: {
    // 本地开发时让原生壳加载 Vite dev server（端口按你本地实际 5173/8080 调整）
    url: 'http://localhost:5173',
    cleartext: true,
  },
};

export default config;

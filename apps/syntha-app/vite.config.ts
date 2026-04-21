import { vitePlugin as remix } from "@remix-run/dev";
import { defineConfig } from "vite";
import tsconfigPaths from "vite-tsconfig-paths";

export default defineConfig({
  plugins: [
    remix({
      future: {
        v3_fetcherPersist: true,
        v3_relativeSplatPath: true,
        v3_throwAbortReason: true,
        v3_lazyRouteDiscovery: true,
        v3_singleFetch: true,
        // 添加可能的附加标志以消除 2.9.1 的警告
        v3_routeConfig: true,
      },
    }),
    tsconfigPaths(),
  ],
  server: {
    port: 8102,
    strictPort: true,
  },
  ssr: {
    noExternal: [
      "remix-i18next", 
      "react-i18next", 
      "i18next", 
      "i18next-fs-backend", 
      "i18next-http-backend", 
      "i18next-browser-languagedetector",
      "isbot"
    ],
  },
  // 屏蔽 Vite 本身的警告并优化启动
  logLevel: "info",
  optimizeDeps: {
    include: ["i18next", "react-i18next"],
  },
});

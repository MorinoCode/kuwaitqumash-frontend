import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./src/test/setup.js"],
    include: ["src/**/*.{test,spec}.{js,jsx}"],
    css: false,
    coverage: {
      provider: "v8",
      include: ["src/**/*.{js,jsx}"],
      exclude: [
        "src/**/*.test.{js,jsx}",
        "src/test/**",
        "src/locales/**",
        "src/main.jsx",
        "src/**/*.css",
      ],
      reporter: ["text-summary", "json-summary", "text"],
      thresholds: {
        lines: 68,
        statements: 68,
        branches: 55,
        functions: 49,
      },
    },
  },
});

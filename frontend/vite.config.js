import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// The app stays at http://localhost:3000.
// Express API runs on 3001 during development and is reached through this proxy.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 3000,
    strictPort: true,
    proxy: {
      "/api": "http://localhost:3001",
      "/uploads": "http://localhost:3001"
    }
  },
  preview: {
    port: 3000,
    strictPort: true
  }
});

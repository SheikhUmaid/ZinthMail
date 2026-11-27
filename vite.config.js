import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    strictPort: true,
    // Don't watch Netlify's build output / functions (avoids EBUSY file-lock crashes on Windows)
    watch: { ignored: ["**/.netlify/**", "**/netlify/**", "**/dist/**"] },
  },
});

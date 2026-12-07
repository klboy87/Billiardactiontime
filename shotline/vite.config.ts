import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
// Served by the site at /admin/shotline/ (see src/shotline.js). Rebuild dist/ after changing this app.
export default defineConfig({
  base: "/admin/shotline/",
  plugins: [react()],
  server: { host: "0.0.0.0", port: 8734, strictPort: true },
  preview: { host: "0.0.0.0", port: 8734, strictPort: true },
})

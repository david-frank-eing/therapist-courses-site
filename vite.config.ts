import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { componentTagger } from "lovable-tagger";

// on the local servers /guide opens guide.html, like the line in public/_redirects does on Netlify
const guideAddress = () => {
  const rewrite = (req: { url?: string }, _res: unknown, next: () => void) => {
    if (req.url && /^\/guide\/?(\?.*)?$/.test(req.url)) req.url = req.url.replace(/^\/guide\/?/, "/guide.html");
    next();
  };
  return {
    name: "guide-address",
    configureServer: (server: { middlewares: { use: (fn: typeof rewrite) => void } }) => { server.middlewares.use(rewrite); },
    configurePreviewServer: (server: { middlewares: { use: (fn: typeof rewrite) => void } }) => { server.middlewares.use(rewrite); },
  };
};

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  server: {
    host: "::",
    port: 8080,
  },
  plugins: [react(), mode === "development" && componentTagger(), guideAddress()].filter(Boolean),
  // two pages: the site itself, and the gift-guide generator which stands alone (its own styles, /guide)
  build: {
    rollupOptions: {
      input: { main: path.resolve(__dirname, "index.html"), guide: path.resolve(__dirname, "guide.html") },
    },
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
}));

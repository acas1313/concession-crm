import { defineConfig, fontProviders } from "astro/config";
import cloudflare from "@astrojs/cloudflare";
import { loadEnv, type Plugin } from "vite";

/**
 * Local sign-in stand-in. Under `npm run dev` only, DEV_USER_EMAIL from .env
 * reaches the app as a compile-time constant so the CRM is usable without
 * Cloudflare Access. Builds always get "", so a deployed copy can never use it.
 */
function devUser(): Plugin {
  return {
    name: "dev-user",
    config(_config, { command, mode }) {
      const email = command === "serve" ? (loadEnv(mode, process.cwd(), "").DEV_USER_EMAIL ?? "") : "";
      return { define: { __DEV_USER_EMAIL__: JSON.stringify(email.trim()) } };
    },
  };
}

export default defineConfig({
  output: "server",
  trailingSlash: "never",
  adapter: cloudflare({ imageService: "passthrough" }),
  // Sign-in is Cloudflare Access (src/lib/access.ts), so Astro's own sessions are off.
  session: false,
  // Downloaded at build time and served from this app: no third-party font requests.
  fonts: [
    {
      provider: fontProviders.google(),
      name: "Gabarito",
      cssVariable: "--font-gabarito",
      weights: ["500 800"],
      styles: ["normal"],
      subsets: ["latin"],
      fallbacks: ["system-ui", "sans-serif"],
      display: "swap",
    },
    {
      provider: fontProviders.google(),
      name: "Public Sans",
      cssVariable: "--font-public",
      weights: ["400 700"],
      styles: ["normal"],
      subsets: ["latin"],
      fallbacks: ["system-ui", "sans-serif"],
      display: "swap",
    },
  ],
  server: { port: 4330 },
  devToolbar: { enabled: false },
  vite: { plugins: [devUser()] },
});

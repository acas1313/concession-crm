/** DEV_USER_EMAIL from .env under `astro dev`; always "" in builds (astro.config.ts). */
declare const __DEV_USER_EMAIL__: string;

declare namespace App {
  interface Locals {
    /** The signed-in owner. Set by src/middleware.ts on every request except /api/import. */
    user: import("./lib/users").User;
  }
}

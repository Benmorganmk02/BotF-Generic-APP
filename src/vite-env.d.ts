/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/react" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL: string;
  readonly VITE_SUPABASE_ANON_KEY: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

/** The app version from package.json, filled in at build time (see vite.config.ts). */
declare const __APP_VERSION__: string;

/** A different id for every deploy (see vite.config.ts); compared with /version.json to spot an out-of-date app. */
declare const __APP_BUILD__: string;

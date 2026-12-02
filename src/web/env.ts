// The browser version (PWA at rezanoel.ir/nosidian/app/) is a separate build
// (`npm run build:web`): vaults live in Google Drive instead of on disk.
export const isWeb = (): boolean => import.meta.env.VITE_NOSIDIAN_WEB === "1";

/** OAuth Web client id (public, not a secret), set at build time. */
export const webClientId = (): string => (import.meta.env.VITE_GOOGLE_WEB_CLIENT_ID as string | undefined)?.trim() ?? "";

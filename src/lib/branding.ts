/** Shared logo rules (browser + server). The logo is stored as a small image data URL in `site_branding`. */
export const LOGO_MAX_PX = 256;
/** Longest stored data URL (about 190 KB of image). The admin panel shrinks uploads to fit. */
export const LOGO_MAX_CHARS = 260_000;

const LOGO_DATA_URL = /^data:image\/(?:png|webp|jpeg);base64,[A-Za-z0-9+/]+=*$/;

export function isLogoDataUrl(value: unknown): value is string {
  return typeof value === "string" && value.length <= LOGO_MAX_CHARS && LOGO_DATA_URL.test(value);
}

/** Address of the public logo image; `version` changes whenever the owner saves a new logo. */
export function logoSrc(version: string | null | undefined): string | null {
  return version ? `/brand/logo?v=${encodeURIComponent(version)}` : null;
}

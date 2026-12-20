// What a host page may choose, read by everything that needs it. Set once per mount, before the
// first render; a build's own values stand in for whatever the host leaves out.

export interface RetroIslandConfig {
  /** The room server's host name, with no scheme. Falls back to VITE_ROOM_HOST. */
  readonly roomHost?: string;
  /** Where `models/` and `stops/` are served from. Falls back to the embed script's own folder, or the page's for the page build. */
  readonly assetBase?: string;
}

let config: RetroIslandConfig = {};

export function configure(next: RetroIslandConfig): void {
  if (next.roomHost?.includes('/')) throw new Error(`roomHost is a host name with no scheme or path, such as rooms.example.com, not "${next.roomHost}"`);
  config = next;
}

export function roomHost(): string | undefined {
  return config.roomHost || import.meta.env.VITE_ROOM_HOST || undefined;
}

/** In the embed build the models sit beside the script, which need not be on the host page's own site. */
const buildBase = () => (import.meta.env.MODE === 'embed' ? import.meta.url.replace(/[^/]*$/, '') : import.meta.env.BASE_URL);

export function assetUrl(path: string): string {
  const base = config.assetBase || buildBase();
  return `${base.endsWith('/') ? base : `${base}/`}${path}`;
}

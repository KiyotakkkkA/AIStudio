export const ROUTES = {
  changelog: "/changelog",
  workshop: "/workshop",
  browser: "/browser",
  secrets: "/secrets",
  providers: "/providers",
  vectorStores: "/vector-stores",
  gallery: "/gallery",
  chat: "/chat",
  skills: "/skills",
  connections: "/connections",
  plugins: "/plugins",
  tools: "/tools",
  tasks: "/tasks",
  downloads: "/downloads",
  runs: "/runs",
  permissions: "/permissions",
  settings: "/settings",
  profile: "/profile",
} as const;

export type RoutePath = (typeof ROUTES)[keyof typeof ROUTES];

export const STANDALONE_BROWSER_ROUTE = "/standalone/browser";

export const DEFAULT_ROUTE: RoutePath = ROUTES.secrets;

const KNOWN = new Set<string>(Object.values(ROUTES));

export function isRoutePath(value: unknown): value is RoutePath {
  return typeof value === "string" && KNOWN.has(value);
}

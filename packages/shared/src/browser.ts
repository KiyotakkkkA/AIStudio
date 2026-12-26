import { z } from "zod";

const tabId = z.string().uuid();
export const BrowserBounds = z.object({
  x: z.number().finite().min(0),
  y: z.number().finite().min(0),
  width: z.number().finite().min(0),
  height: z.number().finite().min(0),
  compact: z.boolean().default(false),
  backgroundBlur: z.boolean().default(false),
});
export const BrowserArea = z.object({
  x: z.number().finite().min(0),
  y: z.number().finite().min(0),
  width: z.number().finite().min(0),
  height: z.number().finite().min(0),
});
export type BrowserArea = z.infer<typeof BrowserArea>;
export const BrowserZoomStep = z.enum(["in", "out", "reset"]);
export type BrowserZoomStep = z.infer<typeof BrowserZoomStep>;
export const BrowserCommand = z.discriminatedUnion("action", [
  z.object({ action: z.literal("state") }),
  z.object({
    action: z.literal("new"),
    url: z.string().max(8192).optional(),
    after: tabId.optional(),
  }),
  z.object({ action: z.literal("navigate"), url: z.string().min(1).max(8192) }),
  z.object({ action: z.literal("switch"), id: tabId }),
  z.object({ action: z.literal("close"), id: tabId }),
  z.object({ action: z.literal("reorder"), id: tabId, index: z.number().int().min(0) }),
  z.object({ action: z.literal("back") }),
  z.object({ action: z.literal("forward") }),
  z.object({ action: z.literal("reload") }),
  z.object({ action: z.literal("hardReload") }),
  z.object({ action: z.literal("stop") }),
  z.object({ action: z.literal("print") }),
  z.object({ action: z.literal("settings") }),
  z.object({ action: z.literal("zoom"), step: BrowserZoomStep }),
  z.object({ action: z.literal("overlay"), area: BrowserArea.optional() }),
  z.object({ action: z.literal("tabReload"), id: tabId }),
  z.object({ action: z.literal("tabDuplicate"), id: tabId }),
  z.object({ action: z.literal("tabPin"), id: tabId, pinned: z.boolean() }),
  z.object({ action: z.literal("tabMute"), id: tabId, muted: z.boolean() }),
  z.object({ action: z.literal("tabCloseOthers"), id: tabId }),
  z.object({ action: z.literal("tabCloseRight"), id: tabId }),
  z.object({ action: z.literal("tabReopen") }),
  z.object({ action: z.literal("tabIcon"), id: tabId }),
  z.object({ action: z.literal("sites"), visible: z.boolean() }),
  z.object({ action: z.literal("cookies") }),
  z.object({ action: z.literal("removeCookie"), id: z.string().min(1).max(32768) }),
  z.object({ action: z.literal("clearSite"), domain: z.string().min(1).max(253) }),
  z.object({ action: z.literal("devtools"), visible: z.boolean() }),
  z.object({ action: z.literal("network") }),
  z.object({ action: z.literal("networkRecord"), recording: z.boolean() }),
  z.object({ action: z.literal("networkClear") }),
  z.object({ action: z.literal("networkSave") }),
  z.object({ action: z.literal("networkDetail"), id: z.string().min(1).max(256) }),
  z.object({ action: z.literal("agent"), visible: z.boolean() }),
  z.object({ action: z.literal("agentApprove"), id: tabId }),
  z.object({ action: z.literal("agentAlways"), id: tabId }),
  z.object({ action: z.literal("agentDeny"), id: tabId }),
  z.object({ action: z.literal("agentControl") }),
  z.object({ action: z.literal("agentResume") }),
  z.object({ action: z.literal("agentStop") }),
  z.object({ action: z.literal("agentRevoke"), id: tabId }),
  z.object({ action: z.literal("downloadKeep"), id: tabId }),
  z.object({ action: z.literal("downloadDiscard"), id: tabId }),
  z.object({ action: z.literal("bookmarkToggle") }),
  z.object({ action: z.literal("bookmarkIcon"), id: tabId }),
]);
export type BrowserCommand = z.infer<typeof BrowserCommand>;

export interface BrowserTab {
  id: string;
  title: string;
  url: string;
  loading: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
  security: "https" | "http" | "none" | "error";
  pinned: boolean;
  muted: boolean;
  audible: boolean;
  zoom: number;
  iconRevision: number;
  error?: string;
}

export type BrowserAgentStatus =
  "idle" | "running" | "approval" | "paused" | "control" | "stopped" | "finished";

export type BrowserAuthorisation =
  { kind: "auto" } | { kind: "granted"; at: number } | { kind: "approved"; at: number };

export type BrowserActionState = "running" | "waiting" | "done" | "failed" | "denied" | "paused";

export interface BrowserAgentAction {
  id: number;
  tool: string;
  target: string;
  state: BrowserActionState;
  authorisation?: BrowserAuthorisation;
  startedAt: number;
  durationMs?: number;
  error?: string;
}

export interface BrowserAgentApproval {
  id: string;
  tool: string;
  origin: string;
  target: string;
  text?: string;
  canAlways: boolean;
}

export interface BrowserSiteGrant {
  id: string;
  tool: string;
  grantedAt: number;
}

export interface BrowserAgentState {
  status: BrowserAgentStatus;
  runId: string | null;
  task: string | null;
  steps: number;
  pace: number;
  limit: number;
  target: string | null;
  approval: BrowserAgentApproval | null;
  actions: BrowserAgentAction[];
  origin: string | null;
  grants: BrowserSiteGrant[];
}

export type BrowserTheme = "system" | "light" | "dark";

export interface BrowserAppearance {
  theme: BrowserTheme;
  darkPalette: string;
  lightPalette: string;
}

export interface BrowserState {
  tabs: BrowserTab[];
  activeId: string | null;
  sitesVisible: boolean;
  devtoolsVisible: boolean;
  agentVisible: boolean;
  agent: BrowserAgentState;
  appearance: BrowserAppearance;
  fullUrl: boolean;
  downloads: BrowserPendingDownload[];
  bookmarked: boolean;
  bookmarks: BrowserBookmarkLink[];
  canReopen: boolean;
}

export interface BrowserBookmarkLink {
  id: string;
  title: string;
  url: string;
}

export interface BrowserPendingDownload {
  id: string;
  fileName: string;
  host: string;
  bytes: number;
  ready: boolean;
}

export interface BrowserCookie {
  id: string;
  domain: string;
  name: string;
  path: string;
  secure: boolean;
  httpOnly: boolean;
  session: boolean;
  expirationDate?: number;
}

export type BrowserRequestState = "pending" | "finished" | "failed";

export interface BrowserHeader {
  name: string;
  value: string;
  redacted: boolean;
}

export interface BrowserNetworkEntry {
  id: string;
  url: string;
  method: string;
  resourceType: string;
  state: BrowserRequestState;
  status?: number;
  mimeType?: string;
  startedAt: number;
  duration?: number;
  size?: number;
  fromCache: boolean;
  error?: string;
}

export interface BrowserNetworkLog {
  tabId: string | null;
  recording: boolean;
  revision: number;
  dropped: number;
  entries: BrowserNetworkEntry[];
}

export interface BrowserNetworkBody {
  text: string;
  base64: boolean;
  truncated: boolean;
}

export interface BrowserNetworkDetail {
  entry: BrowserNetworkEntry;
  statusText?: string;
  requestHeaders: BrowserHeader[];
  responseHeaders: BrowserHeader[];
  postData?: string;
  body?: BrowserNetworkBody;
}

export interface BrowserNetworkSaved {
  saved: boolean;
  fileName?: string;
}

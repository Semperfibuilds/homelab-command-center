// SPDX-License-Identifier: MIT
export type DomainId = "network" | "bots" | "setup";

export type NetworkViewId = "topology" | "devices" | "ops" | "terminal";
export type BotsViewId = "office" | "roster" | "needs" | "mailbox" | "alerts";

export type SceneMode = "3d" | "2d";
export type QualityLevel = "high" | "balanced" | "low";

export type ThemeId =
  | "neural"
  | "sunset"
  | "frost"
  | "synthwave"
  | "terminal"
  | "ocean"
  | "forest"
  | "high-contrast";

/* ---------------- Network (Homelab) Types ---------------- */

export type DeviceKind =
  | "server"
  | "workstation"
  | "laptop"
  | "phone"
  | "tablet"
  | "nas"
  | "sbc"
  | "gpu"
  | "router"
  | "gateway";

export interface TelemetryPoint {
  ts: string;
  cpuPct: number;
  ramPct: number;
  diskPct: number;
}

export interface HomelabDevice {
  id: string;
  name: string;
  hostname: string;
  subtitle: string;
  ip: string;
  ipv6?: string;
  dnsName?: string;
  os: string;
  kind: DeviceKind;
  group: "servers" | "computers" | "mobile" | "network";
  online: boolean;
  isSelf?: boolean;
  connection: "self" | "direct" | "relay" | "lan" | "offline";
  relayRegion?: string;
  latencyMs: number | null;
  rxBytes: number;
  txBytes: number;
  lastSeen?: string;
  cpuPct?: number | null;
  ramPct?: number | null;
  diskPct?: number | null;
  uptimeSec?: number | null;
  keyExpiryDays?: number | null;
  tags: string[];
  controls: ("ping" | "ollama_unload")[];
}

export interface OllamaModel {
  name: string;
  sizeGb: number;
  quantization?: string;
  loaded: boolean;
  contextLength?: number;
}

export interface OllamaStatus {
  available: boolean;
  url: string;
  hostLabel: string;
  models: OllamaModel[];
  lastSpeedTest?: {
    model: string;
    tokensPerSec: number;
    ts: string;
    simulated?: boolean;
  } | null;
}

export interface SpeedTestEntry {
  id: string;
  ts: string;
  mode: "quick" | "fiber";
  downloadMbps: number;
  uploadMbps: number;
  latencyMs: number;
  jitterMs: number;
  bytesDown: number;
  bytesUp: number;
  confirmedUploadBytes: number;
  endpoint: string;
  simulated?: boolean;
}

export interface UptimeBucket {
  hour: string;
  online: number;
  total: number;
  gap: boolean;
}

export interface UptimeDeviceTimeline {
  deviceId: string;
  deviceName: string;
  uptimePct: number;
  buckets: UptimeBucket[];
}

export interface NetworkAlert {
  id: string;
  deviceId?: string;
  deviceName?: string;
  title: string;
  summary: string;
  severity: "critical" | "warning" | "info";
  ts: string;
  acknowledged: boolean;
  mutedUntil?: string | null;
}

export interface TopologyPosition {
  x: number;
  y: number;
}

export interface TopologyLayout {
  revision: number;
  updatedAt: string;
  positions: Record<string, TopologyPosition>;
}

export interface TailscaleDetection {
  connected: boolean;
  method: "socket" | "cli" | "api" | "oauth" | "demo" | "none";
  tailnet: string;
  selfHost: string;
  serveActive: boolean;
  serveUrl: string | null;
  funnelActive: boolean;
  peerCount: number;
  detail: string;
}

export interface NetworkState {
  source: "live" | "demo";
  generatedAt: string;
  tailscale: TailscaleDetection;
  host: {
    name: string;
    os: string;
    arch: string;
    cpuPct: number;
    ramPct: number;
    ramUsedGb: number;
    ramTotalGb: number;
    diskPct: number;
    uptimeSec: number;
  };
  devices: HomelabDevice[];
  history: TelemetryPoint[];
  ollama: OllamaStatus;
  speedTests: SpeedTestEntry[];
  speedTestRunning: boolean;
  speedTestCooldownSec: number;
  uptime: UptimeDeviceTimeline[];
  alerts: NetworkAlert[];
  topology: TopologyLayout;
  push: {
    available: boolean;
    enabled: boolean;
    publicKey: string;
    subscriptionCount: number;
  };
}

/* ---------------- Bots (Command Center) Types ---------------- */

export type BotStatus =
  | "working"
  | "communicating"
  | "waiting_on_human"
  | "idle"
  | "paused";

export type DivisionId =
  | "command"
  | "engineering"
  | "operations"
  | "analytics"
  | "sentinel"
  | "studio";

export type TaskStatus = "open" | "done" | "blocked" | string;

export interface FleetSummary {
  totalBots: number;
  activeBots: number;
  workingBots: number;
  communicatingBots: number;
  idleBots: number;
  waitingOnHumanBots: number;
  pausedBots: number;
  botsWithItemsWaitingOnHuman: number;
  overallCompletionPct: number;
  overallCompletionBasis: string;
  needsYouCount: number;
  mailboxCount: number;
  openMailboxCount: number;
  staleOpenMailboxCount: number;
}

export interface Division {
  id: DivisionId | string;
  name: string;
  lead: string | null;
  color: string;
  botIds: string[];
  botSlugs: string[];
  botCount: number;
  completionPct: number;
}

export interface BotTask {
  id: string;
  title: string;
  status: TaskStatus;
  source: string;
  completionPct: number;
}

export interface BotLink {
  label: string;
  url: string;
  kind: string;
}

export interface BotAlert {
  id: string;
  title: string;
  summary: string;
  severity: "critical" | "warning" | "info" | string;
  sourcePath: string;
}

export interface LatestHandoff {
  path: string;
  subject: string;
  status: string;
  fromBot: string;
  toBot: string;
  updatedAt: string;
}

export interface BotStructure {
  division: string;
  reportsTo: string;
  directReports: string[];
}

export interface Bot {
  id: string;
  slug: string;
  name: string;
  title: string;
  division: string;
  reportsTo: string;
  color: string;
  lastActiveAt: string | null;
  lastActiveAtLocal: string | null;
  completionPct: number | null;
  completionBasis: string;
  purpose: string;
  promptText: string;
  tasks: BotTask[];
  taskCounts: { open: number; done: number; total: number };
  links: BotLink[];
  alertsForHuman: BotAlert[];
  status: BotStatus | string;
  hasItemsWaitingOnHuman: boolean;
  currentActivity: string;
  latestHandoff: LatestHandoff | null;
  structure: BotStructure;
  provider?: string;
}

export interface NeedItem {
  id: string;
  botId: string;
  botName: string;
  division: string;
  title: string;
  summary: string;
  priority: "high" | "normal" | "low" | string;
  sourcePath: string;
  basis: string;
}

export interface MailboxItem {
  id: string;
  fromBot: string;
  toBot: string;
  toBots: string[];
  subject: string;
  status: string;
  kind: string;
  timestamp: string;
  timestampLocal: string;
  updatedAt: string;
  timestampBasis: string;
  sha16: string;
  path: string;
  preview: string;
  isOpen: boolean;
  staleOpen: boolean;
}

export interface ActiveComm {
  fromBotId: string;
  toBotId: string;
  fromBot: string;
  toBot: string;
  label: string;
  status: string;
  timestamp: string;
  path: string;
}

export interface CommandCenterState {
  schemaVersion: "1.0";
  generatedAt: string;
  generatedAtLocal: string;
  fleetSummary: FleetSummary;
  divisions: Division[];
  bots: Bot[];
  needsYou: NeedItem[];
  mailbox: MailboxItem[];
  mailboxTotal: number;
  activeComms: ActiveComm[];
  sources?: Record<string, string>;
}

export interface BotsStateResponse {
  source: "live" | "demo";
  syncedAt: string;
  hasLiveIngest: boolean;
  state: CommandCenterState;
}

export type CameraPresetId = string;
export type MailboxFilter = "all" | "open" | "current" | "stale";
export type RosterSort = "default" | "division" | "completion" | "open_tasks" | "name";

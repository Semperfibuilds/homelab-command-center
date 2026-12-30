// SPDX-License-Identifier: MIT
import type {
  ActiveComm,
  Bot,
  BotAlert,
  CommandCenterState,
  Division,
  FleetSummary,
  MailboxItem,
  NeedItem,
} from "./types";

const DIVISION_DEFAULTS: Record<string, { name: string; color: string }> = {
  command: { name: "Command Hub", color: "#f5a524" },
  engineering: { name: "Engineering Wing", color: "#3b82f6" },
  operations: { name: "Operations Wing", color: "#22c55e" },
  analytics: { name: "Analytics Wing", color: "#a3e635" },
  sentinel: { name: "Security Wing", color: "#a855f7" },
  studio: { name: "Studio Wing", color: "#f43f5e" },
};

export const BOT_STATUSES = [
  "working",
  "communicating",
  "waiting_on_human",
  "idle",
  "paused",
] as const;

const BOT_STATUS_SET = new Set<string>(BOT_STATUSES);

export const HEX_COLOR_RE = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

const MAX_ID_LEN = 128;
const MAX_LABEL_LEN = 256;
const MAX_TEXT_LEN = 2000;
const MAX_PROMPT_LEN = 4000;
const MAX_URL_LEN = 2048;

const FALLBACK_COLORS = ["#26e2d0", "#3b82f6", "#22c55e", "#f5a524", "#a855f7", "#f43f5e"];

function toSlug(input: string, fallback: string): string {
  const slug = input
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || fallback;
}

function clampString(value: string, maxLen: number): string {
  return value.length > maxLen ? value.slice(0, maxLen) : value;
}

function normalizeHexColor(value: string): string {
  const trimmed = value.trim();
  if (trimmed.length === 4) {
    const r = trimmed[1]!;
    const g = trimmed[2]!;
    const b = trimmed[3]!;
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  return trimmed.toLowerCase();
}

function ensureUniqueId(base: string, used: Set<string>): string {
  let candidate = base;
  let suffix = 2;
  while (used.has(candidate)) {
    const tag = `-${suffix}`;
    candidate = `${base.slice(0, Math.max(1, MAX_ID_LEN - tag.length))}${tag}`;
    suffix += 1;
  }
  used.add(candidate);
  return candidate;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function asString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function asNumber(value: unknown, fallback = 0): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isValidDateString(value: unknown): value is string {
  return isNonEmptyString(value) && !Number.isNaN(Date.parse(value));
}

function isValidNeedItem(item: unknown): item is Record<string, unknown> {
  return (
    isRecord(item) &&
    isNonEmptyString(item.title) &&
    (item.id === undefined || isNonEmptyString(item.id)) &&
    (item.botId === undefined || typeof item.botId === "string")
  );
}

function isValidMailboxItem(item: unknown): item is Record<string, unknown> {
  return (
    isRecord(item) &&
    (item.id === undefined || isNonEmptyString(item.id)) &&
    isNonEmptyString(item.fromBot) &&
    isNonEmptyString(item.toBot) &&
    isNonEmptyString(item.subject)
  );
}

function isValidActiveComm(item: unknown): item is Record<string, unknown> {
  return (
    isRecord(item) &&
    isNonEmptyString(item.fromBotId) &&
    isNonEmptyString(item.toBotId)
  );
}

function isValidDivisionItem(item: unknown): item is Record<string, unknown> {
  return isRecord(item) && isNonEmptyString(item.id) && isNonEmptyString(item.name);
}

function isValidAlertItem(item: unknown): item is Record<string, unknown> {
  return isRecord(item) && isNonEmptyString(item.id) && isNonEmptyString(item.title);
}

function safeDivisionColor(divisionId: string, index: number): string {
  return (
    DIVISION_DEFAULTS[divisionId]?.color ??
    FALLBACK_COLORS[index % FALLBACK_COLORS.length] ??
    "#94a3b8"
  );
}

function normalizeBotAlert(raw: Record<string, unknown>, index: number): BotAlert {
  return {
    id: clampString(asString(raw.id, `alert-${index + 1}`), MAX_ID_LEN),
    title: clampString(asString(raw.title, "Bot alert"), MAX_LABEL_LEN),
    summary: clampString(asString(raw.summary), MAX_TEXT_LEN),
    severity: asString(raw.severity, "warning"),
    sourcePath: clampString(asString(raw.sourcePath), MAX_URL_LEN),
  };
}

function normalizeBot(raw: Record<string, unknown>, index: number): Bot {
  const rawId = asString(raw.id).trim();
  const rawName = asString(raw.name).trim();
  const slugSource = asString(raw.slug).trim() || rawId || rawName || `bot-${index + 1}`;
  const slug = clampString(toSlug(slugSource, `bot-${index + 1}`), MAX_ID_LEN);
  const id = clampString(rawId || slug, MAX_ID_LEN);
  const name = clampString(rawName || slug || id, MAX_LABEL_LEN);
  const division = clampString(asString(raw.division, "command").trim() || "command", MAX_ID_LEN);
  const structure = isRecord(raw.structure) ? raw.structure : {};

  const tasks = Array.isArray(raw.tasks)
    ? raw.tasks
        .filter(isRecord)
        .map((t, idx) => ({
          id: clampString(asString(t.id, `${id}-t${idx + 1}`), MAX_ID_LEN),
          title: clampString(asString(t.title, "Task"), MAX_LABEL_LEN),
          status: asString(t.status, "open"),
          source: clampString(asString(t.source, "ingest"), MAX_LABEL_LEN),
          completionPct: Math.min(100, Math.max(0, asNumber(t.completionPct, t.status === "done" ? 100 : 0))),
        }))
    : [];

  const doneCount = tasks.filter((t) => t.status === "done").length;
  const openCount = tasks.length - doneCount;

  const taskCounts = isRecord(raw.taskCounts)
    ? {
        open: asNumber(raw.taskCounts.open, openCount),
        done: asNumber(raw.taskCounts.done, doneCount),
        total: asNumber(raw.taskCounts.total, tasks.length),
      }
    : { open: openCount, done: doneCount, total: tasks.length };

  const derivedCompletion =
    typeof raw.completionPct === "number" && Number.isFinite(raw.completionPct)
      ? Math.min(100, Math.max(0, Math.round(raw.completionPct)))
      : taskCounts.total > 0
        ? Math.round((taskCounts.done / taskCounts.total) * 100)
        : null;

  const alertsForHuman = Array.isArray(raw.alertsForHuman)
    ? raw.alertsForHuman.filter(isRecord).map(normalizeBotAlert)
    : Array.isArray(raw.alerts)
      ? raw.alerts.filter(isRecord).map(normalizeBotAlert)
      : [];

  const status = asString(raw.status, "idle");
  const waiting = Boolean(raw.hasItemsWaitingOnHuman) || status === "waiting_on_human";

  const links = Array.isArray(raw.links)
    ? raw.links
        .filter(isRecord)
        .map((l) => ({
          label: clampString(asString(l.label, "Link"), MAX_LABEL_LEN),
          url: clampString(asString(l.url), MAX_URL_LEN),
          kind: clampString(asString(l.kind, "external"), MAX_ID_LEN),
        }))
        .filter((l) => /^https?:\/\//i.test(l.url))
    : [];

  return {
    id,
    slug,
    name,
    title: clampString(asString(raw.title, name), MAX_LABEL_LEN),
    division,
    reportsTo: clampString(asString(raw.reportsTo), MAX_LABEL_LEN),
    color:
      typeof raw.color === "string"
        ? normalizeHexColor(raw.color)
        : safeDivisionColor(division, index),
    lastActiveAt: typeof raw.lastActiveAt === "string" ? raw.lastActiveAt : null,
    lastActiveAtLocal:
      typeof raw.lastActiveAtLocal === "string"
        ? clampString(raw.lastActiveAtLocal, MAX_ID_LEN)
        : null,
    completionPct: derivedCompletion,
    completionBasis: clampString(
      asString(
        raw.completionBasis,
        taskCounts.total > 0 ? `${taskCounts.done}/${taskCounts.total} tasks` : "No tracked tasks",
      ),
      MAX_LABEL_LEN,
    ),
    purpose: clampString(asString(raw.purpose), MAX_TEXT_LEN),
    promptText: clampString(asString(raw.promptText), MAX_PROMPT_LEN),
    tasks,
    taskCounts,
    links,
    alertsForHuman,
    status,
    hasItemsWaitingOnHuman: waiting,
    currentActivity: clampString(asString(raw.currentActivity), MAX_TEXT_LEN),
    latestHandoff: isRecord(raw.latestHandoff)
      ? {
          path: clampString(asString(raw.latestHandoff.path), MAX_URL_LEN),
          subject: clampString(asString(raw.latestHandoff.subject), MAX_LABEL_LEN),
          status: clampString(asString(raw.latestHandoff.status, "open"), MAX_ID_LEN),
          fromBot: clampString(asString(raw.latestHandoff.fromBot), MAX_LABEL_LEN),
          toBot: clampString(asString(raw.latestHandoff.toBot), MAX_LABEL_LEN),
          updatedAt: clampString(asString(raw.latestHandoff.updatedAt), MAX_ID_LEN),
        }
      : null,
    provider:
      typeof raw.provider === "string" ? clampString(raw.provider, MAX_LABEL_LEN) : undefined,
    structure: {
      division: clampString(asString(structure.division, division), MAX_ID_LEN),
      reportsTo: clampString(asString(structure.reportsTo, asString(raw.reportsTo)), MAX_LABEL_LEN),
      directReports: Array.isArray(structure.directReports)
        ? structure.directReports
            .filter((item): item is string => typeof item === "string")
            .map((item) => clampString(item, MAX_LABEL_LEN))
        : [],
    },
  };
}

function normalizeNeedItem(
  raw: Record<string, unknown>,
  index: number,
  usedIds: Set<string>,
): NeedItem {
  const rawId = asString(raw.id).trim();
  const botId = clampString(asString(raw.botId).trim(), MAX_ID_LEN);
  const botName = clampString(
    asString(raw.botName, botId || "Fleet").trim() || botId || "Fleet",
    MAX_LABEL_LEN,
  );
  const title = clampString(asString(raw.title).trim(), MAX_LABEL_LEN);
  const baseId =
    rawId ||
    `need-${toSlug(`${botId || botName}-${title}`, `item-${index + 1}`).slice(0, 64)}`;
  let id: string;
  if (rawId) {
    id = clampString(rawId, MAX_ID_LEN);
    usedIds.add(id);
  } else {
    id = ensureUniqueId(baseId, usedIds);
  }
  return {
    id,
    botId,
    botName,
    division: clampString(asString(raw.division, "command").trim() || "command", MAX_ID_LEN),
    title,
    summary: clampString(asString(raw.summary), MAX_TEXT_LEN),
    priority: asString(raw.priority, "normal"),
    sourcePath: clampString(asString(raw.sourcePath), MAX_URL_LEN),
    basis: clampString(asString(raw.basis), MAX_LABEL_LEN),
  };
}

function normalizeMailboxItem(
  raw: Record<string, unknown>,
  index: number,
  usedIds: Set<string>,
): MailboxItem {
  const rawId = asString(raw.id).trim();
  const fromBot = clampString(asString(raw.fromBot).trim(), MAX_LABEL_LEN);
  const toBot = clampString(asString(raw.toBot).trim(), MAX_LABEL_LEN);
  const subject = clampString(asString(raw.subject).trim(), MAX_LABEL_LEN);
  const status = asString(raw.status, "open");
  const isOpen = raw.isOpen !== undefined ? Boolean(raw.isOpen) : status === "open";
  const baseId =
    rawId ||
    `mail-${toSlug(`${fromBot}-${toBot}-${subject}`, `msg-${index + 1}`).slice(0, 64)}`;
  let id: string;
  if (rawId) {
    id = clampString(rawId, MAX_ID_LEN);
    usedIds.add(id);
  } else {
    id = ensureUniqueId(baseId, usedIds);
  }
  return {
    id,
    fromBot,
    toBot,
    toBots: Array.isArray(raw.toBots)
      ? raw.toBots
          .filter((item): item is string => typeof item === "string")
          .map((item) => clampString(item, MAX_LABEL_LEN))
      : [toBot].filter(Boolean),
    subject,
    status: clampString(status, MAX_ID_LEN),
    kind: clampString(asString(raw.kind, "handoff"), MAX_ID_LEN),
    timestamp: clampString(asString(raw.timestamp), MAX_ID_LEN),
    timestampLocal: clampString(asString(raw.timestampLocal), MAX_ID_LEN),
    updatedAt: clampString(asString(raw.updatedAt, asString(raw.timestamp)), MAX_ID_LEN),
    timestampBasis: clampString(asString(raw.timestampBasis), MAX_LABEL_LEN),
    sha16: clampString(asString(raw.sha16), MAX_ID_LEN),
    path: clampString(asString(raw.path), MAX_URL_LEN),
    preview: clampString(asString(raw.preview), MAX_TEXT_LEN),
    isOpen,
    staleOpen: Boolean(raw.staleOpen),
  };
}

function normalizeActiveComm(raw: Record<string, unknown>): ActiveComm {
  const fromBotId = clampString(asString(raw.fromBotId).trim(), MAX_ID_LEN);
  const toBotId = clampString(asString(raw.toBotId).trim(), MAX_ID_LEN);
  return {
    fromBotId,
    toBotId,
    fromBot: clampString(asString(raw.fromBot, fromBotId), MAX_LABEL_LEN),
    toBot: clampString(asString(raw.toBot, toBotId), MAX_LABEL_LEN),
    label: clampString(asString(raw.label), MAX_LABEL_LEN),
    status: clampString(asString(raw.status, "open"), MAX_ID_LEN),
    timestamp: clampString(asString(raw.timestamp), MAX_ID_LEN),
    path: clampString(asString(raw.path), MAX_URL_LEN),
  };
}

function deriveDivisions(bots: Bot[], rawDivisions: unknown): Division[] {
  const provided = new Map<string, Record<string, unknown>>();
  if (Array.isArray(rawDivisions)) {
    for (const d of rawDivisions) {
      if (isValidDivisionItem(d)) {
        provided.set(String(d.id), d);
      }
    }
  }

  const orderedIds: string[] = [];
  for (const id of provided.keys()) orderedIds.push(id);
  for (const bot of bots) {
    if (!orderedIds.includes(bot.division)) orderedIds.push(bot.division);
  }

  return orderedIds.map((id, idx) => {
    const src = provided.get(id);
    const members = bots.filter((b) => b.division === id);
    const scored = members.filter((b) => typeof b.completionPct === "number");
    const avgCompletion =
      scored.length > 0
        ? Math.round(scored.reduce((sum, b) => sum + (b.completionPct ?? 0), 0) / scored.length)
        : 0;
    const def = DIVISION_DEFAULTS[id];
    return {
      id: clampString(id, MAX_ID_LEN),
      name: clampString(src ? asString(src.name, def?.name ?? id) : (def?.name ?? id), MAX_LABEL_LEN),
      lead: src && typeof src.lead === "string" ? clampString(src.lead, MAX_LABEL_LEN) : null,
      color:
        src && typeof src.color === "string"
          ? normalizeHexColor(src.color)
          : safeDivisionColor(id, idx),
      botIds: members.map((b) => b.id),
      botSlugs: members.map((b) => b.slug),
      botCount: members.length,
      completionPct:
        src && typeof src.completionPct === "number"
          ? Math.round(src.completionPct)
          : avgCompletion,
    };
  });
}

function deriveSummary(
  bots: Bot[],
  needsYou: NeedItem[],
  mailbox: MailboxItem[],
  rawSummary: Record<string, unknown>,
): FleetSummary {
  const workingBots = bots.filter((b) => b.status === "working").length;
  const communicatingBots = bots.filter((b) => b.status === "communicating").length;
  const waitingOnHumanBots = bots.filter((b) => b.status === "waiting_on_human").length;
  const pausedBots = bots.filter((b) => b.status === "paused").length;
  const idleBots = bots.filter((b) => b.status === "idle").length;
  const activeBots = bots.length - pausedBots;
  const scored = bots.filter((b) => typeof b.completionPct === "number");
  const avgPct =
    scored.length > 0
      ? Math.round(scored.reduce((sum, b) => sum + (b.completionPct ?? 0), 0) / scored.length)
      : 0;

  return {
    totalBots: asNumber(rawSummary.totalBots, bots.length),
    activeBots: asNumber(rawSummary.activeBots, activeBots),
    workingBots: asNumber(rawSummary.workingBots, workingBots),
    communicatingBots: asNumber(rawSummary.communicatingBots, communicatingBots),
    idleBots: asNumber(rawSummary.idleBots, idleBots),
    waitingOnHumanBots: asNumber(rawSummary.waitingOnHumanBots, waitingOnHumanBots),
    pausedBots: asNumber(rawSummary.pausedBots, pausedBots),
    botsWithItemsWaitingOnHuman: asNumber(
      rawSummary.botsWithItemsWaitingOnHuman,
      bots.filter((b) => b.hasItemsWaitingOnHuman).length,
    ),
    overallCompletionPct: asNumber(rawSummary.overallCompletionPct, avgPct),
    overallCompletionBasis: asString(
      rawSummary.overallCompletionBasis,
      scored.length > 0 ? `Average across ${scored.length} bots with tracked tasks` : "No bots reporting tasks",
    ),
    needsYouCount: asNumber(rawSummary.needsYouCount, needsYou.length),
    mailboxCount: asNumber(rawSummary.mailboxCount, mailbox.length),
    openMailboxCount: asNumber(
      rawSummary.openMailboxCount,
      mailbox.filter((m) => m.isOpen).length,
    ),
    staleOpenMailboxCount: asNumber(
      rawSummary.staleOpenMailboxCount,
      mailbox.filter((m) => m.staleOpen).length,
    ),
  };
}

export function assertBotIngestPayload(value: unknown): CommandCenterState {
  if (!isRecord(value)) {
    throw new Error("Payload must be a JSON object");
  }
  if (value.schemaVersion !== undefined && value.schemaVersion !== "1.0") {
    throw new Error('schemaVersion must be "1.0"');
  }
  if (value.generatedAt !== undefined && !isValidDateString(value.generatedAt)) {
    throw new Error("generatedAt must be a valid ISO-8601 timestamp string");
  }
  if (!Array.isArray(value.bots)) {
    throw new Error("bots must be an array");
  }
  if (value.bots.length > 200) {
    throw new Error("bots array exceeds maximum supported size (200)");
  }
  if (
    !value.bots.every(
      (bot) => isRecord(bot) && (isNonEmptyString(bot.name) || isNonEmptyString(bot.id)),
    )
  ) {
    throw new Error("each bot must be an object with a non-empty string name (or id)");
  }
  if (
    value.needsYou !== undefined &&
    (!Array.isArray(value.needsYou) || !value.needsYou.every(isValidNeedItem))
  ) {
    throw new Error("needsYou items must include a non-empty string title");
  }
  if (
    value.mailbox !== undefined &&
    (!Array.isArray(value.mailbox) || !value.mailbox.every(isValidMailboxItem))
  ) {
    throw new Error("mailbox items must include string fromBot, toBot, and subject");
  }
  if (
    value.activeComms !== undefined &&
    (!Array.isArray(value.activeComms) || !value.activeComms.every(isValidActiveComm))
  ) {
    throw new Error("activeComms items must include string fromBotId and toBotId");
  }
  if (
    value.divisions !== undefined &&
    (!Array.isArray(value.divisions) || !value.divisions.every(isValidDivisionItem))
  ) {
    throw new Error("divisions items must include string id and name");
  }
  if (Array.isArray(value.divisions)) {
    for (const rawDiv of value.divisions as Record<string, unknown>[]) {
      if (
        rawDiv.color !== undefined &&
        (typeof rawDiv.color !== "string" || !HEX_COLOR_RE.test(rawDiv.color.trim()))
      ) {
        throw new Error(
          `Invalid color "${String(rawDiv.color)}" for division "${String(rawDiv.id)}"; expected #RGB or #RRGGBB hex`,
        );
      }
    }
  }
  if (
    value.alerts !== undefined &&
    (!Array.isArray(value.alerts) || !value.alerts.every(isValidAlertItem))
  ) {
    throw new Error("alerts items must include string id and title");
  }

  for (const rawBot of value.bots as Record<string, unknown>[]) {
    const botLabel = asString(rawBot.id).trim() || asString(rawBot.name).trim() || "unknown";
    if (isNonEmptyString(rawBot.id) && rawBot.id.trim().length > MAX_ID_LEN) {
      throw new Error(`Bot id "${botLabel.slice(0, 32)}…" exceeds maximum length (${MAX_ID_LEN})`);
    }
    if (
      rawBot.color !== undefined &&
      (typeof rawBot.color !== "string" || !HEX_COLOR_RE.test(rawBot.color.trim()))
    ) {
      throw new Error(
        `Invalid color "${String(rawBot.color)}" for bot "${botLabel}"; expected #RGB or #RRGGBB hex`,
      );
    }
    if (
      rawBot.status !== undefined &&
      (typeof rawBot.status !== "string" || !BOT_STATUS_SET.has(rawBot.status))
    ) {
      throw new Error(
        `Invalid status "${String(rawBot.status)}" for bot "${botLabel}"; expected one of: ${BOT_STATUSES.join(", ")}`,
      );
    }
  }

  const bots = (value.bots as Record<string, unknown>[]).map(normalizeBot);
  const seenBotIds = new Set<string>();
  for (const bot of bots) {
    if (seenBotIds.has(bot.id)) {
      throw new Error(`Duplicate bot id "${bot.id}" in bots array`);
    }
    seenBotIds.add(bot.id);
  }

  // Attach optional top-level alerts onto their matching bot (or first bot) if botId is supplied
  if (Array.isArray(value.alerts)) {
    for (const [idx, rawAlert] of (value.alerts as Record<string, unknown>[]).entries()) {
      const targetBotId = asString(rawAlert.botId);
      const target = targetBotId ? bots.find((b) => b.id === targetBotId) : bots[0];
      if (target) {
        target.alertsForHuman.push(normalizeBotAlert(rawAlert, idx));
      }
    }
  }

  const usedNeedIds = new Set<string>();
  const needsYou = Array.isArray(value.needsYou)
    ? (value.needsYou as Record<string, unknown>[]).map((item, idx) =>
        normalizeNeedItem(item, idx, usedNeedIds),
      )
    : [];
  const usedMailIds = new Set<string>();
  const mailbox = Array.isArray(value.mailbox)
    ? (value.mailbox as Record<string, unknown>[]).map((item, idx) =>
        normalizeMailboxItem(item, idx, usedMailIds),
      )
    : [];
  const activeComms = Array.isArray(value.activeComms)
    ? (value.activeComms as Record<string, unknown>[]).map(normalizeActiveComm)
    : [];
  const divisions = deriveDivisions(bots, value.divisions);
  const summarySource = isRecord(value.fleetSummary) ? value.fleetSummary : {};
  const fleetSummary = deriveSummary(bots, needsYou, mailbox, summarySource);

  const generatedAt = isValidDateString(value.generatedAt)
    ? value.generatedAt.trim()
    : new Date().toISOString();

  return {
    schemaVersion: "1.0",
    generatedAt,
    generatedAtLocal: asString(value.generatedAtLocal, generatedAt),
    fleetSummary,
    divisions,
    bots,
    needsYou,
    mailbox,
    mailboxTotal: asNumber(value.mailboxTotal, mailbox.length),
    activeComms,
    sources: isRecord(value.sources)
      ? (value.sources as Record<string, string>)
      : undefined,
  };
}

export function createEmptyCommandCenterState(): CommandCenterState {
  const now = new Date().toISOString();
  return {
    schemaVersion: "1.0",
    generatedAt: now,
    generatedAtLocal: now,
    fleetSummary: {
      totalBots: 0,
      activeBots: 0,
      workingBots: 0,
      communicatingBots: 0,
      idleBots: 0,
      waitingOnHumanBots: 0,
      pausedBots: 0,
      botsWithItemsWaitingOnHuman: 0,
      overallCompletionPct: 0,
      overallCompletionBasis: "No bots connected yet",
      needsYouCount: 0,
      mailboxCount: 0,
      openMailboxCount: 0,
      staleOpenMailboxCount: 0,
    },
    divisions: [],
    bots: [],
    needsYou: [],
    mailbox: [],
    mailboxTotal: 0,
    activeComms: [],
  };
}

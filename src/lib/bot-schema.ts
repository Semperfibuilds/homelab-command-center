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

const FALLBACK_COLORS = ["#26e2d0", "#3b82f6", "#22c55e", "#f5a524", "#a855f7", "#f43f5e"];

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
    isNonEmptyString(item.id) &&
    isNonEmptyString(item.botId) &&
    isNonEmptyString(item.title)
  );
}

function isValidMailboxItem(item: unknown): item is Record<string, unknown> {
  return (
    isRecord(item) &&
    isNonEmptyString(item.id) &&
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
    id: asString(raw.id, `alert-${index + 1}`),
    title: asString(raw.title, "Bot alert"),
    summary: asString(raw.summary),
    severity: asString(raw.severity, "warning"),
    sourcePath: asString(raw.sourcePath),
  };
}

function normalizeBot(raw: Record<string, unknown>, index: number): Bot {
  const rawId = asString(raw.id).trim();
  const rawName = asString(raw.name).trim();
  const slugSource = asString(raw.slug).trim() || rawId || rawName || `bot-${index + 1}`;
  const slug =
    slugSource
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, "-")
      .replace(/^-|-$/g, "") || `bot-${index + 1}`;
  const id = rawId || slug;
  const name = rawName || slug || id;
  const division = asString(raw.division, "command").trim() || "command";
  const structure = isRecord(raw.structure) ? raw.structure : {};

  const tasks = Array.isArray(raw.tasks)
    ? raw.tasks
        .filter(isRecord)
        .map((t, idx) => ({
          id: asString(t.id, `${id}-t${idx + 1}`),
          title: asString(t.title, "Task"),
          status: asString(t.status, "open"),
          source: asString(t.source, "ingest"),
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
          label: asString(l.label, "Link"),
          url: asString(l.url),
          kind: asString(l.kind, "external"),
        }))
        .filter((l) => /^https?:\/\//i.test(l.url))
    : [];

  return {
    id,
    slug,
    name,
    title: asString(raw.title, name),
    division,
    reportsTo: asString(raw.reportsTo),
    color: asString(raw.color, safeDivisionColor(division, index)),
    lastActiveAt: typeof raw.lastActiveAt === "string" ? raw.lastActiveAt : null,
    lastActiveAtLocal:
      typeof raw.lastActiveAtLocal === "string" ? raw.lastActiveAtLocal : null,
    completionPct: derivedCompletion,
    completionBasis: asString(
      raw.completionBasis,
      taskCounts.total > 0 ? `${taskCounts.done}/${taskCounts.total} tasks` : "No tracked tasks",
    ),
    purpose: asString(raw.purpose),
    promptText: asString(raw.promptText),
    tasks,
    taskCounts,
    links,
    alertsForHuman,
    status,
    hasItemsWaitingOnHuman: waiting,
    currentActivity: asString(raw.currentActivity),
    latestHandoff: isRecord(raw.latestHandoff)
      ? {
          path: asString(raw.latestHandoff.path),
          subject: asString(raw.latestHandoff.subject),
          status: asString(raw.latestHandoff.status, "open"),
          fromBot: asString(raw.latestHandoff.fromBot),
          toBot: asString(raw.latestHandoff.toBot),
          updatedAt: asString(raw.latestHandoff.updatedAt),
        }
      : null,
    provider: typeof raw.provider === "string" ? raw.provider : undefined,
    structure: {
      division: asString(structure.division, division),
      reportsTo: asString(structure.reportsTo, asString(raw.reportsTo)),
      directReports: Array.isArray(structure.directReports)
        ? structure.directReports.filter((item): item is string => typeof item === "string")
        : [],
    },
  };
}

function normalizeNeedItem(raw: Record<string, unknown>): NeedItem {
  return {
    id: asString(raw.id),
    botId: asString(raw.botId),
    botName: asString(raw.botName, asString(raw.botId)),
    division: asString(raw.division, "command"),
    title: asString(raw.title),
    summary: asString(raw.summary),
    priority: asString(raw.priority, "normal"),
    sourcePath: asString(raw.sourcePath),
    basis: asString(raw.basis),
  };
}

function normalizeMailboxItem(raw: Record<string, unknown>): MailboxItem {
  const status = asString(raw.status, "open");
  const isOpen = raw.isOpen !== undefined ? Boolean(raw.isOpen) : status === "open";
  return {
    id: asString(raw.id),
    fromBot: asString(raw.fromBot),
    toBot: asString(raw.toBot),
    toBots: Array.isArray(raw.toBots)
      ? raw.toBots.filter((item): item is string => typeof item === "string")
      : [asString(raw.toBot)].filter(Boolean),
    subject: asString(raw.subject),
    status,
    kind: asString(raw.kind, "handoff"),
    timestamp: asString(raw.timestamp),
    timestampLocal: asString(raw.timestampLocal),
    updatedAt: asString(raw.updatedAt, asString(raw.timestamp)),
    timestampBasis: asString(raw.timestampBasis),
    sha16: asString(raw.sha16),
    path: asString(raw.path),
    preview: asString(raw.preview),
    isOpen,
    staleOpen: Boolean(raw.staleOpen),
  };
}

function normalizeActiveComm(raw: Record<string, unknown>): ActiveComm {
  return {
    fromBotId: asString(raw.fromBotId),
    toBotId: asString(raw.toBotId),
    fromBot: asString(raw.fromBot, asString(raw.fromBotId)),
    toBot: asString(raw.toBot, asString(raw.toBotId)),
    label: asString(raw.label),
    status: asString(raw.status, "open"),
    timestamp: asString(raw.timestamp),
    path: asString(raw.path),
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
      id,
      name: src ? asString(src.name, def?.name ?? id) : (def?.name ?? id),
      lead: src && typeof src.lead === "string" ? src.lead : null,
      color: src ? asString(src.color, safeDivisionColor(id, idx)) : safeDivisionColor(id, idx),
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
    throw new Error("needsYou items must include string id, botId, and title");
  }
  if (
    value.mailbox !== undefined &&
    (!Array.isArray(value.mailbox) || !value.mailbox.every(isValidMailboxItem))
  ) {
    throw new Error("mailbox items must include string id, fromBot, toBot, and subject");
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
  if (
    value.alerts !== undefined &&
    (!Array.isArray(value.alerts) || !value.alerts.every(isValidAlertItem))
  ) {
    throw new Error("alerts items must include string id and title");
  }

  const bots = (value.bots as Record<string, unknown>[]).map(normalizeBot);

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

  const needsYou = Array.isArray(value.needsYou)
    ? (value.needsYou as Record<string, unknown>[]).map(normalizeNeedItem)
    : [];
  const mailbox = Array.isArray(value.mailbox)
    ? (value.mailbox as Record<string, unknown>[]).map(normalizeMailboxItem)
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

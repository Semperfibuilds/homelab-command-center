// SPDX-License-Identifier: MIT
"use client";

import { create } from "zustand";
import { readSavedQuality, saveQuality } from "@/lib/quality";
import { applyThemeToDocument, DEFAULT_THEME, readSavedTheme } from "@/lib/themes";
import type {
  BotsStateResponse,
  BotsViewId,
  CameraPresetId,
  CommandCenterState,
  DomainId,
  MailboxFilter,
  NetworkState,
  NetworkViewId,
  QualityLevel,
  RosterSort,
  SceneMode,
  ThemeId,
} from "@/lib/types";

interface CommandCenterStore {
  // Navigation
  domain: DomainId;
  networkView: NetworkViewId;
  botsView: BotsViewId;
  networkSceneMode: SceneMode;
  officeSceneMode: SceneMode;
  tvMode: boolean;
  paletteOpen: boolean;

  // Theme & quality
  theme: ThemeId;
  quality: QualityLevel;

  // Network state
  networkState: NetworkState | null;
  networkLoading: boolean;
  networkError: string | null;
  selectedDeviceId: string | null;

  // Bots state
  botsState: CommandCenterState | null;
  botsSource: "live" | "demo";
  botsSyncedAt: string | null;
  botsHasLiveIngest: boolean;
  botsLoading: boolean;
  botsError: string | null;

  // Bots UI state
  selectedBotId: string | null;
  hoveredBotId: string | null;
  inspectorOpen: boolean;
  cameraPreset: CameraPresetId;
  cameraRevision: number;
  cameraFocusBotId: string | null;
  search: string;
  divisionFilter: string;
  statusFilter: string;
  rosterSort: RosterSort;
  mailboxFilter: MailboxFilter;
  assistantLaunchUrl: string;
  workspaceChatUrl: string;
  workspaceDocsUrl: string;

  // Actions
  setDomain: (domain: DomainId) => void;
  setNetworkView: (view: NetworkViewId) => void;
  setBotsView: (view: BotsViewId) => void;
  setNetworkSceneMode: (mode: SceneMode) => void;
  setOfficeSceneMode: (mode: SceneMode) => void;
  setTvMode: (active: boolean) => void;
  setPaletteOpen: (open: boolean) => void;
  setTheme: (theme: ThemeId) => void;
  hydrateTheme: () => void;
  setQuality: (quality: QualityLevel) => void;
  hydrateQuality: (viewportWidth: number) => void;

  applyNetworkState: (state: NetworkState) => void;
  setNetworkLoading: (loading: boolean) => void;
  setNetworkError: (error: string | null) => void;
  selectDevice: (deviceId: string | null) => void;

  applyBotsResponse: (res: BotsStateResponse) => void;
  setBotsLoading: (loading: boolean) => void;
  setBotsError: (error: string | null) => void;
  selectBot: (botId: string | null, openInspector?: boolean) => void;
  setHoveredBotId: (botId: string | null) => void;
  setInspectorOpen: (open: boolean) => void;
  setCameraPreset: (preset: CameraPresetId) => void;
  resetCamera: () => void;
  setSearch: (query: string) => void;
  setDivisionFilter: (division: string) => void;
  setStatusFilter: (status: string) => void;
  setRosterSort: (sort: RosterSort) => void;
  setMailboxFilter: (filter: MailboxFilter) => void;
  setAssistantLaunchUrl: (url: string) => void;
  setWorkspaceChatUrl: (url: string) => void;
  setWorkspaceDocsUrl: (url: string) => void;
  openAlerts: () => void;
}

export const useCommandCenter = create<CommandCenterStore>((set) => ({
  domain: "network",
  networkView: "topology",
  botsView: "office",
  networkSceneMode: "3d",
  officeSceneMode: "3d",
  tvMode: false,
  paletteOpen: false,

  theme: DEFAULT_THEME,
  quality: "balanced",

  networkState: null,
  networkLoading: true,
  networkError: null,
  selectedDeviceId: null,

  botsState: null,
  botsSource: "demo",
  botsSyncedAt: null,
  botsHasLiveIngest: false,
  botsLoading: true,
  botsError: null,

  selectedBotId: null,
  hoveredBotId: null,
  inspectorOpen: false,
  cameraPreset: "overview",
  cameraRevision: 0,
  cameraFocusBotId: null,
  search: "",
  divisionFilter: "all",
  statusFilter: "all",
  rosterSort: "default",
  mailboxFilter: "all",
  assistantLaunchUrl: "",
  workspaceChatUrl: "",
  workspaceDocsUrl: "",

  setDomain: (domain) => set({ domain }),
  setNetworkView: (networkView) => set({ domain: "network", networkView }),
  setBotsView: (botsView) => set({ domain: "bots", botsView }),
  setNetworkSceneMode: (networkSceneMode) => set({ networkSceneMode }),
  setOfficeSceneMode: (officeSceneMode) => set({ officeSceneMode }),
  setTvMode: (tvMode) => set({ tvMode }),
  setPaletteOpen: (paletteOpen) => set({ paletteOpen }),

  setTheme: (theme) => {
    applyThemeToDocument(theme, true);
    set({ theme });
  },
  hydrateTheme: () => {
    const saved = readSavedTheme();
    applyThemeToDocument(saved, false);
    set({ theme: saved });
  },
  setQuality: (quality) => {
    saveQuality(quality);
    set({ quality });
  },
  hydrateQuality: (viewportWidth) => {
    set({ quality: readSavedQuality(viewportWidth) });
  },

  applyNetworkState: (networkState) =>
    set({ networkState, networkLoading: false, networkError: null }),
  setNetworkLoading: (networkLoading) => set({ networkLoading }),
  setNetworkError: (networkError) => set({ networkError, networkLoading: false }),
  selectDevice: (selectedDeviceId) => set({ selectedDeviceId }),

  applyBotsResponse: (res) =>
    set({
      botsState: res.state,
      botsSource: res.source,
      botsSyncedAt: res.syncedAt,
      botsHasLiveIngest: res.hasLiveIngest,
      botsLoading: false,
      botsError: null,
    }),
  setBotsLoading: (botsLoading) => set({ botsLoading }),
  setBotsError: (botsError) => set({ botsError, botsLoading: false }),

  selectBot: (selectedBotId, openInspector = true) =>
    set((s) => ({
      domain: selectedBotId ? "bots" : s.domain,
      selectedBotId,
      cameraFocusBotId: selectedBotId,
      cameraRevision: s.cameraRevision + 1,
      inspectorOpen: selectedBotId ? openInspector : false,
    })),
  setHoveredBotId: (hoveredBotId) => set({ hoveredBotId }),
  setInspectorOpen: (inspectorOpen) => set({ inspectorOpen }),
  setCameraPreset: (cameraPreset) =>
    set((s) => ({
      domain: "bots",
      botsView: "office",
      cameraPreset,
      cameraFocusBotId: null,
      cameraRevision: s.cameraRevision + 1,
    })),
  resetCamera: () =>
    set((s) => ({
      cameraPreset: "overview",
      cameraFocusBotId: null,
      cameraRevision: s.cameraRevision + 1,
    })),
  setSearch: (search) => set({ search }),
  setDivisionFilter: (divisionFilter) => set({ divisionFilter }),
  setStatusFilter: (statusFilter) => set({ statusFilter }),
  setRosterSort: (rosterSort) => set({ rosterSort }),
  setMailboxFilter: (mailboxFilter) => set({ mailboxFilter }),
  setAssistantLaunchUrl: (assistantLaunchUrl) => set({ assistantLaunchUrl }),
  setWorkspaceChatUrl: (workspaceChatUrl) => set({ workspaceChatUrl }),
  setWorkspaceDocsUrl: (workspaceDocsUrl) => set({ workspaceDocsUrl }),
  openAlerts: () => set({ domain: "bots", botsView: "alerts" }),
}));

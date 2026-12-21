import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { useChartStore, type SupportedChartType, type ExtendedChartData } from './chart-store';
import { getDefaultConfigForType, type ExtendedChartOptions } from './chart-defaults';
import { getDefaultImageConfig } from './plugins/universal-image-plugin';
import { useTemplateStore } from './template-store';
import { useTemplateWorkspaceStore } from './stores/template-workspace-store';
import { createExpiringStorage } from './storage-utils';
import { useFormatGalleryStore } from './stores/format-gallery-store';
import { extractFormatStructure, formatStructureForPrompt } from './format-utils';
import type { ChartOptions } from 'chart.js';
import { extractContentFromChartData, suggestChartTypes } from './variant-engine';
import { useChartStyleStore } from './stores/chart-style-store';
import { reconcilePointIdentity } from './data-binding/data-normalizer';
import { defaultFormats } from './format-defaults';

// Helper functions for mode-specific initial chat greetings & thread keys
export const CHART_INITIAL_GREETING = 'Hi! Describe the chart you want to create, or ask me to modify an existing chart.';
export const TEMPLATE_INITIAL_GREETING = 'Describe your chart content. You can optionally select a template first, or browse templates after generation.';

export const getInitialMessageForMode = (mode: 'chart' | 'template' = 'chart'): ChatMessage => {
  return {
    role: 'assistant',
    content: mode === 'template' ? TEMPLATE_INITIAL_GREETING : CHART_INITIAL_GREETING,
    timestamp: Date.now()
  };
};

const getInitialMessage = (mode: 'chart' | 'template' = 'chart'): ChatMessage => getInitialMessageForMode(mode);

export const resolveTemplateThreadKey = (draftId?: string | null): string => {
  return draftId ? `template:${draftId}` : 'template:__empty__';
};

export const resolveChartEntityThreadKey = (chartState?: any): string => {
  const raw = chartState || useChartStore.getState();
  const standalone =
    raw?.activeWorkspace === 'template' && raw?.parkedStandaloneWorkspace
      ? raw.parkedStandaloneWorkspace
      : raw;
  if (!standalone?.hasJSON || !(standalone?.chartData?.datasets?.length > 0)) {
    return 'chart:__empty__';
  }
  if (standalone.chartMode === 'grouped') {
    const activeGroup = (standalone.groups || []).find((g: any) => g.id === standalone.activeGroupId);
    if (activeGroup?.sourceId) {
      return `chart:cloud:${activeGroup.sourceId}`;
    }
    return `chart:group:${standalone.activeGroupId || 'default'}`;
  }
  const activeDs = standalone.chartData.datasets[standalone.activeDatasetIndex ?? 0];
  if (activeDs?.sourceId) {
    return `chart:cloud:${activeDs.sourceId}`;
  }
  if (activeDs?.localThreadId) {
    return `chart:local:${activeDs.localThreadId}`;
  }
  return `chart:single:${standalone.activeDatasetIndex ?? 0}`;
};

const resolveLiveBackendIdForWorkspace = (mode: 'chart' | 'template'): string | null => {
  if (mode === 'template') {
    const activeDraft = useTemplateWorkspaceStore.getState().getActiveDraft();
    return activeDraft?.cloudConversationId || null;
  }
  const raw = useChartStore.getState();
  const standalone =
    raw.activeWorkspace === 'template' && raw.parkedStandaloneWorkspace
      ? raw.parkedStandaloneWorkspace
      : raw;
  if (!standalone.hasJSON || !(standalone.chartData?.datasets?.length > 0)) {
    return null;
  }
  if (standalone.chartMode === 'grouped') {
    const activeGroup = (standalone.groups || []).find((g: any) => g.id === standalone.activeGroupId);
    return activeGroup?.sourceId || null;
  }
  return standalone.chartData.datasets[standalone.activeDatasetIndex ?? 0]?.sourceId || null;
};

const sanitizeChartConfigForAI = (rawLiveConfig: any) => {
  if (!rawLiveConfig) return rawLiveConfig;
  return {
    ...rawLiveConfig,
    ...(rawLiveConfig.background?.imageUrl?.startsWith?.('data:')
      ? { background: { ...rawLiveConfig.background, imageUrl: null } }
      : {}),
    ...(rawLiveConfig.watermark?.imageUrl?.startsWith?.('data:')
      ? { watermark: { ...rawLiveConfig.watermark, imageUrl: null } }
      : {}),
  };
};

export const buildLiveChartSnapshotForWorkspace = (mode: 'chart' | 'template'): ChartSnapshot | null => {
  const chartStore = useChartStore.getState();
  if (mode === 'template') {
    const activeDraft = useTemplateWorkspaceStore.getState().getActiveDraft();
    if (
      chartStore.activeWorkspace !== 'template' ||
      !activeDraft ||
      !chartStore.hasJSON ||
      !(chartStore.chartData?.datasets?.length > 0)
    ) {
      return null;
    }
    return {
      chartType: chartStore.chartType,
      chartData: chartStore.chartData,
      chartConfig: sanitizeChartConfigForAI(chartStore.getActiveChartConfig?.() ?? chartStore.chartConfig),
    };
  }
  if (
    chartStore.activeWorkspace !== 'chart' ||
    !chartStore.hasJSON ||
    !(chartStore.chartData?.datasets?.length > 0)
  ) {
    return null;
  }
  return {
    chartType: chartStore.chartType,
    chartData: chartStore.chartData,
    chartConfig: sanitizeChartConfigForAI(chartStore.getActiveChartConfig?.() ?? chartStore.chartConfig),
  };
};

// Re-entrancy guards so store subscriptions never race AI commits or thread swaps
let isCommittingAiResponse = false;
let isSyncingThread = false;

const isTrivialThread = (messages: ChatMessage[]): boolean => {
  return messages.every((m) => isGreetingOrErrorMessage(m) && !m.isError);
};

// Server API base - call directly to pass credentials properly
const getBaseUrl = () => {
  return process.env.NEXT_PUBLIC_SERVER_URL || 'http://localhost:5000';
}
const globalServerAPILink = `${getBaseUrl()}/api/process-chart-enhanced`

/**
 * Dimension-system properties the AI has no concept of — never override these.
 * Everything else (background, visualSettings, etc.) is user-modifiable via AI chat.
 */
const AI_PROTECTED_CONFIG_KEYS = new Set([
  'responsive',
  'manualDimensions',
  'dynamicDimension',
  'templateDimensions',
  'originalDimensions',
  'width',
  'height',
]);

/**
 * Deep-merge AI config overrides into the current chart config.
 * - Frontend-owned properties (dimensions, background, visual settings) are never overridden
 * - Objects are recursively merged (preserves properties AI didn't return)
 * - Arrays and primitives from the override replace the base value
 * - Properties only in the base are preserved
 */
function deepMergeChartConfig(
  base: Record<string, any>,
  override: Record<string, any>
): Record<string, any> {
  const result = { ...base };

  for (const key of Object.keys(override)) {
    // Skip frontend-owned properties — AI must never override these
    if (AI_PROTECTED_CONFIG_KEYS.has(key)) continue;

    const baseVal = base[key];
    const overrideVal = override[key];

    if (
      overrideVal !== null &&
      overrideVal !== undefined &&
      typeof overrideVal === 'object' &&
      !Array.isArray(overrideVal) &&
      typeof baseVal === 'object' &&
      !Array.isArray(baseVal) &&
      baseVal !== null
    ) {
      // Both are plain objects: recurse to preserve nested properties
      result[key] = deepMergeChartConfig(baseVal, overrideVal);
    } else {
      // Override wins for primitives, arrays, null, and type mismatches
      result[key] = overrideVal;
    }
  }

  return result;
}

// In-flight request control
let currentRequestController: AbortController | null = null;
const REQUEST_TIMEOUT_MS = 120000; // 120s timeout (generous buffer for complex AI processing)
const MAX_RETRIES = 2; // Maximum retry attempts for failed requests

export type ChatMessage = {
  role: 'assistant' | 'user';
  content: string;
  timestamp: number;
  isError?: boolean;
  chartSnapshot?: ChartSnapshot;
  action?: 'create' | 'modify' | 'update' | 'reset';
  changes?: string[];
  tokensUsed?: number | null;
  usage?: { sent?: number; received?: number; total?: number } | null;
  modelUsed?: string | null;
  searchQuery?: string | null;
  searchProvider?: string | null;
  searchSources?: Array<{ title: string; url: string; siteName?: string }> | null;
};

const isGreetingOrErrorMessage = (m: ChatMessage): boolean => {
  if (m.role !== 'assistant') return false;
  if (m.isError) return true;
  const c = m.content || '';
  return (
    c.includes('Hi! Describe the chart') ||
    c.includes('Please attach a template') ||
    c.includes('Select a template from the options') ||
    c.includes('Describe your chart content') ||
    c.includes('Please select a format') ||
    c.includes('Failed to fetch') ||
    c.includes("Sorry, I couldn't process that") ||
    c.includes('Request timed out') ||
    c.includes("Couldn't reach the AI server") ||
    c === 'Generation stopped.'
  );
};

export type ChartSnapshot = {
  id?: string;
  chartType: SupportedChartType;
  chartData: ExtendedChartData;
  template_structure?: any; // Optional: full template layout structure
  template_content?: any;   // Optional: text content for template areas
  is_template_mode?: boolean; // Optional: indicates if this is template mode
  chartConfig: ChartOptions;
};

export type ConversationContext = {
  currentChart: ChartSnapshot | null;
  conversationHistory: ChatMessage[];
  sessionId: string;
  topic: string;
};

// Removed UndoableOperation and UndoStack types since we use zundo

// Generate unique ID for conversations (UUID v4 format)
const generateId = () => {
  // Generate a proper UUID v4
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
    const r = Math.random() * 16 | 0;
    const v = c === 'x' ? r : (r & 0x3 | 0x8);
    return v.toString(16);
  });
};

// Global state for drag handling
const dragState = {
  isDragging: false,
  dragDatasetIndex: -1,
  dragPointIndex: -1,
  dragOffsetX: 0,
  dragOffsetY: 0,
}

// Debouncing mechanism for undo points
const undoDebounceState = {
  lastOperationTime: 0,
  lastOperationType: '',
  lastOperationSource: '',
  debounceWindow: 1000, // 1 second debounce window
}

// Helper function to check if we should debounce an undo operation
const shouldDebounceUndoOperation = (operationType: string, toolSource: string) => {
  const now = Date.now();
  const timeSinceLastOperation = now - undoDebounceState.lastOperationTime;

  // If it's the same operation type and source within the debounce window, debounce it
  if (timeSinceLastOperation < undoDebounceState.debounceWindow &&
    operationType === undoDebounceState.lastOperationType &&
    toolSource === undoDebounceState.lastOperationSource) {
    return true;
  }

  // Update the debounce state
  undoDebounceState.lastOperationTime = now;
  undoDebounceState.lastOperationType = operationType;
  undoDebounceState.lastOperationSource = toolSource;

  return false;
}

export interface ChatThreadSlice {
  messages: ChatMessage[];
  currentConversationId: string;
  currentChartState: ChartSnapshot | null;
  conversationContext: ConversationContext | null;
  historyConversationId: string | null;
  backendConversationId: string | null;
}

interface ChatStore {
  messages: ChatMessage[];
  currentConversationId: string;
  currentChartState: ChartSnapshot | null;
  conversationContext: ConversationContext | null;
  isProcessing: boolean;
  historyConversationId: string | null;
  backendConversationId: string | null; // Track if active workspace item is saved to backend

  // Isolated per-entity AI chat threads
  activeChatMode: 'chart' | 'template';
  activeThreadKey: string;
  threadMap: Record<string, ChatThreadSlice>;
  syncChatThread: (mode: 'chart' | 'template', entityId?: string | null) => void;
  syncChatThreadForMode: (mode: 'chart' | 'template') => void;
  rekeyActiveThread: (mode: 'chart' | 'template', entityId?: string | null) => void;
  loadConversationThread: (
    mode: 'chart' | 'template',
    entityId: string | null,
    payload: {
      messages: ChatMessage[];
      conversationId: string;
      backendConversationId: string | null;
      chartSnapshot: ChartSnapshot | null;
    }
  ) => void;
  deleteTemplateDraftThread: (draftId: string) => void;
  clearThreadsForMode: (mode: 'chart' | 'template') => void;
  reconcileAfterHydration: (mode: 'chart' | 'template', entityId?: string | null) => void;

  setBackendConversationId: (id: string | null) => void; // Setter for backend conversation ID
  selectedModel: 'deepseek' | 'deepseek-search' | 'deepseek-brave' | 'gemini-search' | 'perplexity';
  setSelectedModel: (model: 'deepseek' | 'deepseek-search' | 'deepseek-brave' | 'gemini-search' | 'perplexity') => void;
  includeImages: boolean;
  setIncludeImages: (include: boolean) => void;
  stopGeneration: () => void;
  addMessage: (msg: ChatMessage) => void;
  setMessages: (msgs: ChatMessage[]) => void;
  clearMessages: () => void;
  startNewConversation: (keepChartData?: boolean) => void;
  removeTrailingErrorMessages: () => void;
  continueConversation: (input: string) => Promise<void>;
  retryPrompt: (prompt: string) => Promise<void>;
  updateChartState: (snapshot: ChartSnapshot) => void;
}

// Default initial message (fallback)
const defaultInitialMessage: ChatMessage = {
  role: 'assistant',
  content: 'Hi! Describe the chart you want to create, or ask me to modify an existing chart.',
  timestamp: Date.now()
};

const createInitialThreadSlice = (mode: 'chart' | 'template' = 'chart'): ChatThreadSlice => ({
  messages: [getInitialMessage(mode)],
  currentConversationId: generateId(),
  currentChartState: null,
  conversationContext: null,
  historyConversationId: null,
  backendConversationId: null,
});

export const useChatStore = create<ChatStore>()(
  persist(
    (set, get) => ({
      messages: [getInitialMessage('chart')],
      currentConversationId: generateId(),
      currentChartState: null,
      conversationContext: null,
      isProcessing: false,
      historyConversationId: null,
      backendConversationId: null, // Track backend conversation ID for updates
      activeChatMode: 'chart',
      activeThreadKey: 'chart:__empty__',
      threadMap: {},
      selectedModel: 'deepseek',
      setSelectedModel: (model) => set({ selectedModel: model }),
      includeImages: false,
      setIncludeImages: (include) => set({ includeImages: include }),

      syncChatThread: (mode, entityId) => {
        if (isSyncingThread) return;
        isSyncingThread = true;
        try {
          const state = get();
          const resolvedDraftId =
            mode === 'template'
              ? (entityId !== undefined ? entityId : useTemplateWorkspaceStore.getState().activeDraftId)
              : null;
          const targetKey =
            mode === 'template'
              ? resolveTemplateThreadKey(resolvedDraftId)
              : (entityId || resolveChartEntityThreadKey());

          const liveSnap = buildLiveChartSnapshotForWorkspace(mode);
          const liveBackendId = resolveLiveBackendIdForWorkspace(mode);

          if (state.activeChatMode === mode && state.activeThreadKey === targetKey) {
            const patch: Partial<ChatStore> = {};
            if (state.backendConversationId !== liveBackendId) {
              patch.backendConversationId = liveBackendId;
            }
            if ((state.currentChartState === null) !== (liveSnap === null)) {
              patch.currentChartState = liveSnap;
            }
            if (Object.keys(patch).length > 0) {
              set(patch);
            }
            return;
          }

          const nextMap: Record<string, ChatThreadSlice> = { ...(state.threadMap || {}) };
          const outgoingKey = state.activeThreadKey || `${state.activeChatMode}:__empty__`;
          const isOutgoingEmptySlot = outgoingKey.endsWith(':__empty__');

          if (!isOutgoingEmptySlot || !isTrivialThread(state.messages)) {
            nextMap[outgoingKey] = {
              messages: state.messages,
              currentConversationId: state.currentConversationId,
              currentChartState: state.currentChartState,
              conversationContext: state.conversationContext,
              historyConversationId: state.historyConversationId,
              backendConversationId: state.backendConversationId,
            };
          } else {
            delete nextMap[outgoingKey];
          }

          const incoming = nextMap[targetKey]
            ? { ...nextMap[targetKey] }
            : createInitialThreadSlice(mode);
          delete nextMap[targetKey];

          incoming.currentChartState = liveSnap;
          incoming.backendConversationId = liveBackendId;

          set({
            activeChatMode: mode,
            activeThreadKey: targetKey,
            threadMap: nextMap,
            ...incoming,
          });
        } finally {
          isSyncingThread = false;
        }
      },

      syncChatThreadForMode: (mode) => {
        get().syncChatThread(mode);
      },

      rekeyActiveThread: (mode, entityId) => {
        const state = get();
        const newKey =
          mode === 'template'
            ? resolveTemplateThreadKey(entityId)
            : (entityId || resolveChartEntityThreadKey());
        const nextMap: Record<string, ChatThreadSlice> = { ...(state.threadMap || {}) };
        delete nextMap[newKey];
        if (state.activeThreadKey && state.activeThreadKey !== newKey) {
          delete nextMap[state.activeThreadKey];
        }
        set({
          activeChatMode: mode,
          activeThreadKey: newKey,
          threadMap: nextMap,
        });
      },

      loadConversationThread: (mode, entityId, payload) => {
        if (isSyncingThread) return;
        isSyncingThread = true;
        try {
          if (currentRequestController) {
            try { currentRequestController.abort(); } catch {}
            currentRequestController = null;
          }
          const state = get();
          const targetKey =
            mode === 'template'
              ? resolveTemplateThreadKey(entityId)
              : (entityId || resolveChartEntityThreadKey());

          const nextMap: Record<string, ChatThreadSlice> = { ...(state.threadMap || {}) };
          const outgoingKey = state.activeThreadKey || `${state.activeChatMode}:__empty__`;
          if (outgoingKey !== targetKey) {
            const isOutgoingEmptySlot = outgoingKey.endsWith(':__empty__');
            if (!isOutgoingEmptySlot || !isTrivialThread(state.messages)) {
              nextMap[outgoingKey] = {
                messages: state.messages,
                currentConversationId: state.currentConversationId,
                currentChartState: state.currentChartState,
                conversationContext: state.conversationContext,
                historyConversationId: state.historyConversationId,
                backendConversationId: state.backendConversationId,
              };
            } else {
              delete nextMap[outgoingKey];
            }
          }
          delete nextMap[targetKey];

          set({
            activeChatMode: mode,
            activeThreadKey: targetKey,
            threadMap: nextMap,
            messages: payload.messages && payload.messages.length > 0 ? payload.messages : [getInitialMessage(mode)],
            currentConversationId: payload.conversationId,
            backendConversationId: payload.backendConversationId,
            historyConversationId: payload.conversationId,
            currentChartState: payload.chartSnapshot,
            conversationContext: null,
            isProcessing: false,
          });
        } finally {
          isSyncingThread = false;
        }
      },

      deleteTemplateDraftThread: (draftId) => {
        if (!draftId) return;
        const targetKey = resolveTemplateThreadKey(draftId);
        const state = get();
        const nextMap: Record<string, ChatThreadSlice> = { ...(state.threadMap || {}) };
        delete nextMap[targetKey];

        if (state.activeThreadKey === targetKey) {
          if (currentRequestController) {
            try { currentRequestController.abort(); } catch {}
            currentRequestController = null;
          }
          set({
            threadMap: nextMap,
            activeChatMode: 'template',
            activeThreadKey: 'template:__empty__',
            ...createInitialThreadSlice('template'),
            isProcessing: false,
          });
        } else {
          set({ threadMap: nextMap });
        }
      },

      clearThreadsForMode: (mode) => {
        const state = get();
        const prefix = `${mode}:`;
        const nextMap: Record<string, ChatThreadSlice> = {};
        for (const [key, slice] of Object.entries(state.threadMap || {})) {
          if (!key.startsWith(prefix)) {
            nextMap[key] = slice;
          }
        }

        if (state.activeChatMode === mode) {
          if (currentRequestController) {
            try { currentRequestController.abort(); } catch {}
            currentRequestController = null;
          }
          set({
            threadMap: nextMap,
            activeChatMode: mode,
            activeThreadKey: `${mode}:__empty__`,
            ...createInitialThreadSlice(mode),
            isProcessing: false,
          });
        } else {
          set({ threadMap: nextMap });
        }
      },

      reconcileAfterHydration: (mode, entityId) => {
        const resolvedDraftId =
          mode === 'template'
            ? (entityId !== undefined ? entityId : useTemplateWorkspaceStore.getState().activeDraftId)
            : null;
        const targetKey =
          mode === 'template'
            ? resolveTemplateThreadKey(resolvedDraftId)
            : (entityId || resolveChartEntityThreadKey());
        const liveSnap = buildLiveChartSnapshotForWorkspace(mode);
        const liveBackendId = resolveLiveBackendIdForWorkspace(mode);

        const state = get();
        if (state.activeChatMode !== mode || state.activeThreadKey !== targetKey) {
          get().syncChatThread(mode, mode === 'template' ? resolvedDraftId : targetKey);
        }
        set({
          currentChartState: liveSnap,
          backendConversationId: liveBackendId,
          isProcessing: false,
        });
      },

      stopGeneration: () => {
        if (currentRequestController) {
          try {
            currentRequestController.abort();
          } catch { }
          currentRequestController = null;
        }
        set({ isProcessing: false });
      },

      addMessage: (msg: ChatMessage) => set({ messages: [...get().messages, msg] }),

      setMessages: (msgs: ChatMessage[]) => set({ messages: msgs }),

      clearMessages: () => {
        if (currentRequestController) {
          try {
            currentRequestController.abort();
          } catch { }
          currentRequestController = null;
        }
        const mode = get().activeChatMode;
        set({ messages: [getInitialMessage(mode)], isProcessing: false });
      },

      startNewConversation: (keepChartData?: boolean) => {
        if (currentRequestController) {
          try {
            currentRequestController.abort();
          } catch { }
          currentRequestController = null;
        }

        const currentMode: 'chart' | 'template' =
          useTemplateStore.getState().editorMode === 'template' ? 'template' : 'chart';

        set({
          activeChatMode: currentMode,
          activeThreadKey: `${currentMode}:__empty__`,
          messages: [getInitialMessage(currentMode)],
          currentConversationId: generateId(),
          currentChartState: null,
          conversationContext: null,
          historyConversationId: null,
          backendConversationId: null,
          isProcessing: false
        });

        // Close any open galleries so new conversation starts on a clean canvas
        try {
          useChartStyleStore.getState().closeGallery();
        } catch (e) {
          console.warn('Could not close chart style gallery:', e);
        }
        try {
          useFormatGalleryStore.getState().closeGallery();
        } catch (e) {
          console.warn('Could not close format gallery:', e);
        }

        // Only reset active workspace if not explicitly told to keep data
        if (!keepChartData) {
          if (currentMode === 'template') {
            useTemplateWorkspaceStore.getState().clearActiveDraft();
            try {
              useFormatGalleryStore.getState().clearSelection();
            } catch {}
            useTemplateStore.getState().clearAllTemplateState({ switchToChartMode: false });
            useChartStore.getState().setCurrentSnapshotId(null);
          } else {
            useChartStore.getState().resetStandaloneWorkspace();
          }
        }

        // Only hide JSON when the active workspace is actually empty
        const liveChart = useChartStore.getState();
        const activeWorkspaceIsEmpty =
          currentMode === 'template'
            ? !useTemplateWorkspaceStore.getState().activeDraftId
            : !(liveChart.chartData?.datasets?.length > 0 && liveChart.hasJSON);
        if (activeWorkspaceIsEmpty) {
          useChartStore.getState().setHasJSON(false);
        }

        // Clear undo history for fresh start
        try {
          useChartStore.temporal.getState().clear();
        } catch (e) {
          console.warn('Could not clear temporal history:', e);
        }
      },

      setBackendConversationId: (id) => set({ backendConversationId: id }),

      removeTrailingErrorMessages: () => {
        const msgs = [...get().messages];
        while (msgs.length > 0 && msgs[msgs.length - 1].role === 'assistant' && isGreetingOrErrorMessage(msgs[msgs.length - 1])) {
          if (msgs[msgs.length - 1].content.includes('Hi! Describe the chart')) break;
          msgs.pop();
        }
        set({ messages: msgs });
      },

      retryPrompt: async (prompt: string) => {
        const trimmed = prompt.trim();
        if (!trimmed || get().isProcessing) return;
        const msgs = [...get().messages];
        // Pop trailing error assistant bubble(s)
        while (msgs.length > 0 && msgs[msgs.length - 1].role === 'assistant' && (msgs[msgs.length - 1].isError || isGreetingOrErrorMessage(msgs[msgs.length - 1]))) {
          if (msgs[msgs.length - 1].content.includes('Hi! Describe the chart')) break;
          msgs.pop();
        }
        // If the preceding user message is identical to the retried prompt, pop it so continueConversation doesn't duplicate it
        if (msgs.length > 0 && msgs[msgs.length - 1].role === 'user' && msgs[msgs.length - 1].content.trim() === trimmed) {
          msgs.pop();
        }
        set({ messages: msgs });
        await get().continueConversation(trimmed);
      },

      continueConversation: async (input: string) => {
        // Strict mode isolation: align active thread with editorMode BEFORE reading or appending messages
        const targetMode: 'chart' | 'template' =
          useTemplateStore.getState().editorMode === 'template' ? 'template' : 'chart';
        get().syncChatThread(targetMode);

        const { currentConversationId, messages, selectedModel } = get();

        const userMsg: ChatMessage = {
          role: 'user',
          content: input,
          timestamp: Date.now()
        };
        const messagesWithUser = [...messages, userMsg];
        set({ messages: messagesWithUser, isProcessing: true });

        // Build compact history (last 5, no snapshots, truncate long messages)
        const compactHistory = messages
          .filter(m => !isGreetingOrErrorMessage(m))
          .slice(-5)
          .map(({ role, content, timestamp }) => ({
            role,
            content: content.length > 300 ? content.substring(0, 300) + '...' : content,
            timestamp
          }));

        // Abort any in-flight request
        if (currentRequestController) {
          try { currentRequestController.abort(); } catch { }
        }
        const controller = new AbortController();
        currentRequestController = controller;
        let timedOut = false;
        const timeoutId = setTimeout(() => {
          timedOut = true;
          try { controller.abort(); } catch { }
        }, REQUEST_TIMEOUT_MS);

        // Build final input string — only inject format structure when actively in Template Mode
        let finalInput = input;
        let formatStructureData: any = null;
        const templateStore = useTemplateStore.getState();
        const galleryStore = useFormatGalleryStore.getState();

        if (targetMode === 'template') {
          try {
            if (galleryStore.selectedFormatId) {
              const format = galleryStore.selectedFormatSnapshot ||
                             galleryStore.formats.find((f: any) => f.id === galleryStore.selectedFormatId) ||
                             galleryStore.userFormats.find((f: any) => f.id === galleryStore.selectedFormatId);
              if (format) {
                const zoneNotes = galleryStore.formatZoneNotes[format.id] || {};
                const formatStructure = extractFormatStructure(format, zoneNotes);
                formatStructureData = formatStructure;
                finalInput += `\n[Format Context: "${formatStructure.formatName}" (${formatStructure.dimensions.aspect}, theme: ${formatStructure.theme.mood})]`;
              }
            } else {
              formatStructureData = { isGenericFormat: true };
            }
          } catch (e) {
            console.warn('Could not inject format structure:', e);
          }
        }

        // Build liveChartState strictly from the ACTIVE workspace (never from stale cross-mode state)
        const liveChartState = buildLiveChartSnapshotForWorkspace(targetMode);
        const mode = targetMode;

        const requestBody: any = {
          input: finalInput,
          mode,
          conversationId: currentConversationId,
          messageHistory: compactHistory,
          service: selectedModel === 'gemini-search' ? 'gemini' : (selectedModel === 'perplexity' ? 'perplexity' : 'deepseek'),
          model: selectedModel === 'gemini-search' ? 'gemini-3.5-flash-lite' : (selectedModel === 'perplexity' ? 'sonar-pro' : 'deepseek-chat'),
          webSearch: selectedModel === 'gemini-search' || selectedModel === 'deepseek-search' || selectedModel === 'deepseek-brave' || selectedModel === 'perplexity' || selectedModel === 'deepseek',
          ...(selectedModel === 'deepseek-brave' && { searchProvider: 'brave' }),
          ...(selectedModel === 'deepseek' && { searchProvider: 'deepseek' }),
          includeImages: get().includeImages
        };
        if (liveChartState) {
          requestBody.currentChartState = liveChartState;
        }

        // Include format structure if in format mode (structured data for AI)
        if (formatStructureData) {
          requestBody.formatStructure = formatStructureData;
        }

        try {
          const response = await fetch(globalServerAPILink, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(requestBody),
            signal: controller.signal,
            credentials: 'include'
          });

          if (!response.ok) {
            // Get detailed error information from backend
            let errorMessage = "Failed to process request";
            let errorCode: string | undefined = undefined;
            try {
              const errorData = await response.json();
              errorMessage = errorData.details || errorData.error || errorMessage;
              errorCode = errorData.code;
            } catch {
              // If can't parse error response, use status text
              errorMessage = `Request failed: ${response.status} ${response.statusText}`;
            }
            const err: any = new Error(errorMessage);
            err.code = errorCode;
            err.status = response.status;
            throw err;
          }

          const result = await response.json();
          if (result.subscription && typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('auth:refresh'));
          }

          // Discard obsolete response if user navigated, switched chats, or started a new conversation
          if (get().currentConversationId !== currentConversationId) {
            console.log('[chat-store] Conversation changed during API request; discarding obsolete response.');
            set({ isProcessing: false });
            return;
          }
          console.log('Frontend - Received result:', {
            hasChartType: !!result.chartType,
            hasChartData: !!result.chartData,
            hasChartConfig: !!result.chartConfig,
            action: result.action,
            service: result.service,
            keys: Object.keys(result)
          });

          // Handle clarification / no-change responses — do NOT update the chart
          // Detection: AI returned no valid chartData, OR a modify returned empty changes against an existing live chart.
          // Never drop valid chart data when the canvas is currently empty!
          const hasNoChanges = !result.changes || result.changes.length === 0;
          const hasValidChartData = Boolean(
            result.chartType &&
            Array.isArray(result.chartData?.datasets) &&
            result.chartData.datasets.length > 0
          );
          const liveChartSnap = useChartStore.getState();
          const hasLiveCanvasChart = Boolean(
            liveChartSnap.hasJSON &&
            (liveChartSnap.chartData?.datasets?.length ?? 0) > 0
          );

          if (!hasValidChartData || (hasNoChanges && result.action === 'modify' && hasLiveCanvasChart && !result.chartConfig)) {
            const clarificationMsg: ChatMessage = {
              role: 'assistant',
              content: result.user_message || 'Could you provide more details?',
              timestamp: Date.now(),
              action: 'modify',
              changes: [],
              tokensUsed: result._metadata?.tokens_used || result._metadata?.usage?.total || null,
              usage: result._metadata?.usage || null,
              modelUsed: result._metadata?.model || result.service || null,
              searchQuery: result._metadata?.searchQuery || null,
              searchProvider: result._metadata?.searchProvider || null,
              searchSources: result._metadata?.searchSources || null
            };
            const liveMsgs = get().messages;
            const updatedMsgs = liveMsgs.includes(userMsg)
              ? [...liveMsgs, clarificationMsg]
              : [...liveMsgs, userMsg, clarificationMsg];
            set({
              messages: updatedMsgs,
              isProcessing: false
            });
            return;
          }

          // Build chartConfig: for creation, frontend builds from defaults + AI metadata
          // For modification, deep-merge AI's changes into current config to preserve preset styling
          let finalChartConfig: ExtendedChartOptions;
          if (result.chartConfig) {
            // Modification flow: deep-merge AI's config INTO current config
            // This preserves preset styling (background, dimensions, fonts, visual settings, etc.)
            // while applying AI's specific changes (title text, legend position, scale tweaks, etc.)
            const currentConfig = useChartStore.getState().chartConfig;
            finalChartConfig = deepMergeChartConfig(
              JSON.parse(JSON.stringify(currentConfig)),
              result.chartConfig
            ) as ExtendedChartOptions;

            // Sync visualSettings with AI-driven plugin modifications
            if (result.chartConfig.plugins) {
              if (result.chartConfig.plugins.datalabels !== undefined) {
                if (!finalChartConfig.visualSettings) (finalChartConfig as any).visualSettings = {};
                (finalChartConfig.visualSettings as any).showLabels = result.chartConfig.plugins.datalabels.display !== false;
                
                // Sync customLabelsConfig to match datalabels
                if (!finalChartConfig.plugins) (finalChartConfig as any).plugins = {};
                if (!finalChartConfig.plugins?.customLabelsConfig) (finalChartConfig.plugins as any).customLabelsConfig = {};
                (finalChartConfig.plugins as any).customLabelsConfig.display = result.chartConfig.plugins.datalabels.display;
              }
              if (result.chartConfig.plugins.legend !== undefined) {
                if (!finalChartConfig.visualSettings) (finalChartConfig as any).visualSettings = {};
                (finalChartConfig.visualSettings as any).showLegend = result.chartConfig.plugins.legend.display !== false;
              }
            }
          } else {
            // Creation flow: build config from frontend defaults
            finalChartConfig = JSON.parse(JSON.stringify(getDefaultConfigForType(result.chartType)));

            // Preserve the user's selected dimension/aspect ratio settings from the store
            const currentStoreConfig = useChartStore.getState().chartConfig as Record<string, any> | undefined;
            if (currentStoreConfig) {
              const keysToPreserve = ['manualDimensions', 'dynamicDimension', 'templateDimensions', 'originalDimensions', 'responsive', 'width', 'height'];
              keysToPreserve.forEach(key => {
                if (currentStoreConfig[key] !== undefined) {
                  (finalChartConfig as Record<string, any>)[key] = currentStoreConfig[key];
                }
              });
            }

            // Populate with AI-provided text metadata
            if (result.title && finalChartConfig.plugins?.title) {
              (finalChartConfig.plugins.title as any).text = result.title;
              (finalChartConfig.plugins.title as any).display = true;
            }
            if (result.subtitle && finalChartConfig.plugins?.subtitle) {
              (finalChartConfig.plugins.subtitle as any).text = result.subtitle;
              (finalChartConfig.plugins.subtitle as any).display = true;
            }
            // Set axis titles for chart types that have scales
            if (finalChartConfig.scales) {
              if (result.xAxisTitle && (finalChartConfig.scales as any).x?.title) {
                (finalChartConfig.scales as any).x.title.text = result.xAxisTitle;
                (finalChartConfig.scales as any).x.title.display = true;
              }
              if (result.yAxisTitle && (finalChartConfig.scales as any).y?.title) {
                (finalChartConfig.scales as any).y.title.text = result.yAxisTitle;
                (finalChartConfig.scales as any).y.title.display = true;
              }
            }
          }

          // Ensure user_message exists with fallback
          const userMessage = result.user_message ||
            `Chart ${result.action === 'modify' ? 'modified' : 'created'} successfully`;

          // Safety net: for modifications, preserve the current chart type from the live store.
          // The user may have manually switched chart types (e.g., bar→line) via the editor.
          // The AI might return the old type from conversation history — override it.
          // Exception: If the user explicitly requested a chart type change in their query, trust the AI's selection.
          let finalChartType = result.chartType;
          if (result.action === 'modify') {
            const liveType = useChartStore.getState().chartType;
            if (liveType && liveType !== result.chartType) {
              const inputLower = (input || '').toLowerCase();
              const hasNegativeConstraint = /\b(don't|do not|keep|stay|maintain|preserve)\b/i.test(inputLower);
              const isExplicitTypeRequest = /\b(change to|switch to|convert to|make it a|turn into|as a)\s+(pie|bar|line|doughnut|scatter|bubble|radar|polar|area)/i.test(inputLower) ||
                /\b(pie|bar|line|doughnut|scatter|bubble|radar|polar|area)\s+chart\b/i.test(inputLower);

              if (hasNegativeConstraint || !isExplicitTypeRequest) {
                console.log(`Frontend - Chart type preserved: AI returned "${result.chartType}", keeping live store "${liveType}"`);
                finalChartType = liveType;
              } else {
                console.log(`Frontend - Chart type change accepted: User requested type change to "${result.chartType}"`);
              }
            }
          }

          let displayContent = userMessage;
          if (result.searchWarning) {
            displayContent += `\n\n⚠️ *${result.searchWarning}*`;
          }

          const assistantMsg: ChatMessage = {
            role: 'assistant',
            content: displayContent,
            timestamp: Date.now(),
            chartSnapshot: {
              chartType: finalChartType,
              chartData: result.chartData,
              chartConfig: finalChartConfig
            },
            action: result.action || 'create',
            changes: result.changes || [],
            tokensUsed: result._metadata?.tokens_used || result._metadata?.usage?.total || null,
            usage: result._metadata?.usage || null,
            modelUsed: result._metadata?.model || result.service || null,
            searchQuery: result._metadata?.searchQuery || null,
            searchProvider: result._metadata?.searchProvider || null,
            searchSources: result._metadata?.searchSources || null
          };

          // Target workspace is strictly locked to the mode the prompt was sent in
          const isTemplateResponse = targetMode === 'template';
          const liveMsgsBeforeCommit = get().messages;
          const updatedMessages = liveMsgsBeforeCommit.includes(userMsg)
            ? [...liveMsgsBeforeCommit, assistantMsg]
            : [...liveMsgsBeforeCommit, userMsg, assistantMsg];

          // Commit chart/draft and chat thread atomically under re-entrancy guard
          isCommittingAiResponse = true;
          try {
          if (assistantMsg.chartSnapshot) {
            // Ensure active workspace matches targetMode (never write Template data into Chart Mode or vice versa)
            const preCommitChart = useChartStore.getState();
            if (isTemplateResponse && preCommitChart.activeWorkspace !== 'template') {
              preCommitChart.enterTemplateWorkspace(null, null, null, null);
            } else if (!isTemplateResponse && preCommitChart.activeWorkspace !== 'chart') {
              preCommitChart.exitTemplateWorkspace();
            }

            const chartStore = useChartStore.getState();
            const currentConfig = chartStore.chartConfig;

            // Preserve manual dimensions if set in the previous state config (e.g. 1:1, 16:9 selected initially)
            if (!isTemplateResponse && currentConfig && (currentConfig.manualDimensions || !currentConfig.responsive)) {
              if (currentConfig.width && currentConfig.height) {
                assistantMsg.chartSnapshot.chartConfig = {
                  ...(assistantMsg.chartSnapshot.chartConfig || {}),
                  responsive: currentConfig.responsive,
                  manualDimensions: currentConfig.manualDimensions,
                  dynamicDimension: currentConfig.dynamicDimension,
                  templateDimensions: currentConfig.templateDimensions,
                  originalDimensions: currentConfig.originalDimensions,
                  width: currentConfig.width,
                  height: currentConfig.height,
                } as any;
              }
            }

            // Preserve existing cloud identity & title on AI modify; use fresh title (no stale cloud ID) on AI create
            const isModifyAction = result.action === 'modify';
            let modifyCloudId: string | undefined;
            let modifySnapshotId: string | undefined;
            let modifyName: string | undefined;

            if (isModifyAction) {
              if (chartStore.chartMode === 'single') {
                const activeDs = chartStore.chartData.datasets[chartStore.activeDatasetIndex];
                modifyCloudId = activeDs?.sourceId || get().backendConversationId || undefined;
                modifySnapshotId = activeDs?.sourceSnapshotId || chartStore.currentSnapshotId || undefined;
                modifyName = activeDs?.sourceTitle || chartStore.chartTitle || undefined;
              } else {
                const activeGroup = chartStore.groups.find(g => g.id === chartStore.activeGroupId);
                modifyCloudId = activeGroup?.sourceId || get().backendConversationId || undefined;
                modifySnapshotId = activeGroup?.sourceSnapshotId || chartStore.currentSnapshotId || undefined;
                modifyName = activeGroup?.name || activeGroup?.sourceTitle || chartStore.chartTitle || undefined;
              }
            }

            const aiTitle = isModifyAction
              ? modifyName
              : (typeof result.title === 'string' && result.title.trim() ? result.title.trim() : 'Untitled Chart');

            // Attach grounding metadata onto chartData (and preserve prior grounding on modify if omitted)
            let reconciledChartData: any = assistantMsg.chartSnapshot.chartData;
            if (reconciledChartData && typeof reconciledChartData === 'object') {
              const incomingGrounding = reconciledChartData.grounding || result.grounding;
              const fallbackGrounding = isModifyAction ? chartStore.chartData?.grounding : undefined;
              const resolvedGrounding = incomingGrounding || fallbackGrounding;

              let nextDatasets = reconciledChartData.datasets;
              if (!isModifyAction && Array.isArray(nextDatasets) && nextDatasets.length > 0) {
                const defaultImgCfg = getDefaultImageConfig(finalChartType);
                const newLocalThreadId = !isTemplateResponse ? `lt-${generateId()}` : undefined;
                nextDatasets = nextDatasets.map((ds: any) => {
                  if (!ds || typeof ds !== 'object') return ds;
                  const dataLen = Array.isArray(ds.data) ? ds.data.length : 0;
                  if (dataLen === 0) return newLocalThreadId ? { ...ds, localThreadId: newLocalThreadId } : ds;
                  const existing = Array.isArray(ds.pointImageConfig) ? ds.pointImageConfig : [];
                  const normalizedCfg = Array.from({ length: dataLen }, (_, i) => {
                    const entry = existing[i];
                    if (!entry || typeof entry !== 'object') {
                      return { ...defaultImgCfg };
                    }
                    const isCallout = entry.position === 'callout';
                    return {
                      ...defaultImgCfg,
                      ...entry,
                      fillBar: entry.fillBar !== undefined ? entry.fillBar : !isCallout,
                      fillSlice: entry.fillSlice !== undefined ? entry.fillSlice : !isCallout,
                      imageFit: entry.imageFit || defaultImgCfg.imageFit,
                    };
                  });
                  return {
                    ...ds,
                    pointImageConfig: normalizedCfg,
                    ...(newLocalThreadId ? { localThreadId: newLocalThreadId } : {}),
                  };
                });
              } else if (isModifyAction && Array.isArray(nextDatasets) && nextDatasets.length > 0) {
                const outgoingDatasets =
                  chartStore.chartMode === 'single'
                    ? [chartStore.chartData.datasets[chartStore.activeDatasetIndex]].filter(Boolean)
                    : chartStore.chartData.datasets.filter(
                        (d: any) => d.groupId === chartStore.activeGroupId || (!d.groupId && chartStore.activeGroupId === 'default')
                      );
                const outgoingTopLabels = (chartStore.chartData.labels || []).map((l: any) => String(l ?? ''));
                const incomingTopLabels = (reconciledChartData.labels || []).map((l: any) => String(l ?? ''));

                nextDatasets = nextDatasets.map((inDs: any, idx: number) => {
                  const prevDs =
                    outgoingDatasets.find(
                      (d: any) =>
                        d?.label && inDs?.label &&
                        String(d.label).trim().toLowerCase() === String(inDs.label).trim().toLowerCase()
                    ) || outgoingDatasets[idx] || outgoingDatasets[0];

                  if (!prevDs) return inDs;

                  const prevLabels =
                    Array.isArray(prevDs.sliceLabels) && prevDs.sliceLabels.length > 0
                      ? prevDs.sliceLabels.map((l: any) => String(l ?? ''))
                      : outgoingTopLabels;
                  const nextLabels =
                    Array.isArray(inDs.sliceLabels) && inDs.sliceLabels.length > 0
                      ? inDs.sliceLabels.map((l: any) => String(l ?? ''))
                      : incomingTopLabels.length > 0
                        ? incomingTopLabels
                        : (inDs.data || []).map((_: any, i: number) => `Item ${i + 1}`);

                  const reconciled = reconcilePointIdentity({
                    previousLabels: prevLabels,
                    previousPointIds: prevDs.pointIds,
                    nextLabels,
                    datasetKey: modifyCloudId || prevDs.sourceId || `ds_${idx}`,
                  });

                  return {
                    ...inDs,
                    pointIds: reconciled.pointIds,
                    ...(prevDs.localThreadId ? { localThreadId: prevDs.localThreadId } : {}),
                  };
                });
              }

              reconciledChartData = {
                ...reconciledChartData,
                datasets: nextDatasets,
                ...(resolvedGrounding ? { grounding: resolvedGrounding } : {}),
              };
              assistantMsg.chartSnapshot.chartData = reconciledChartData;
            }

            // Route AI response strictly into the target workspace
            if (isTemplateResponse) {
              try {
                const formatStore = useFormatGalleryStore.getState();

                let contentPackage: any = null;
                if (result.formatContent && result.chartData) {
                  const prevCustomZones = result.action === 'modify' ? formatStore.contentPackage?.customZones : undefined;
                  const mergedCustomZones = {
                    ...(prevCustomZones || {}),
                    ...(result.formatContent.customZones || {}),
                  };
                  contentPackage = {
                    ...result.formatContent,
                    title: result.formatContent.titles?.standard || result.formatContent.title || result.title,
                    subtitle: result.formatContent.subtitles?.short || result.formatContent.subtitle || result.subtitle,
                    body: result.formatContent.narratives?.editorial || result.formatContent.narratives?.summary || result.formatContent.body,
                    chartData: { labels: result.chartData.labels, datasets: result.chartData.datasets },
                    chartConfig: result.chartConfig || {},
                    suggestedChartTypes: suggestChartTypes?.(result.chartType) || [result.chartType],
                    contentBank: result.contentBank || result.formatContent.contentBank,
                    ...(Object.keys(mergedCustomZones).length > 0 ? { customZones: mergedCustomZones } : {}),
                  };
                } else if (result.chartData) {
                  contentPackage = extractContentFromChartData(result.chartType, result.chartData, result.chartConfig);
                  if (result.contentBank) {
                    contentPackage.contentBank = result.contentBank;
                  }
                }

                const tplWorkspace = useTemplateWorkspaceStore.getState();
                const resolvedKind: 'single' | 'grouped' =
                  (reconciledChartData?.datasets?.length || 0) > 1 ? 'grouped' : 'single';
                const activeDraft = tplWorkspace.getActiveDraft();
                const fallbackFormatId =
                  formatStore.selectedFormatId ||
                  activeDraft?.template.formatId ||
                  formatStore.formats[0]?.id ||
                  defaultFormats[0]?.id ||
                  '';

                const isDesktopOrTabletView = typeof window !== 'undefined' ? window.innerWidth >= 768 : true;

                if (result.action === 'modify' && activeDraft) {
                  chartStore.setFullChart({
                    ...assistantMsg.chartSnapshot,
                    replaceMode: true,
                    name: aiTitle,
                    ...(modifyCloudId ? { conversationId: modifyCloudId } : {}),
                    ...(modifySnapshotId ? { id: modifySnapshotId } : {}),
                  });
                  chartStore.setHasJSON(true);
                  if (contentPackage) {
                    formatStore.setContentPackage(contentPackage);
                  }
                  tplWorkspace.flushLiveCanvasToActiveDraft();
                  set({
                    messages: updatedMessages,
                    currentChartState: assistantMsg.chartSnapshot,
                    isProcessing: false,
                  });
                } else {
                  let draftCreatedOk = false;
                  let createdDraftId: string | null = null;

                  if (fallbackFormatId) {
                    const created = tplWorkspace.createDraft({
                      title: aiTitle || 'AI Template',
                      kind: resolvedKind,
                      chartType: finalChartType,
                      chartData: reconciledChartData,
                      chartConfig: assistantMsg.chartSnapshot.chartConfig as any,
                      formatId: fallbackFormatId,
                      contentPackage,
                      replaceDraftId: tplWorkspace.drafts.length >= 8 ? tplWorkspace.drafts[tplWorkspace.drafts.length - 1]?.id : null,
                      bindActiveChatThread: true,
                    });
                    draftCreatedOk = created.ok;
                    if (created.ok) {
                      createdDraftId = created.draft.id;
                      if (formatStore.selectedFormatId) {
                        formatStore.closeGallery();
                      } else if (isDesktopOrTabletView) {
                        formatStore.openGallery();
                      }
                    }
                  }

                  if (!draftCreatedOk) {
                    if (useChartStore.getState().activeWorkspace !== 'template') {
                      useChartStore.getState().enterTemplateWorkspace(null, null, null, null);
                    }
                    if (contentPackage) {
                      formatStore.setContentPackage(contentPackage);
                    }
                    useChartStore.getState().setFullChart({
                      ...assistantMsg.chartSnapshot,
                      replaceMode: true,
                      name: aiTitle,
                    });
                    useChartStore.getState().setHasJSON(true);
                  }

                  set({
                    messages: updatedMessages,
                    currentChartState: assistantMsg.chartSnapshot,
                    backendConversationId: null,
                    historyConversationId: null,
                    isProcessing: false,
                  });
                  if (createdDraftId) {
                    get().rekeyActiveThread('template', createdDraftId);
                  }
                }
              } catch (e) {
                console.warn('Could not update template workspace from AI:', e);
                if (useChartStore.getState().activeWorkspace !== 'template') {
                  useChartStore.getState().enterTemplateWorkspace(null, null, null, null);
                }
                useChartStore.getState().setFullChart({
                  ...assistantMsg.chartSnapshot,
                  replaceMode: true,
                  name: aiTitle,
                });
                useChartStore.getState().setHasJSON(true);
                set({
                  messages: updatedMessages,
                  currentChartState: assistantMsg.chartSnapshot,
                  isProcessing: false,
                });
              }
            } else {
              // Chart Mode AI response
              if (useChartStore.getState().activeWorkspace !== 'chart') {
                useChartStore.getState().exitTemplateWorkspace();
              }

              const liveChartStore = useChartStore.getState();
              liveChartStore.setFullChart({
                ...assistantMsg.chartSnapshot,
                replaceMode: true,
                name: aiTitle,
                ...(isModifyAction ? { conversationId: modifyCloudId, id: modifySnapshotId } : {}),
              });
              liveChartStore.setHasJSON(true);

              if (
                (useChartStore.getState().chartData?.datasets?.length ?? 0) === 0 &&
                (assistantMsg.chartSnapshot.chartData?.datasets?.length ?? 0) > 0
              ) {
                useChartStore.setState({
                  chartType: finalChartType,
                  chartData: assistantMsg.chartSnapshot.chartData,
                  singleModeData: assistantMsg.chartSnapshot.chartData,
                  chartConfig: assistantMsg.chartSnapshot.chartConfig as any,
                  chartMode: 'single',
                  activeDatasetIndex: 0,
                  chartTitle: aiTitle || 'Untitled Chart',
                  hasJSON: true,
                  activeWorkspace: 'chart',
                  parkedStandaloneWorkspace: null,
                  legendFilter: { datasets: {}, slices: {} },
                });
              }

              try {
                const { useSnapStateStore } = require('@/lib/stores/snap-state-store');
                useSnapStateStore.getState().captureFromSnapshot(assistantMsg.chartSnapshot, 'new', assistantMsg.chartSnapshot?.id, {
                  title: aiTitle || (assistantMsg.chartSnapshot as any)?.chartTitle || 'Generated Chart',
                });
              } catch (e) {}

              if (result.action === 'create') {
                useChartStore.getState().setCurrentSnapshotId(null);
              }

              set({
                messages: updatedMessages,
                currentChartState: assistantMsg.chartSnapshot,
                ...(result.action === 'create'
                  ? { backendConversationId: null, historyConversationId: null }
                  : {}),
                isProcessing: false,
              });
              get().rekeyActiveThread('chart', resolveChartEntityThreadKey());

              const isDesktopOrTablet = typeof window !== 'undefined' ? window.innerWidth >= 768 : true;
              if (isDesktopOrTablet && result.action === 'create') {
                try {
                  const styleStore = useChartStyleStore.getState();
                  const userPrompt = (input || "").toLowerCase();
                  const chartKeywords = ['bar', 'line', 'pie', 'doughnut', 'radar', 'polar', 'scatter', 'bubble', 'funnel', 'gauge', 'waterfall', 'area', '3d'];
                  const requestedSpecificChart = chartKeywords.some(keyword => userPrompt.includes(keyword));
                  if (requestedSpecificChart) {
                    styleStore.openGallery(result.chartType);
                  } else {
                    styleStore.openGallery('all');
                  }
                } catch (e) {
                  console.warn('Could not auto-open style gallery:', e);
                }
              }
            }

            if (result.action === 'create') {
              try {
                useChartStore.temporal.getState().clear();
              } catch (e) {
                console.warn('Could not clear temporal history:', e);
              }
            }
          } else {
            set({
              messages: updatedMessages,
              isProcessing: false,
            });
          }
          } finally {
            isCommittingAiResponse = false;
          }

          // DO NOT save to localStorage history automatically
          // History entries should ONLY be created when user explicitly clicks Save button
          // This prevents duplicate history entries during chart editing/modification

          // Note: historyConversationId tracking removed to prevent confusion
          // Charts are kept in memory until user clicks Save
          console.log('Chart created/modified in memory. Click Save button to persist to backend.');

          // Note: Backend sync is now handled manually via Save button
          // Charts are only saved to localStorage until user clicks Save

        } catch (error: any) {
          if (error?.name === 'AbortError' && !timedOut) {
            if (get().currentConversationId === currentConversationId) {
              const liveMsgs = get().messages;
              const stoppedMsg: ChatMessage = {
                role: 'assistant',
                content: 'Generation stopped.',
                timestamp: Date.now(),
                isError: true,
              };
              set({
                messages: liveMsgs.includes(userMsg)
                  ? [...liveMsgs, stoppedMsg]
                  : [...liveMsgs, userMsg, stoppedMsg],
                isProcessing: false,
              });
            } else {
              set({ isProcessing: false });
            }
            return;
          }
          if (get().currentConversationId !== currentConversationId) {
            set({ isProcessing: false });
            return;
          }

          console.error("Error processing chart:", error);

          // Provide more specific error messages based on error type
          let errorMessage = "Sorry, I couldn't process that. Please try again.";
          const rawMsg = typeof error?.message === 'string' ? error.message : '';

          if (timedOut || rawMsg.toLowerCase().includes('timeout') || error.name === 'TimeoutError') {
            errorMessage = "Request timed out. The AI service is taking longer than usual. Please try again.";
          } else if (/failed to fetch|networkerror|load failed|err_network|econnrefused|network request failed/i.test(rawMsg)) {
            errorMessage = "Couldn't reach the AI server. Check your connection and try again.";
          } else if (rawMsg.includes('Empty response from AI service')) {
            errorMessage = "The AI service returned an empty response. This might be due to rate limiting or a temporary service issue. Please try again in a moment.";
          } else if (rawMsg.includes('Failed to parse') && rawMsg.includes('JSON')) {
            errorMessage = "The AI service returned an invalid response format. Please try rephrasing your request or try again later.";
          } else if (rawMsg.includes('Authentication')) {
            errorMessage = "Authentication failed. Please sign in again.";
          } else if (rawMsg.toLowerCase().includes('rate limit')) {
            errorMessage = "Too many requests. Please wait a moment before trying again.";
          } else if (rawMsg.includes('API key')) {
            errorMessage = "There's an issue with the AI service configuration. Please try again later.";
          } else if (rawMsg && rawMsg !== "Failed to process request") {
            // Use the actual error message if it's descriptive
            errorMessage = rawMsg;
          }

          // Retain the user's prompt in the chat log and append an assistant error response
          const errorMsg: ChatMessage = {
            role: 'assistant',
            content: errorMessage,
            timestamp: Date.now(),
            isError: true,
          };
          const liveMsgs = get().messages;
          set({
            messages: liveMsgs.includes(userMsg)
              ? [...liveMsgs, errorMsg]
              : [...liveMsgs, userMsg, errorMsg],
            isProcessing: false
          });

          const finalError: any = new Error(errorMessage);
          if (error?.code) finalError.code = error.code;
          if (error?.status) finalError.status = error.status;
          throw finalError;
        } finally {
          clearTimeout(timeoutId);
          if (currentRequestController === controller) {
            currentRequestController = null;
          }
        }
      },

      modifyCurrentChart: async (modification: string) => {
        await get().continueConversation(modification);
      },

      resetConversation: () => {
        get().startNewConversation();
      },

      setProcessing: (processing: boolean) => set({ isProcessing: processing }),

      updateChartState: (snapshot: ChartSnapshot) => set({ currentChartState: snapshot })
    }),
    {
      name: (() => {
        if (typeof window !== 'undefined') {
          const userId = localStorage.getItem('user-id') || 'anonymous';
          return `chat-store-${userId}`;
        }
        return 'chat-store-anonymous';
      })(),
      // Use expiring storage - auto-updates timestamp on save, expires after 12 hours
      storage: typeof window !== 'undefined' ? createExpiringStorage('chat-store') : undefined,
      version: 3,
      migrate: (persistedState: any, version: number) => {
        if (!persistedState || typeof persistedState !== 'object') return persistedState;
        if (version < 3) {
          const nextThreadMap: Record<string, ChatThreadSlice> = { ...(persistedState.threadMap || {}) };
          if (persistedState.parkedThreads?.chart) {
            nextThreadMap['chart:__empty__'] = persistedState.parkedThreads.chart;
          }
          if (persistedState.parkedThreads?.template) {
            nextThreadMap['template:__empty__'] = persistedState.parkedThreads.template;
          }
          const activeMode: 'chart' | 'template' = persistedState.activeChatMode === 'template' ? 'template' : 'chart';
          const { parkedThreads: _legacy, ...rest } = persistedState;
          return {
            ...rest,
            activeChatMode: activeMode,
            activeThreadKey: persistedState.activeThreadKey || `${activeMode}:__empty__`,
            threadMap: nextThreadMap,
          };
        }
        return persistedState;
      },
      partialize: (state) => ({
        messages: state.messages,
        currentConversationId: state.currentConversationId,
        currentChartState: state.currentChartState,
        conversationContext: state.conversationContext,
        // NOTE: isProcessing is intentionally EXCLUDED — it's transient UI state.
        // Persisting it would permanently lock the chat input if the browser crashes mid-request.
        historyConversationId: state.historyConversationId,
        backendConversationId: state.backendConversationId,
        activeChatMode: state.activeChatMode,
        activeThreadKey: state.activeThreadKey,
        threadMap: state.threadMap,
        selectedModel: state.selectedModel,
        includeImages: state.includeImages
      }),
    }
  )
);

// Keep active chat thread & backendConversationId locked to the active Chart Mode entity
if (typeof window !== 'undefined') {
  useChartStore.subscribe((state, prevState) => {
    if (state.activeWorkspace !== 'chart' || isCommittingAiResponse || isSyncingThread) return;

    const activeChanged =
      state.activeWorkspace !== prevState.activeWorkspace ||
      state.chartMode !== prevState.chartMode ||
      state.activeDatasetIndex !== prevState.activeDatasetIndex ||
      state.activeGroupId !== prevState.activeGroupId ||
      state.chartData.datasets !== prevState.chartData.datasets ||
      state.groups !== prevState.groups ||
      state.hasJSON !== prevState.hasJSON;

    if (!activeChanged) return;

    if (useTemplateStore.getState().editorMode !== 'chart') return;
    useChatStore.getState().syncChatThread('chart', resolveChartEntityThreadKey(state));
  });

  useTemplateWorkspaceStore.subscribe((state, prevState) => {
    if (isCommittingAiResponse || isSyncingThread) return;
    if (useTemplateStore.getState().editorMode !== 'template') return;
    if (
      state.activeDraftId === prevState.activeDraftId &&
      state.drafts === prevState.drafts
    ) {
      return;
    }
    const active = state.activeDraftId
      ? state.drafts.find(d => d.id === state.activeDraftId) || null
      : null;
    const nextId = active?.cloudConversationId || null;
    if (useChatStore.getState().backendConversationId !== nextId) {
      useChatStore.setState({ backendConversationId: nextId });
    }
  });
}


// Frontend data service with caching and offline support
import { authApi, waitForActiveSessionRefresh } from './auth-client';

const PUBLIC_DATA_ENDPOINTS = new Set([
  '/api/data/formats/official',
  '/api/data/chart-style-presets/official',
]);

function isPublicDataEndpoint(endpoint: string): boolean {
  const pathOnly = endpoint.split('?')[0];
  return PUBLIC_DATA_ENDPOINTS.has(pathOnly) || pathOnly.startsWith('/api/data/shared/');
}

function getSessionUserId(): string {
  if (typeof window === 'undefined') return 'ssr';
  try {
    const userId = localStorage.getItem('user-id');
    return userId && userId !== 'null' && userId !== 'undefined' ? userId : 'anonymous';
  } catch {
    return 'anonymous';
  }
}

interface ApiResponse<T> {
  data?: T;
  error?: string;
  message?: string;
  status?: number;
  code?: string;
  errorData?: any;
}

class DataService {
  private baseUrl = process.env.NEXT_PUBLIC_SERVER_URL || 'http://localhost:5000';
  private cache = new Map<string, { data: any; timestamp: number; ttl: number }>();
  private inFlightGets = new Map<string, Promise<ApiResponse<any>>>();
  private readonly CACHE_TTL = 5 * 60 * 1000; // 5 minutes
  private readonly MAX_CACHE_SIZE = 50; // Prevent unbounded memory growth

  private getCacheKey(method: string, url: string): string {
    const userId = getSessionUserId();
    return `${userId}:${method || 'GET'}:${url}`;
  }

  // =============================================
  // REQUEST WRAPPER WITH CACHING
  // =============================================

  private async request<T>(
    endpoint: string,
    options: RequestInit = {},
    useCache = true,
    timeoutMs = 10000
  ): Promise<ApiResponse<T>> {
    const url = `${this.baseUrl}${endpoint}`;
    const method = (options.method || 'GET').toUpperCase();
    const isGet = method === 'GET';
    const cacheKey = this.getCacheKey(method, url);

    // Check cache first (method is undefined for implicit GET requests)
    if (useCache && isGet) {
      const cached = this.cache.get(cacheKey);
      if (cached && Date.now() - cached.timestamp < cached.ttl) {
        return { data: cached.data };
      }
      const existingInFlight = this.inFlightGets.get(cacheKey);
      if (existingInFlight && !options.signal) {
        return existingInFlight as Promise<ApiResponse<T>>;
      }
    }

    const execute = async (): Promise<ApiResponse<T>> => {
      // If an expired 1-hour JWT cookie is currently being rotated by AuthProvider's initial /auth/me,
      // wait for the Set-Cookie rotation to complete before dispatching any protected API request.
      if (!isPublicDataEndpoint(endpoint)) {
        await waitForActiveSessionRefresh();
      }

      const controller = new AbortController();
      let timedOut = false;
      const timeoutId = setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, timeoutMs);

      const callerSignal = options.signal;
      const onCallerAbort = () => controller.abort();
      if (callerSignal) {
        if (callerSignal.aborted) {
          controller.abort();
        } else {
          callerSignal.addEventListener('abort', onCallerAbort, { once: true });
        }
      }

      try {
        const response = await fetch(url, {
          ...options,
          credentials: 'include',
          headers: {
            // Only send a JSON content type when there is a body: on bodiless GETs it forces a CORS
            // preflight (an extra round-trip) for no benefit.
            ...(options.body ? { 'Content-Type': 'application/json' } : {}),
            ...options.headers,
          },
          signal: controller.signal,
        });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        const errorMessage = errorData.error || errorData.message || `HTTP ${response.status}`;
        
        if (response.status === 404) {
          console.warn(`⚠️ API request returned 404 (Not Found): ${endpoint}`, {
            status: response.status,
            error: errorMessage,
            errorData
          });
        } else {
          console.error(`❌ API request failed: ${endpoint}`, {
            status: response.status,
            statusText: response.statusText,
            error: errorMessage,
            errorData
          });
        }

        const err = new Error(errorMessage);
        (err as any).status = response.status;
        (err as any).code = errorData.code;
        (err as any).errorData = errorData;
        (err as any).alreadyLogged = true;
        throw err;
      }

      const data = await response.json();

      // Cache successful GET requests (method is undefined for implicit GET)
      if (useCache && isGet) {
        // Evict oldest entry if cache is full
        if (this.cache.size >= this.MAX_CACHE_SIZE) {
          const oldestKey = this.cache.keys().next().value;
          if (oldestKey) this.cache.delete(oldestKey);
        }
        this.cache.set(cacheKey, {
          data,
          timestamp: Date.now(),
          ttl: this.CACHE_TTL
        });
      }

      return { data };
    } catch (error: any) {
      if (error?.name === 'AbortError') {
        return {
          error: timedOut
            ? 'Request timed out. The server might be slow or offline.'
            : 'Request was cancelled.',
          message: 'Request failed',
          status: timedOut ? 408 : 499
        };
      }

      if (!error?.alreadyLogged) {
        console.error(`API request failed: ${endpoint}`, error);
      }

      // Provide more specific error messages
      let errorMessage = 'Unknown error';
      if (error instanceof TypeError && error.message === 'Failed to fetch') {
        errorMessage = `Cannot connect to server at ${this.baseUrl}. Please ensure the backend server is running.`;
      } else if (error instanceof Error) {
        errorMessage = error.message;
      }

      return {
        error: errorMessage,
        message: 'Request failed',
        status: error?.status,
        code: error?.code,
        errorData: error?.errorData
      };
    } finally {
      clearTimeout(timeoutId);
      if (callerSignal) {
        callerSignal.removeEventListener('abort', onCallerAbort);
      }
    }
    };

    if (useCache && isGet && !options.signal) {
      const promise = execute().finally(() => {
        this.inFlightGets.delete(cacheKey);
      });
      this.inFlightGets.set(cacheKey, promise);
      return promise;
    }

    return execute();
  }

  // =============================================
  // CONVERSATION MANAGEMENT
  // =============================================

  async createConversation(title: string, description?: string): Promise<ApiResponse<any>> {
    const res = await this.request('/api/data/conversations', {
      method: 'POST',
      body: JSON.stringify({ title, description }),
    }, false);
    if (res.data) {
      this.clearConversationsCache();
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('auth:refresh'));
      }
    }
    return res;
  }

  async getConversations(limit = 50, forceRefresh = false): Promise<ApiResponse<any[]>> {
    return this.request(`/api/data/conversations?limit=${limit}`, {}, !forceRefresh);
  }

  async getConversation(id: string): Promise<ApiResponse<any>> {
    return this.request(`/api/data/conversations/${id}`);
  }

  async updateConversation(id: string, updates: { title?: string; description?: string }): Promise<ApiResponse<any>> {
    const res = await this.request(`/api/data/conversations/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(updates),
    }, false);
    if (!res.error) {
      this.clearConversationsCache();
      this.clearConversationCache(id);
    }
    return res;
  }

  async deleteConversation(id: string): Promise<ApiResponse<void>> {
    const res = await this.request<void>(`/api/data/conversations/${id}`, {
      method: 'DELETE',
    }, false);
    if (!res.error) {
      this.clearConversationsCache();
      this.clearConversationCache(id);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('auth:refresh'));
      }
    }
    return res;
  }

  async deleteAllConversations(): Promise<ApiResponse<void>> {
    const res = await this.request<void>('/api/data/conversations', {
      method: 'DELETE',
    }, false);
    if (!res.error) {
      this.clearConversationsCache();
      this.clearCache();
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('auth:refresh'));
      }
    }
    return res;
  }

  // =============================================
  // CHART SNAPSHOT MANAGEMENT
  // =============================================

  async saveChartSnapshot(
    conversationId: string,
    chartType: string,
    chartData: any,
    chartConfig: any,
    templateStructure?: any,  // Optional: full template layout structure
    templateContent?: any,     // Optional: text content for template areas
    snapshotId?: string        // Optional: snapshot ID for updates
  ): Promise<ApiResponse<{ id: string }>> {
    this.clearConversationCache(conversationId);
    this.clearConversationsCache();
    
    const method = snapshotId ? 'PUT' : 'POST';
    const url = snapshotId ? `/api/data/chart-snapshots/${snapshotId}` : '/api/data/chart-snapshots';

    return this.request(url, {
      method,
      body: JSON.stringify({
        conversationId,
        chartType,
        chartData,
        chartConfig,
        templateStructure: templateStructure || null,
        templateContent: templateContent || null,
        snapshotId: snapshotId || null
      }),
    }, false);
  }

  async getCurrentChartSnapshot(conversationId: string): Promise<ApiResponse<any>> {
    return this.request(`/api/data/conversations/${conversationId}/current-snapshot`);
  }

  async getBatchCurrentSnapshots(
    conversationIds: string[]
  ): Promise<ApiResponse<{ snapshots: Record<string, any> }>> {
    const res = await this.request<{ snapshots: Record<string, any> }>(
      '/api/data/conversations/batch-snapshots',
      {
        method: 'POST',
        body: JSON.stringify({ conversationIds }),
      },
      false
    );

    // Seed individual current-snapshot cache entries so single-card fallbacks or modals reuse them
    if (res.data?.snapshots) {
      const now = Date.now();
      Object.entries(res.data.snapshots).forEach(([convId, snap]) => {
        const cacheKey = this.getCacheKey('GET', `${this.baseUrl}/api/data/conversations/${convId}/current-snapshot`);
        this.cache.set(cacheKey, {
          data: snap,
          timestamp: now,
          ttl: this.CACHE_TTL,
        });
      });
    }

    return res;
  }

  async getChartHistory(conversationId: string, limit = 10): Promise<ApiResponse<any[]>> {
    return this.request(`/api/data/conversations/${conversationId}/chart-history?limit=${limit}`);
  }

  // =============================================
  // CHART SHARING MANAGEMENT
  // =============================================

  async generateShareLink(snapshotId: string): Promise<ApiResponse<{ share_id: string }>> {
    return this.request(`/api/data/chart-snapshots/${snapshotId}/share`, {
      method: 'POST',
    }, false);
  }

  async generateShareLinkForConversation(conversationId: string): Promise<ApiResponse<{ share_id: string }>> {
    return this.request(`/api/data/conversations/${conversationId}/share`, {
      method: 'POST',
    }, false);
  }

  async getSharedChart(shareId: string): Promise<ApiResponse<any>> {
    // This calls the unauthenticated public route
    return this.request(`/api/data/shared/${shareId}`);
  }

  // =============================================
  // CHAT MESSAGE MANAGEMENT
  // =============================================

  async addMessage(
    conversationId: string,
    role: 'user' | 'assistant',
    content: string,
    chartSnapshotId?: string,
    action?: string,
    changes?: string[]
  ): Promise<ApiResponse<any>> {
    return this.request('/api/data/messages', {
      method: 'POST',
      body: JSON.stringify({
        conversationId,
        role,
        content,
        chartSnapshotId,
        action,
        changes
      }),
    }, false);
  }

  async addMessagesBatch(
    conversationId: string,
    messages: Array<{
      role: 'user' | 'assistant';
      content: string;
      chartSnapshotId?: string;
      action?: string;
      changes?: string[];
    }>
  ): Promise<ApiResponse<any[]>> {
    if (!messages || messages.length === 0) {
      return { data: [] };
    }
    const res = await this.request<any[]>('/api/data/messages/batch', {
      method: 'POST',
      body: JSON.stringify({ conversationId, messages }),
    }, false);

    // Graceful fallback if deployed frontend momentarily talks to an older backend without /messages/batch
    if (res.status === 404) {
      const inserted: any[] = [];
      for (const msg of messages) {
        const singleRes = await this.addMessage(
          conversationId,
          msg.role,
          msg.content,
          msg.chartSnapshotId,
          msg.action,
          msg.changes
        );
        if (singleRes.data) inserted.push(singleRes.data);
      }
      return { data: inserted };
    }

    return res;
  }

  async getMessages(conversationId: string, limit = 100): Promise<ApiResponse<any[]>> {
    return this.request(`/api/data/conversations/${conversationId}/messages?limit=${limit}`);
  }

  // =============================================
  // USER PREFERENCES
  // =============================================

  async getUserPreferences(): Promise<ApiResponse<any>> {
    return this.request('/api/data/user-preferences');
  }

  async updateUserPreferences(preferences: any): Promise<ApiResponse<any>> {
    return this.request('/api/data/user-preferences', {
      method: 'PUT',
      body: JSON.stringify(preferences),
    }, false);
  }

  // =============================================
  // PROJECT MANAGEMENT
  // =============================================

  async getProjects(): Promise<ApiResponse<any[]>> {
    return this.request('/api/data/projects');
  }

  async createProject(name: string, description?: string): Promise<ApiResponse<any>> {
    return this.request('/api/data/projects', {
      method: 'POST',
      body: JSON.stringify({ name, description }),
    }, false);
  }

  // =============================================
  // TEMPLATE MANAGEMENT (Blueprint Templates)
  // =============================================

  async getTemplates(includePublic = true): Promise<ApiResponse<any[]>> {
    return this.request(`/api/data/templates?includePublic=${includePublic}`);
  }

  async getTemplate(id: string): Promise<ApiResponse<any>> {
    return this.request(`/api/data/templates/${id}`);
  }

  private async mutateWithCacheClear<T>(
    endpoint: string,
    options: RequestInit
  ): Promise<ApiResponse<T>> {
    const res = await this.request<T>(endpoint, options, false);
    if (!res.error) {
      this.clearCache();
    }
    return res;
  }

  async createTemplate(
    name: string,
    description: string | null,
    templateStructure: any
  ): Promise<ApiResponse<any>> {
    return this.mutateWithCacheClear('/api/data/templates', {
      method: 'POST',
      body: JSON.stringify({
        name,
        description,
        templateStructure
      }),
    });
  }

  async updateTemplate(
    id: string,
    updates: {
      name?: string;
      description?: string;
      templateStructure?: any;
    }
  ): Promise<ApiResponse<any>> {
    return this.mutateWithCacheClear(`/api/data/templates/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(updates),
    });
  }

  async deleteTemplate(id: string): Promise<ApiResponse<void>> {
    try {
      return await this.mutateWithCacheClear(`/api/data/templates/${id}`, {
        method: 'DELETE',
      });
    } catch (error: any) {
      console.error('Error in deleteTemplate:', error);
      return {
        error: error.message || 'Failed to delete template',
        data: undefined
      };
    }
  }

  async setTemplateVisibility(id: string, isPublic: boolean): Promise<ApiResponse<any>> {
    return this.mutateWithCacheClear(`/api/data/templates/${id}/visibility`, {
      method: 'PATCH',
      body: JSON.stringify({ isPublic }),
    });
  }

  // =============================================
  // FORMAT MANAGEMENT (Format Blueprints)
  // =============================================

  async uploadImage(base64Data: string, filename?: string): Promise<ApiResponse<{ publicUrl: string }>> {
    return this.request('/api/data/upload-image', {
      method: 'POST',
      body: JSON.stringify({ base64Data, filename }),
    }, false, 45000);
  }

  async getMyImages(): Promise<ApiResponse<any[]>> {
    return this.request('/api/data/my-images', {}, false);
  }

  async deleteMyImage(id: string): Promise<ApiResponse<{ success: boolean; deletedImage: string; cascade: any }>> {
    return this.request(`/api/data/my-images/${id}`, {
      method: 'DELETE',
    }, false);
  }

  async getFormats(): Promise<ApiResponse<any[]>> {
    return this.request('/api/data/formats');
  }

  async getOfficialFormats(): Promise<ApiResponse<any[]>> {
    return this.request('/api/data/formats/official');
  }

  async getUserFormats(): Promise<ApiResponse<any[]>> {
    return this.request('/api/data/formats/mine');
  }

  async getFormat(id: string): Promise<ApiResponse<any>> {
    const cleanId = typeof id === 'string' ? id.replace(/^(unsaved-)+/, '').trim() : '';
    const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!uuidPattern.test(cleanId)) {
      return { error: 'Format not found' };
    }
    return this.request(`/api/data/formats/${cleanId}`);
  }

  async createFormat(formatData: any): Promise<ApiResponse<any>> {
    return this.mutateWithCacheClear('/api/data/formats', {
      method: 'POST',
      body: JSON.stringify(formatData),
    });
  }

  async updateFormat(id: string, updates: any): Promise<ApiResponse<any>> {
    return this.mutateWithCacheClear(`/api/data/formats/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(updates),
    });
  }

  async deleteFormat(id: string): Promise<ApiResponse<void>> {
    try {
      return await this.mutateWithCacheClear(`/api/data/formats/${id}`, {
        method: 'DELETE',
      });
    } catch (error: any) {
      console.error('Error in deleteFormat:', error);
      return {
        error: error.message || 'Failed to delete format',
        data: undefined
      };
    }
  }

  async setFormatOfficial(id: string, isOfficial: boolean): Promise<ApiResponse<any>> {
    return this.mutateWithCacheClear(`/api/data/formats/${id}/official`, {
      method: 'PATCH',
      body: JSON.stringify({ isOfficial }),
    });
  }

  async bulkCreateFormats(formats: any[]): Promise<ApiResponse<any>> {
    return this.mutateWithCacheClear('/api/data/formats/bulk', {
      method: 'POST',
      body: JSON.stringify({ formats }),
    });
  }
  // =============================================
  // CHART STYLE PRESET OPERATIONS
  // =============================================

  async getChartStylePresets(): Promise<ApiResponse<any[]>> {
    return this.request('/api/data/chart-style-presets');
  }

  async getOfficialChartStylePresets(): Promise<ApiResponse<any[]>> {
    return this.request('/api/data/chart-style-presets/official');
  }

  async getUserChartStylePresets(): Promise<ApiResponse<any[]>> {
    return this.request('/api/data/chart-style-presets/mine');
  }

  async getChartStylePreset(id: string): Promise<ApiResponse<any>> {
    return this.request(`/api/data/chart-style-presets/${id}`);
  }

  async createChartStylePreset(presetData: any): Promise<ApiResponse<any>> {
    return this.mutateWithCacheClear('/api/data/chart-style-presets', {
      method: 'POST',
      body: JSON.stringify(presetData),
    });
  }

  async updateChartStylePreset(id: string, updates: any): Promise<ApiResponse<any>> {
    return this.mutateWithCacheClear(`/api/data/chart-style-presets/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(updates),
    });
  }

  async deleteChartStylePreset(id: string): Promise<ApiResponse<void>> {
    try {
      return await this.mutateWithCacheClear(`/api/data/chart-style-presets/${id}`, {
        method: 'DELETE',
      });
    } catch (error: any) {
      console.error('Error in deleteChartStylePreset:', error);
      return {
        error: error.message || 'Failed to delete chart style preset',
        data: undefined
      };
    }
  }

  async setChartStylePresetOfficial(id: string, isOfficial: boolean): Promise<ApiResponse<any>> {
    return this.mutateWithCacheClear(`/api/data/chart-style-presets/${id}/official`, {
      method: 'PATCH',
      body: JSON.stringify({ isOfficial }),
    });
  }

  // =============================================
  // CACHE MANAGEMENT
  // =============================================

  clearCache(): void {
    this.cache.clear();
  }

  clearConversationsCache(): void {
    for (const [key] of this.cache) {
      if (key.includes('/api/data/conversations')) {
        this.cache.delete(key);
      }
    }
  }

  clearConversationCache(conversationId: string): void {
    for (const [key] of this.cache) {
      if (key.includes(conversationId)) {
        this.cache.delete(key);
      }
    }
  }

  // =============================================
  // OFFLINE SUPPORT
  // =============================================

  async getOfflineData(): Promise<any> {
    if (typeof window === 'undefined') return {};

    try {
      const userId = localStorage.getItem('user-id') || 'anonymous';
      const conversations = localStorage.getItem(`offline-conversations-${userId}`);
      const chartData = localStorage.getItem(`offline-chart-data-${userId}`);

      return {
        conversations: conversations ? JSON.parse(conversations) : [],
        chartData: chartData ? JSON.parse(chartData) : null
      };
    } catch (error) {
      console.error('Error reading offline data:', error);
      return {};
    }
  }

  async saveOfflineData(conversationId: string, data: any): Promise<void> {
    if (typeof window === 'undefined') return;

    try {
      const userId = localStorage.getItem('user-id') || 'anonymous';
      const offlineData = await this.getOfflineData();
      offlineData.conversations = offlineData.conversations || [];

      const existingIndex = offlineData.conversations.findIndex(
        (c: any) => c.id === conversationId
      );

      if (existingIndex >= 0) {
        offlineData.conversations[existingIndex] = data;
      } else {
        offlineData.conversations.push(data);
      }

      localStorage.setItem(`offline-conversations-${userId}`, JSON.stringify(offlineData.conversations));
    } catch (error) {
      console.error('Error saving offline data:', error);
    }
  }
}

export const dataService = new DataService();


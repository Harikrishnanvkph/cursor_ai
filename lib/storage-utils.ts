/**
 * Storage Utilities for User-Specific localStorage
 * 
 * Provides helper functions to ensure localStorage keys are user-specific,
 * preventing data contamination between different user accounts.
 * 
 * EXPIRY LOGIC:
 * Data is cleared when BOTH conditions are met:
 * 1. Data is older than 12 hours (from creation/last update)
 * 2. AND user is logged out OR inactive
 * 
 * This means:
 * - If data is < 12 hours old → always keep it
 * - If data is >= 12 hours old AND user is actively using → keep it
 * - If data is >= 12 hours old AND user is logged out/inactive → clear it
 */

// =============================================
// EXPIRY CONFIGURATION
// =============================================

/**
 * Data age threshold (12 hours in milliseconds)
 * Data older than this MAY be cleared (if user is also inactive)
 */
export const DATA_AGE_THRESHOLD_MS = 12 * 60 * 60 * 1000; // 12 hours

/**
 * Activity threshold - consider user inactive if no activity for this long
 * (5 minutes of no interaction = inactive)
 */
export const ACTIVITY_THRESHOLD_MS = 5 * 60 * 1000; // 5 minutes

/**
 * Stores that can be cleared (when old + user inactive/logged out)
 */
const CLEARABLE_STORES = [
  'chart-store-with-sync',
  'chart-store',
  'chat-store',
  'enhanced-chat-store',
  'chat-history',
  'offline-conversations',
  'offline-chart-data',
  'undo-store',
  'template-store',
  'template-workspace',
  'decoration-store',
  'chartography-style-presets',
  'format-gallery-store',
  'snap-state-store',
];

/**
 * Simple keys that should NEVER expire (user preferences)
 */
const PERMANENT_KEYS = [
  'theme',
  'language',
  'cookies-accepted',
  'user-id',
];

/**
 * Key for storing last activity timestamp
 */
const LAST_ACTIVITY_KEY = 'last-activity-timestamp';

/**
 * Key for storing data creation timestamps
 */
const STORAGE_TIMESTAMPS_KEY = 'storage-timestamps';

/**
 * Gets a user-specific storage key
 * @param baseName - The base name of the storage key
 * @returns User-specific storage key (e.g., "chart-store-user123")
 */
export function getUserStorageKey(baseName: string): string {
  if (typeof window === 'undefined') {
    return `${baseName}-anonymous`;
  }

  const userId = localStorage.getItem('user-id');
  if (!userId || userId === 'null' || userId === 'undefined') {
    return `${baseName}-anonymous`;
  }

  return `${baseName}-${userId}`;
}

/**
 * Gets the current user ID from localStorage
 * @returns User ID or 'anonymous' if not found
 */
export function getCurrentUserId(): string {
  if (typeof window === 'undefined') {
    return 'anonymous';
  }

  const userId = localStorage.getItem('user-id');
  return userId && userId !== 'null' && userId !== 'undefined' ? userId : 'anonymous';
}

/**
 * Clears all localStorage and IndexedDB keys for a specific user
 * @param userId - The user ID whose data should be cleared
 */
export function clearUserSpecificStorage(userId: string): void {
  if (typeof window === 'undefined') return;

  const storeNames = [
    'chart-store-with-sync',
    'chart-store',
    'chat-store',
    'enhanced-chat-store',
    'template-store',
    'template-workspace',
    'undo-store',
    'chat-history',
    'offline-conversations',
    'offline-chart-data',
    'decoration-store',
    'chartography-style-presets',
    'format-gallery-store',
    'snap-state-store',
  ];

  const keysToRemove = storeNames.map(name => `${name}-${userId}`);

  let removedCount = 0;
  keysToRemove.forEach(key => {
    try {
      const pendingTimer = pendingStorageTimers.get(key);
      if (pendingTimer) {
        clearTimeout(pendingTimer);
        pendingStorageTimers.delete(key);
      }
      pendingStorageWrites.delete(key);
      lastPersistedSnapshot.delete(key);

      if (localStorage.getItem(key) !== null) {
        localStorage.removeItem(key);
        removedCount++;
      }
      removeStorageTimestamp(key);
      // Clean IndexedDB asynchronously to avoid blocking
      idbStorage.removeItem(key).catch(() => {});
    } catch (error) {
      console.warn(`Failed to remove ${key}:`, error);
    }
  });

  console.log(`✅ Cleared ${removedCount} localStorage + IndexedDB keys for user: ${userId}`);
}

/**
 * Unconditionally and completely clears all user session data (localStorage + IndexedDB) for a specific user on logout
 * @param userId - The user ID
 */
export async function clearAllUserSessionData(userId: string): Promise<void> {
  if (typeof window === 'undefined') return;

  const storeNames = [
    'chart-store-with-sync',
    'chart-store',
    'chat-store',
    'enhanced-chat-store',
    'chat-history',
    'offline-conversations',
    'offline-chart-data',
    'undo-store',
    'template-store',
    'template-workspace',
    'decoration-store',
    'chartography-style-presets',
    'format-gallery-store',
    'snap-state-store',
  ];

  const keysToRemove = storeNames.map(name => `${name}-${userId}`);

  // localStorage + timestamp removal is synchronous; IndexedDB deletions are independent of each
  // other, so run them concurrently instead of awaiting 12 transactions back-to-back (this used to
  // make logout noticeably slow for users with large offline stores).
  for (const key of keysToRemove) {
    try {
      const pendingTimer = pendingStorageTimers.get(key);
      if (pendingTimer) {
        clearTimeout(pendingTimer);
        pendingStorageTimers.delete(key);
      }
      pendingStorageWrites.delete(key);
      lastPersistedSnapshot.delete(key);
      localStorage.removeItem(key);
      removeStorageTimestamp(key);
    } catch (error) {
      console.warn(`Failed to remove key ${key}:`, error);
    }
  }

  await Promise.allSettled(keysToRemove.map(key => idbStorage.removeItem(key)));

  console.log(`✅ Completely cleared all user session data (localStorage + IndexedDB) for user: ${userId}`);
}


/**
 * Clears all localStorage keys (useful for complete logout)
 */
export function clearAllStorage(): void {
  if (typeof window === 'undefined') return;

  try {
    const keysToKeep = ['theme', 'language', 'cookies-accepted'];
    const allKeys = Object.keys(localStorage);

    allKeys.forEach(key => {
      if (!keysToKeep.includes(key)) {
        localStorage.removeItem(key);
      }
    });

    console.log('✅ Cleared all user-specific localStorage');
  } catch (error) {
    console.error('Failed to clear all storage:', error);
  }
}

/**
 * Gets all storage keys for a specific user
 * @param userId - The user ID
 * @returns Array of storage keys for this user
 */
export function getUserStorageKeys(userId: string): string[] {
  if (typeof window === 'undefined') return [];

  const allKeys = Object.keys(localStorage);
  return allKeys.filter(key => key.includes(`-${userId}`));
}

/**
 * Checks if there's data in localStorage for a specific user
 * @param userId - The user ID
 * @returns True if user has data in localStorage
 */
export function userHasStoredData(userId: string): boolean {
  return getUserStorageKeys(userId).length > 0;
}

/**
 * Creates a user-specific storage object for Zustand persist
 * @param baseName - The base name for the storage
 * @returns Storage object compatible with Zustand persist
 */
export function createUserSpecificStorage(baseName: string) {
  return {
    getItem: (name: string) => {
      const key = getUserStorageKey(baseName);
      return localStorage.getItem(key);
    },
    setItem: (name: string, value: string) => {
      const key = getUserStorageKey(baseName);
      localStorage.setItem(key, value);
    },
    removeItem: (name: string) => {
      const key = getUserStorageKey(baseName);
      localStorage.removeItem(key);
    },
  };
}

/**
 * Safely gets a value from user-specific storage
 * @param baseName - The base name of the storage
 * @param defaultValue - Default value if not found
 * @returns Parsed value or default
 */
export function getUserStorageValue<T>(baseName: string, defaultValue: T): T {
  if (typeof window === 'undefined') return defaultValue;

  try {
    const key = getUserStorageKey(baseName);
    const item = localStorage.getItem(key);
    return item ? JSON.parse(item) : defaultValue;
  } catch (error) {
    console.error(`Error reading from ${baseName}:`, error);
    return defaultValue;
  }
}

/**
 * Safely sets a value in user-specific storage
 * @param baseName - The base name of the storage
 * @param value - Value to store
 */
export function setUserStorageValue<T>(baseName: string, value: T): void {
  if (typeof window === 'undefined') return;

  try {
    const key = getUserStorageKey(baseName);
    localStorage.setItem(key, JSON.stringify(value));
  } catch (error) {
    console.error(`Error writing to ${baseName}:`, error);
  }
}

/**
 * Lists all users that have data in localStorage
 * @returns Array of user IDs that have stored data
 */
export function getAllStoredUserIds(): string[] {
  if (typeof window === 'undefined') return [];

  const userIds = new Set<string>();
  const allKeys = Object.keys(localStorage);

  allKeys.forEach(key => {
    const parts = key.split('-');
    if (parts.length >= 3) {
      const potentialUserId = parts[parts.length - 1];
      if (potentialUserId !== 'anonymous') {
        userIds.add(potentialUserId);
      }
    }
  });

  return Array.from(userIds);
}

/**
 * Clears old anonymous data (from before user logged in)
 */
export function clearAnonymousData(): void {
  if (typeof window === 'undefined') return;

  const allKeys = Object.keys(localStorage);
  const anonymousKeys = allKeys.filter(key => key.endsWith('-anonymous'));

  anonymousKeys.forEach(key => {
    try {
      localStorage.removeItem(key);
    } catch (error) {
      console.warn(`Failed to remove anonymous key ${key}:`, error);
    }
  });

  if (anonymousKeys.length > 0) {
    console.log(`✅ Cleared ${anonymousKeys.length} anonymous storage keys`);
  }
}

/**
 * Gets storage usage statistics for the current user
 * @returns Object with storage statistics
 */
export function getUserStorageStats() {
  if (typeof window === 'undefined') {
    return { keys: 0, bytes: 0, megabytes: 0 };
  }

  const userId = getCurrentUserId();
  const userKeys = getUserStorageKeys(userId);

  let totalBytes = 0;
  userKeys.forEach(key => {
    const value = localStorage.getItem(key);
    if (value) {
      totalBytes += value.length * 2;
    }
  });

  return {
    keys: userKeys.length,
    bytes: totalBytes,
    kilobytes: (totalBytes / 1024).toFixed(2),
    megabytes: (totalBytes / (1024 * 1024)).toFixed(2),
  };
}

/**
 * Manually save current chart to backend (called when Save button is clicked)
 * @returns Promise<boolean> - true if saved successfully, false otherwise
 */
export async function saveChartToBackend(): Promise<boolean> {
  try {
    const { dataService } = await import('./data-service');
    const { authApi } = await import('@/lib/auth-client');

    // Check if user is authenticated
    const authCheck = await authApi.me();
    if (!authCheck.user) {
      console.log('User not authenticated, cannot save to backend');
      return false;
    }

    // Get current chart data from useChartStore
    const { useChartStore } = await import('./chart-store');
    const { useDecorationStore } = await import('./stores/decoration-store');
    const { chartType, chartData: chartDataValue, chartConfig } = useChartStore.getState();
    const chartShapes = JSON.parse(JSON.stringify(useDecorationStore.getState().chartShapes || []));
    if (!chartType || !chartDataValue) {
      console.log('No chart data to save');
      return false;
    }

    if (!chartType) {
      console.log('No chart type found');
      return false;
    }

    // Create conversation
    const conversationResponse = await dataService.createConversation(
      'Saved Chart',
      'Manually saved chart'
    );

    if (conversationResponse.error) {
      console.error('Failed to create conversation:', conversationResponse.error);
      return false;
    }

    const conversationId = conversationResponse.data.id;

    // Normalize chartConfig before saving: convert dynamicDimension to manualDimensions
    const normalizedConfig = (() => {
      const config = { ...chartConfig, decorationShapes: chartShapes };

      // If dynamicDimension is active, convert it to manualDimensions
      if (config.dynamicDimension === true) {
        config.manualDimensions = true;
        config.responsive = false;
        delete config.dynamicDimension; // Remove the dynamicDimension flag

        // Ensure width and height are preserved
        if (!config.width) config.width = '800px';
        if (!config.height) config.height = '600px';

        console.log('📊 Converted dynamicDimension to manualDimensions for storage');
      } else {
        // Clean up - ensure only responsive OR manualDimensions is set
        delete config.dynamicDimension;

        if (config.responsive === true) {
          config.manualDimensions = false;
        } else if (config.manualDimensions === true) {
          config.responsive = false;
        }
      }

      return config;
    })();

    const chartDataWithDecorations = {
      ...chartDataValue,
      datasets: Array.isArray(chartDataValue?.datasets)
        ? chartDataValue.datasets.map((ds: any) => ({
            ...ds,
            chartConfig: { ...(ds.chartConfig || {}), decorationShapes: chartShapes }
          }))
        : chartDataValue?.datasets
    };

    // Save chart snapshot
    const snapshotResult = await dataService.saveChartSnapshot(
      conversationId,
      chartType,
      chartDataWithDecorations,
      normalizedConfig
    );

    if (snapshotResult.error) {
      console.error('Failed to save chart snapshot:', snapshotResult.error);
      return false;
    }

    console.log('✅ Chart saved to backend successfully');
    return true;

  } catch (error) {
    console.error('Error saving chart to backend:', error);
    return false;
  }
}

/**
 * Clear only standalone Chart Mode data (leaves Template Workspace intact).
 */
export function clearCurrentChart(): void {
  if (typeof window === 'undefined') return;

  const userId = getCurrentUserId();
  const chartKeys = [
    'chart-store-with-sync',
    'chart-store',
    'chat-store',
    'enhanced-chat-store',
    'chartography-style-presets', // Clear the newly added presets cache
  ];

  chartKeys.forEach(name => {
    const key = `${name}-${userId}`;
    try {
      const pendingTimer = pendingStorageTimers.get(key);
      if (pendingTimer) {
        clearTimeout(pendingTimer);
        pendingStorageTimers.delete(key);
      }
      pendingStorageWrites.delete(key);
      lastPersistedSnapshot.delete(key);

      localStorage.removeItem(key);
      removeStorageTimestamp(key);
    } catch (error) {
      console.warn(`Failed to remove ${key}:`, error);
    }
    idbStorage.removeItem(key).catch(() => {});
  });

  console.log('✅ Current chart cleared from localStorage + IndexedDB');
}

/**
 * Clear only Template Workspace storage (leaves standalone Chart Mode intact).
 */
export function clearTemplateWorkspaceStorage(): void {
  if (typeof window === 'undefined') return;

  const userId = getCurrentUserId();
  const tplKeys = ['template-workspace', 'template-store'];

  tplKeys.forEach(name => {
    const key = `${name}-${userId}`;
    try {
      const pendingTimer = pendingStorageTimers.get(key);
      if (pendingTimer) {
        clearTimeout(pendingTimer);
        pendingStorageTimers.delete(key);
      }
      pendingStorageWrites.delete(key);
      lastPersistedSnapshot.delete(key);

      localStorage.removeItem(key);
      removeStorageTimestamp(key);
    } catch (error) {
      console.warn(`Failed to remove ${key}:`, error);
    }
    idbStorage.removeItem(key).catch(() => {});
  });

  console.log('✅ Template workspace cleared from localStorage + IndexedDB');
}
// =============================================
// ACTIVITY TRACKING
// =============================================

/**
 * Updates the last activity timestamp (call this on user interactions)
 */
export function updateLastActivity(): void {
  if (typeof window === 'undefined') return;

  try {
    localStorage.setItem(LAST_ACTIVITY_KEY, Date.now().toString());
  } catch (error) {
    console.warn('Failed to update last activity:', error);
  }
}

/**
 * Gets the last activity timestamp
 */
export function getLastActivity(): number {
  if (typeof window === 'undefined') return Date.now();

  try {
    const timestamp = localStorage.getItem(LAST_ACTIVITY_KEY);
    return timestamp ? parseInt(timestamp, 10) : Date.now();
  } catch {
    return Date.now();
  }
}

/**
 * Checks if user is currently active (had activity within threshold)
 */
export function isUserActive(): boolean {
  const lastActivity = getLastActivity();
  const timeSinceActivity = Date.now() - lastActivity;
  return timeSinceActivity < ACTIVITY_THRESHOLD_MS;
}

// =============================================
// STORAGE TIMESTAMP SYSTEM
// =============================================

/**
 * Interface for storage timestamps (tracks when data was created/updated)
 */
interface StorageTimestamps {
  [key: string]: number; // key -> timestamp when created/last updated
}

/**
 * Gets the storage timestamps object
 */
function getStorageTimestamps(): StorageTimestamps {
  if (typeof window === 'undefined') return {};

  try {
    const data = localStorage.getItem(STORAGE_TIMESTAMPS_KEY);
    return data ? JSON.parse(data) : {};
  } catch {
    return {};
  }
}

/**
 * Saves the storage timestamps object
 */
function saveStorageTimestamps(timestamps: StorageTimestamps): void {
  if (typeof window === 'undefined') return;

  try {
    localStorage.setItem(STORAGE_TIMESTAMPS_KEY, JSON.stringify(timestamps));
  } catch (error) {
    console.warn('Failed to save storage timestamps:', error);
  }
}

/**
 * Updates the timestamp for a storage key (call this when data is saved)
 */
export function updateStorageTimestamp(key: string): void {
  if (typeof window === 'undefined') return;

  const timestamps = getStorageTimestamps();
  timestamps[key] = Date.now();
  saveStorageTimestamps(timestamps);

  // Also update activity timestamp (user is actively using the app)
  updateLastActivity();
}

/**
 * Removes the timestamp for a storage key
 */
export function removeStorageTimestamp(key: string): void {
  if (typeof window === 'undefined') return;

  const timestamps = getStorageTimestamps();
  delete timestamps[key];
  saveStorageTimestamps(timestamps);
}

/**
 * Gets the age of a storage key in milliseconds
 * @returns Age in ms, or Infinity if no timestamp found
 */
export function getStorageAge(key: string): number {
  const timestamps = getStorageTimestamps();
  const timestamp = timestamps[key];

  if (!timestamp) {
    return Infinity; // No timestamp means it's old/unknown
  }

  return Date.now() - timestamp;
}

/**
 * Checks if a storage key should be cleared
 * BOTH conditions must be true:
 * 1. Data is older than 12 hours
 * 2. User is inactive OR logged out
 */
export function shouldClearStorage(key: string, isLogout: boolean = false): boolean {
  // Never clear permanent keys
  if (PERMANENT_KEYS.includes(key) || key === STORAGE_TIMESTAMPS_KEY || key === LAST_ACTIVITY_KEY) {
    return false;
  }

  // Check if this is a clearable store
  const isClearableStore = CLEARABLE_STORES.some(store => key.includes(store));
  if (!isClearableStore) {
    return false;
  }

  // Check condition 1: Data is older than 12 hours
  const age = getStorageAge(key);
  const isDataOld = age > DATA_AGE_THRESHOLD_MS;

  if (!isDataOld) {
    return false; // Data is fresh, don't clear it
  }

  // Check condition 2: User is inactive OR logging out
  if (isLogout) {
    return true; // User is logging out and data is old, clear it
  }

  // User is not logging out, check if they're inactive
  return !isUserActive();
}

/**
 * Cleans up old localStorage data
 * Only clears data that is BOTH:
 * 1. Older than 12 hours
 * 2. AND user is inactive or logging out
 * 
 * @param isLogout - True if this is being called during logout
 * @returns Object with cleanup statistics
 */
export function cleanupOldStorage(isLogout: boolean = false): {
  checkedCount: number;
  clearedCount: number;
  clearedKeys: string[];
  keptKeys: string[];
  reason: string;
} {
  if (typeof window === 'undefined') {
    return { checkedCount: 0, clearedCount: 0, clearedKeys: [], keptKeys: [], reason: 'SSR' };
  }

  const localKeys = Object.keys(localStorage);
  const timestamps = getStorageTimestamps();
  const allKeys = Array.from(new Set([...localKeys, ...Object.keys(timestamps)]));
  const clearedKeys: string[] = [];
  const keptKeys: string[] = [];
  let checkedCount = 0;

  const userActive = isUserActive();
  const reason = isLogout
    ? 'User logout'
    : (userActive ? 'User is active - keeping all data' : 'User inactive');

  // If user is active and not logging out, don't clear anything
  if (userActive && !isLogout) {
    console.log('👤 User is active - skipping storage cleanup');
    return {
      checkedCount: 0,
      clearedCount: 0,
      clearedKeys: [],
      keptKeys: allKeys,
      reason
    };
  }

  allKeys.forEach(key => {
    // Skip system keys
    if (PERMANENT_KEYS.includes(key) || key === STORAGE_TIMESTAMPS_KEY || key === LAST_ACTIVITY_KEY) {
      return;
    }

    // Check if this is a clearable store
    const isClearableStore = CLEARABLE_STORES.some(store => key.includes(store));
    if (!isClearableStore) {
      return; // Unknown store - keep it
    }

    checkedCount++;

    // Check if data is old enough to clear
    const timestamp = timestamps[key];
    const age = timestamp ? (Date.now() - timestamp) : Infinity;
    const isDataOld = age > DATA_AGE_THRESHOLD_MS;

    if (isDataOld) {
      try {
        localStorage.removeItem(key);
        idbStorage.removeItem(key).catch(() => {});
        delete timestamps[key];
        clearedKeys.push(key);
        const ageHours = Math.round(age / 1000 / 60 / 60 * 10) / 10;
        console.log(`🗑️ Cleared old storage: ${key} (age: ${ageHours} hours, reason: ${reason})`);
      } catch (error) {
        console.warn(`Failed to clear key ${key}:`, error);
      }
    } else {
      keptKeys.push(key);
    }
  });

  // Save updated timestamps
  saveStorageTimestamps(timestamps);

  if (clearedKeys.length > 0) {
    console.log(`✅ Storage cleanup complete: cleared ${clearedKeys.length}/${checkedCount} old keys (${reason})`);
  }

  return {
    checkedCount,
    clearedCount: clearedKeys.length,
    clearedKeys,
    keptKeys,
    reason
  };
}

/**
 * Call this on logout to clear old data
 */
export function cleanupOnLogout(): void {
  console.log('🚪 User logging out - checking for old data to clear...');
  cleanupOldStorage(true); // Pass true to indicate logout
}

/**
 * Initializes storage timestamps for existing data
 * Call this once to add timestamps to existing data that doesn't have them
 */
export function initializeStorageTimestamps(): void {
  if (typeof window === 'undefined') return;

  const allKeys = Object.keys(localStorage);
  const timestamps = getStorageTimestamps();
  let addedCount = 0;

  allKeys.forEach(key => {
    // Skip system keys
    if (PERMANENT_KEYS.includes(key) || key === STORAGE_TIMESTAMPS_KEY || key === LAST_ACTIVITY_KEY) {
      return;
    }

    // Check if this is a clearable store and doesn't have a timestamp
    const isClearableStore = CLEARABLE_STORES.some(store => key.includes(store));
    if (isClearableStore && !timestamps[key]) {
      // Initialize with current time (gives it a fresh 12 hours)
      timestamps[key] = Date.now();
      addedCount++;
    }
  });

  if (addedCount > 0) {
    saveStorageTimestamps(timestamps);
    console.log(`📝 Initialized timestamps for ${addedCount} existing storage keys`);
  }
}

/**
 * Full storage initialization and conditional cleanup
 * Call this on app startup
 */
export function initializeStorageWithExpiry(): void {
  if (typeof window === 'undefined') return;

  console.log('🔄 Initializing storage with expiry system...');

  // Update activity (user is opening the app)
  updateLastActivity();

  // Initialize timestamps for any existing data without timestamps
  initializeStorageTimestamps();

  // Try to clean up old data (will only work if user was inactive)
  const result = cleanupOldStorage(false);

  if (result.clearedCount > 0) {
    console.log(`🧹 Cleaned up ${result.clearedCount} old storage items`);
  } else if (result.reason.includes('active')) {
    console.log('✅ User is active - all data preserved');
  } else {
    console.log('✅ No old storage items to clear');
  }
}

/**
 * Creates a storage wrapper that automatically updates timestamps
 * Use this with Zustand persist for automatic timestamp tracking
 * Compatible with Zustand v4+ persist middleware
 */
import type { PersistStorage, StorageValue } from 'zustand/middleware';
import { toast } from 'sonner';

// =============================================
// INDEXED DB NATIVE WRAPPER
// =============================================
const DB_NAME = 'chartography-idb';
const STORE_NAME = 'keyval';
let dbPromise: Promise<IDBDatabase> | null = null;

function getDB(): Promise<IDBDatabase> {
  if (typeof window === 'undefined') return Promise.reject('SSR');
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore(STORE_NAME);
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => {
        dbPromise = null;
        reject(request.error);
      };
    });
  }
  return dbPromise;
}

export const idbStorage = {
  getItem: async (key: string): Promise<string | null> => {
    try {
      const db = await getDB();
      return new Promise((resolve, reject) => {
        const transaction = db.transaction(STORE_NAME, 'readonly');
        const store = transaction.objectStore(STORE_NAME);
        const request = store.get(key);
        request.onsuccess = () => {
          let result = request.result || null;
          // Migration from localStorage: if missing in IDB, check localStorage
          if (result === null) {
             const localData = localStorage.getItem(key);
             if (localData) {
               result = localData;
               // Migrate asynchronously to IDB so we don't have to read from localStorage next time
               idbStorage.setItem(key, localData).catch(() => {});
             }
          }
          resolve(result);
        };
        request.onerror = () => reject(request.error);
      });
    } catch {
      // Fallback to localStorage (e.g. Firefox private mode)
      return localStorage.getItem(key);
    }
  },
  setItem: async (key: string, value: string): Promise<void> => {
    try {
      const db = await getDB();
      return new Promise((resolve, reject) => {
        const transaction = db.transaction(STORE_NAME, 'readwrite');
        const store = transaction.objectStore(STORE_NAME);
        const request = store.put(value, key);
        request.onsuccess = () => resolve();
        request.onerror = () => reject(request.error);
      });
    } catch {
      // Fallback to localStorage
      try {
        localStorage.setItem(key, value);
      } catch (e) {
        console.error(`QuotaExceededError (IDB fallback): Failed to save to localStorage:`, e);
        throw e;
      }
    }
  },
  removeItem: async (key: string): Promise<void> => {
    try {
      const db = await getDB();
      return new Promise((resolve, reject) => {
        const transaction = db.transaction(STORE_NAME, 'readwrite');
        const store = transaction.objectStore(STORE_NAME);
        const request = store.delete(key);
        request.onsuccess = () => resolve();
        request.onerror = () => reject(request.error);
      });
    } catch {
      localStorage.removeItem(key);
    }
  }
};

interface PendingWriteEntry {
  value: StorageValue<any>;
  target: 'idb' | 'session';
  storageKey: string;
}

const pendingStorageWrites = new Map<string, PendingWriteEntry>();
const pendingStorageTimers = new Map<string, ReturnType<typeof setTimeout>>();
const lastPersistedSnapshot = new Map<string, { state: any; version: number | undefined }>();
let storageFlushListenersAttached = false;

function shallowEqualPersistedState(a: any, b: any): boolean {
  if (Object.is(a, b)) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;
  for (let i = 0; i < keysA.length; i++) {
    const k = keysA[i];
    if (!Object.prototype.hasOwnProperty.call(b, k) || !Object.is(a[k], b[k])) {
      return false;
    }
  }
  return true;
}

function isFormatBuilderPath(): boolean {
  return (
    typeof window !== 'undefined' &&
    (window.location.pathname.includes('/admin/templates') ||
      window.location.pathname.includes('/editor/custom-format'))
  );
}

function flushPendingStorageWrite(pendingKey: string): void {
  const timer = pendingStorageTimers.get(pendingKey);
  if (timer) {
    clearTimeout(timer);
    pendingStorageTimers.delete(pendingKey);
  }
  const entry = pendingStorageWrites.get(pendingKey);
  if (entry === undefined) return;
  pendingStorageWrites.delete(pendingKey);

  // Skip serialization and storage I/O if persisted slice references did not change
  const prev = lastPersistedSnapshot.get(pendingKey);
  if (prev && prev.version === entry.value.version && shallowEqualPersistedState(prev.state, entry.value.state)) {
    return;
  }

  let serialized: string;
  try {
    serialized = JSON.stringify(entry.value);
  } catch (err) {
    console.error('Failed to serialize Zustand persisted state:', err);
    return;
  }

  lastPersistedSnapshot.set(pendingKey, {
    state: entry.value.state,
    version: entry.value.version,
  });

  if (entry.target === 'session') {
    try {
      sessionStorage.setItem(entry.storageKey, serialized);
    } catch (error) {
      console.error('QuotaExceededError: Failed to save format draft to sessionStorage:', error);
      toast.error('Session storage limit reached! Please remove large images.');
    }
    return;
  }

  idbStorage.setItem(entry.storageKey, serialized).then(() => {
    updateStorageTimestamp(entry.storageKey);
  }).catch((error) => {
    console.error(`QuotaExceededError: Failed to save to IndexedDB:`, error);
    toast.error('Storage limit reached! Please remove large images to continue saving.');
  });
}

function ensureStorageFlushListeners(): void {
  if (storageFlushListenersAttached || typeof window === 'undefined') return;
  storageFlushListenersAttached = true;
  const flushAll = () => {
    for (const pendingKey of Array.from(pendingStorageWrites.keys())) {
      flushPendingStorageWrite(pendingKey);
    }
  };
  window.addEventListener('pagehide', flushAll);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushAll();
  });
}

export function createExpiringStorage<S = any>(baseName: string): PersistStorage<S> {
  if (typeof window === 'undefined') {
    return {
      getItem: () => null,
      setItem: () => { },
      removeItem: () => { },
    };
  }

  ensureStorageFlushListeners();

  return {
    getItem: async (_name: string): Promise<StorageValue<S> | null> => {
      const key = getUserStorageKey(baseName);
      const isFormatSession = baseName === 'decoration-store' && isFormatBuilderPath();
      const targetKey = isFormatSession ? `${key}-format-draft` : key;

      if (pendingStorageWrites.has(targetKey)) {
        return pendingStorageWrites.get(targetKey)!.value as StorageValue<S>;
      }

      const raw = isFormatSession
        ? sessionStorage.getItem(targetKey)
        : await idbStorage.getItem(targetKey);

      if (!raw) return null;
      try {
        const parsed = JSON.parse(raw) as StorageValue<S>;
        lastPersistedSnapshot.set(targetKey, {
          state: parsed?.state,
          version: parsed?.version,
        });
        return parsed;
      } catch (err) {
        console.warn(`Failed to parse stored state for ${targetKey}:`, err);
        return null;
      }
    },
    setItem: (_name: string, value: StorageValue<S>): void => {
      const key = getUserStorageKey(baseName);
      const isFormatSession = baseName === 'decoration-store' && isFormatBuilderPath();
      const targetKey = isFormatSession ? `${key}-format-draft` : key;
      const target: 'idb' | 'session' = isFormatSession ? 'session' : 'idb';
      const delayMs = isFormatSession ? 250 : 600;

      // Coalesce high-frequency writes BEFORE JSON.stringify; flushed after debounce or pagehide/hidden
      pendingStorageWrites.set(targetKey, { value, target, storageKey: targetKey });
      const existingTimer = pendingStorageTimers.get(targetKey);
      if (existingTimer) {
        clearTimeout(existingTimer);
      }
      const timer = setTimeout(() => {
        flushPendingStorageWrite(targetKey);
      }, delayMs);
      pendingStorageTimers.set(targetKey, timer);
    },
    removeItem: async (_name: string): Promise<void> => {
      const key = getUserStorageKey(baseName);
      const isFormatSession = baseName === 'decoration-store' && isFormatBuilderPath();
      const targetKey = isFormatSession ? `${key}-format-draft` : key;

      const existingTimer = pendingStorageTimers.get(targetKey);
      if (existingTimer) {
        clearTimeout(existingTimer);
        pendingStorageTimers.delete(targetKey);
      }
      pendingStorageWrites.delete(targetKey);
      lastPersistedSnapshot.delete(targetKey);

      if (isFormatSession) {
        sessionStorage.removeItem(targetKey);
        return;
      }

      await idbStorage.removeItem(targetKey);
      removeStorageTimestamp(targetKey);
    },
  };
}

/**
 * Gets remaining time before storage can be cleared
 * Note: Data will only be cleared if BOTH conditions met:
 * 1. Data is older than this remaining time
 * 2. AND user is inactive/logged out
 * 
 * @returns Remaining time until data becomes "clearable" (but won't be cleared if user is active)
 */
export function getStorageRemainingTime(key: string): number {
  // Check if permanent
  if (PERMANENT_KEYS.includes(key) || key === STORAGE_TIMESTAMPS_KEY || key === LAST_ACTIVITY_KEY) {
    return Infinity;
  }

  const isClearableStore = CLEARABLE_STORES.some(store => key.includes(store));
  if (!isClearableStore) {
    return Infinity;
  }

  const age = getStorageAge(key);
  const remaining = DATA_AGE_THRESHOLD_MS - age;
  return remaining > 0 ? remaining : 0;
}

/**
 * Gets storage expiry info for debugging/display
 */
export function getStorageExpiryInfo(): Array<{
  key: string;
  age: string;
  status: string;
  isPermanent: boolean;
  canBeClearedNow: boolean;
}> {
  if (typeof window === 'undefined') return [];

  const allKeys = Object.keys(localStorage);
  const userActive = isUserActive();
  const info: Array<{
    key: string;
    age: string;
    status: string;
    isPermanent: boolean;
    canBeClearedNow: boolean;
  }> = [];

  allKeys.forEach(key => {
    if (key === STORAGE_TIMESTAMPS_KEY || key === LAST_ACTIVITY_KEY) return;

    const isPermanent = PERMANENT_KEYS.includes(key);
    const isClearable = CLEARABLE_STORES.some(store => key.includes(store));

    if (!isPermanent && !isClearable) return; // Skip unknown keys

    const age = getStorageAge(key);
    const remaining = getStorageRemainingTime(key);
    const isDataOld = age > DATA_AGE_THRESHOLD_MS;
    const canBeClearedNow = !isPermanent && isDataOld && !userActive;

    const formatTime = (ms: number) => {
      if (ms === Infinity) return 'Never';
      if (ms <= 0) return '0m';
      const hours = Math.floor(ms / (1000 * 60 * 60));
      const minutes = Math.floor((ms % (1000 * 60 * 60)) / (1000 * 60));
      return hours > 0 ? `${hours}h ${minutes}m` : `${minutes}m`;
    };

    let status: string;
    if (isPermanent) {
      status = 'Permanent';
    } else if (!isDataOld) {
      status = `Fresh (${formatTime(remaining)} until clearable)`;
    } else if (userActive) {
      status = 'Old but protected (user active)';
    } else {
      status = 'Can be cleared (old + user inactive)';
    }

    info.push({
      key,
      age: formatTime(age),
      status,
      isPermanent,
      canBeClearedNow
    });
  });

  return info;
}



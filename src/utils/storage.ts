import { Order, SnackMenuItem } from '../types/order';
import { INITIAL_PRICELIST } from '../data/initialPricelist';
import { SAMPLE_ORDERS } from '../data/sampleOrders';

const ORDERS_KEY = 'rinsky_orders_v1';
const PRICELIST_KEY = 'rinsky_pricelist_v1';
const KITCHEN_CHECKS_KEY = 'rinsky_kitchen_checks_v1';
const DATA_ORIGIN_KEY = 'rinsky_data_origin_v1';
const DIRTY_ORDERS_KEY = 'rinsky_dirty_orders_v1';
const DELETED_ORDERS_KEY = 'rinsky_deleted_orders_v1';
const DIRTY_PRICELIST_KEY = 'rinsky_dirty_pricelist_v1';
const DIRTY_KITCHEN_KEY = 'rinsky_dirty_kitchen_v1';

function readStringArray(key: string): string[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function writeStringArray(key: string, arr: string[]): void {
  try {
    localStorage.setItem(key, JSON.stringify(Array.from(new Set(arr))));
  } catch {
    // ignore storage errors
  }
}

export function hasLocalUserData(): boolean {
  try {
    const origin = localStorage.getItem(DATA_ORIGIN_KEY);
    if (origin === 'sample') return false;
    return localStorage.getItem(ORDERS_KEY) !== null;
  } catch {
    return false;
  }
}

export function markUserDataOrigin(): void {
  try {
    localStorage.setItem(DATA_ORIGIN_KEY, 'user');
  } catch {
    // ignore
  }
}

export function markOrdersDirty(orderIds: string[]): void {
  if (orderIds.length === 0) return;
  markUserDataOrigin();
  const current = readStringArray(DIRTY_ORDERS_KEY);
  writeStringArray(DIRTY_ORDERS_KEY, [...current, ...orderIds]);
  // Remove from deleted list if re-added
  const deleted = readStringArray(DELETED_ORDERS_KEY).filter(id => !orderIds.includes(id));
  writeStringArray(DELETED_ORDERS_KEY, deleted);
}

export function markOrderDeleted(orderId: string): void {
  markUserDataOrigin();
  const deleted = readStringArray(DELETED_ORDERS_KEY);
  writeStringArray(DELETED_ORDERS_KEY, [...deleted, orderId]);
  const dirty = readStringArray(DIRTY_ORDERS_KEY).filter(id => id !== orderId);
  writeStringArray(DIRTY_ORDERS_KEY, dirty);
}

export function markPricelistDirty(): void {
  markUserDataOrigin();
  try {
    localStorage.setItem(DIRTY_PRICELIST_KEY, '1');
  } catch {
    // ignore
  }
}

export function markKitchenDateDirty(date: string): void {
  markUserDataOrigin();
  const current = readStringArray(DIRTY_KITCHEN_KEY);
  writeStringArray(DIRTY_KITCHEN_KEY, [...current, date]);
}

export function getSyncQueueState() {
  return {
    dirtyOrderIds: readStringArray(DIRTY_ORDERS_KEY),
    deletedOrderIds: readStringArray(DELETED_ORDERS_KEY),
    dirtyPricelist: localStorage.getItem(DIRTY_PRICELIST_KEY) === '1',
    dirtyKitchenDates: readStringArray(DIRTY_KITCHEN_KEY),
    hasLocalUserData: hasLocalUserData()
  };
}

export function clearSyncQueue(): void {
  try {
    localStorage.removeItem(DIRTY_ORDERS_KEY);
    localStorage.removeItem(DELETED_ORDERS_KEY);
    localStorage.removeItem(DIRTY_PRICELIST_KEY);
    localStorage.removeItem(DIRTY_KITCHEN_KEY);
  } catch {
    // ignore
  }
}

export function getStoredOrders(): Order[] {
  try {
    const raw = localStorage.getItem(ORDERS_KEY);
    if (!raw) {
      localStorage.setItem(ORDERS_KEY, JSON.stringify(SAMPLE_ORDERS));
      if (!localStorage.getItem(DATA_ORIGIN_KEY)) {
        localStorage.setItem(DATA_ORIGIN_KEY, 'sample');
      }
      return SAMPLE_ORDERS;
    }
    if (!localStorage.getItem(DATA_ORIGIN_KEY)) {
      localStorage.setItem(DATA_ORIGIN_KEY, 'user');
    }
    return JSON.parse(raw);
  } catch (err) {
    console.error('Failed to load orders from localStorage:', err);
    return SAMPLE_ORDERS;
  }
}

export function saveStoredOrders(orders: Order[]): void {
  try {
    localStorage.setItem(ORDERS_KEY, JSON.stringify(orders));
    markUserDataOrigin();
  } catch (err) {
    console.error('Failed to save orders to localStorage:', err);
  }
}

export function getStoredPricelist(): SnackMenuItem[] {
  try {
    const raw = localStorage.getItem(PRICELIST_KEY);
    if (!raw) {
      localStorage.setItem(PRICELIST_KEY, JSON.stringify(INITIAL_PRICELIST));
      return INITIAL_PRICELIST;
    }
    return JSON.parse(raw);
  } catch (err) {
    console.error('Failed to load pricelist from localStorage:', err);
    return INITIAL_PRICELIST;
  }
}

export function saveStoredPricelist(list: SnackMenuItem[]): void {
  try {
    localStorage.setItem(PRICELIST_KEY, JSON.stringify(list));
    markUserDataOrigin();
  } catch (err) {
    console.error('Failed to save pricelist to localStorage:', err);
  }
}

export function getStoredKitchenChecks(date: string): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(`${KITCHEN_CHECKS_KEY}_${date}`);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function saveStoredKitchenChecks(date: string, checks: Record<string, boolean>): void {
  try {
    localStorage.setItem(`${KITCHEN_CHECKS_KEY}_${date}`, JSON.stringify(checks));
    markKitchenDateDirty(date);
  } catch (err) {
    console.error('Failed to save kitchen checks:', err);
  }
}

export function getAllKitchenChecksMap(): Record<string, Record<string, boolean>> {
  const result: Record<string, Record<string, boolean>> = {};
  const prefix = `${KITCHEN_CHECKS_KEY}_`;
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith(prefix)) {
        const dateKey = key.slice(prefix.length);
        const raw = localStorage.getItem(key);
        if (raw) {
          result[dateKey] = JSON.parse(raw);
        }
      }
    }
  } catch {
    // ignore
  }
  return result;
}

export function applyCloudKitchenChecks(
  kitchenChecks: Record<string, Record<string, boolean>>
): void {
  try {
    for (const [dateKey, checks] of Object.entries(kitchenChecks)) {
      localStorage.setItem(`${KITCHEN_CHECKS_KEY}_${dateKey}`, JSON.stringify(checks));
    }
  } catch (err) {
    console.error('Failed to apply cloud kitchen checks:', err);
  }
}

export function resetAllData(): void {
  localStorage.setItem(ORDERS_KEY, JSON.stringify(SAMPLE_ORDERS));
  localStorage.setItem(PRICELIST_KEY, JSON.stringify(INITIAL_PRICELIST));
  localStorage.setItem(DATA_ORIGIN_KEY, 'sample');
  clearSyncQueue();
}

export interface BackupPayload {
  version: number;
  exportedAt: string;
  orders: Order[];
  pricelist: SnackMenuItem[];
  kitchenChecks: Record<string, Record<string, boolean>>;
}

export function createBackupPayload(orders: Order[], pricelist: SnackMenuItem[]): BackupPayload {
  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    orders,
    pricelist,
    kitchenChecks: getAllKitchenChecksMap()
  };
}

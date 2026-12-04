import { Capacitor } from '@capacitor/core';
import { Order, SnackMenuItem } from '../types/order';
import {
  applyCloudKitchenChecks,
  clearSyncQueue,
  getAllKitchenChecksMap,
  getSyncQueueState,
  markUserDataOrigin,
  saveStoredOrders,
  saveStoredPricelist
} from './storage';

export type CloudSyncStatus = 'idle' | 'syncing' | 'synced' | 'unconfigured' | 'offline' | 'error';

export interface CloudSyncResult {
  status: CloudSyncStatus;
  orders?: Order[];
  pricelist?: SnackMenuItem[];
  syncedAt?: string;
  message?: string;
}

const PROD_SYNC_URL = 'https://rinsky.vercel.app/api/sync';

function getSyncEndpoint(): string {
  if (Capacitor.isNativePlatform()) {
    return PROD_SYNC_URL;
  }
  return '/api/sync';
}

export async function syncWithCloud(
  localOrders: Order[],
  localPricelist: SnackMenuItem[]
): Promise<CloudSyncResult> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { status: 'offline', message: 'Tidak ada koneksi internet (mode offline)' };
  }

  const queue = getSyncQueueState();
  const endpoint = getSyncEndpoint();

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        orders: localOrders,
        dirtyOrderIds: queue.dirtyOrderIds,
        deletedOrderIds: queue.deletedOrderIds,
        pricelist: localPricelist,
        dirtyPricelist: queue.dirtyPricelist,
        kitchenChecks: getAllKitchenChecksMap(),
        dirtyKitchenDates: queue.dirtyKitchenDates,
        hasLocalUserData: queue.hasLocalUserData
      })
    });

    if (!response.ok) {
      return {
        status: 'error',
        message: `Server sync error (${response.status})`
      };
    }

    const contentType = response.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      return {
        status: 'unconfigured',
        message: 'Endpoint API belum aktif di server ini'
      };
    }

    const data = (await response.json()) as {
      configured?: boolean;
      orders?: Order[];
      pricelist?: SnackMenuItem[];
      kitchenChecks?: Record<string, Record<string, boolean>>;
      syncedAt?: string;
      message?: string;
      error?: string;
    };

    if (!data.configured) {
      return {
        status: 'unconfigured',
        message: data.message || 'Database cloud belum terhubung di Vercel'
      };
    }

    const syncedOrders = Array.isArray(data.orders) ? data.orders : localOrders;
    const syncedPricelist =
      Array.isArray(data.pricelist) && data.pricelist.length > 0 ? data.pricelist : localPricelist;

    saveStoredOrders(syncedOrders);
    saveStoredPricelist(syncedPricelist);
    if (data.kitchenChecks) {
      applyCloudKitchenChecks(data.kitchenChecks);
    }
    markUserDataOrigin();
    clearSyncQueue();

    return {
      status: 'synced',
      orders: syncedOrders,
      pricelist: syncedPricelist,
      syncedAt: data.syncedAt || new Date().toISOString()
    };
  } catch (err) {
    return {
      status: typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'error',
      message: err instanceof Error ? err.message : 'Gagal terhubung ke server'
    };
  }
}

import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { Order } from '../types/order';
import { parseLocalDate } from './date';

export interface ReminderSettings {
  enabled: boolean;
  leadMinutes: number; // default 60 (1 hour before)
}

export interface ScheduledReminderPreview {
  orderId: string;
  customerName: string;
  orderDate: string;
  deliveryTime: string;
  reminderAt: Date;
}

const REMINDER_SETTINGS_KEY = 'rinsky_reminder_settings_v1';
const WEB_NOTIFIED_KEY = 'rinsky_web_notified_v1';
const ANDROID_CHANNEL_ID = 'rinsky_delivery_reminders';

export function playReminderChime(): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    // Two-tone pleasant alert chime (C6 -> E6 -> G6)
    const notes = [
      { freq: 1046.5, start: 0, duration: 0.16 },
      { freq: 1318.5, start: 0.16, duration: 0.16 },
      { freq: 1568.0, start: 0.32, duration: 0.28 }
    ];

    for (const n of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(n.freq, now + n.start);
      gain.gain.setValueAtTime(0.001, now + n.start);
      gain.gain.exponentialRampToValueAtTime(0.25, now + n.start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + n.start + n.duration);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + n.start);
      osc.stop(now + n.start + n.duration + 0.02);
    }

    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 1000);
  } catch {
    // Ignore audio context errors if blocked
  }
}

async function showWebNotification(title: string, body: string): Promise<boolean> {
  if (typeof window === 'undefined' || !('Notification' in window)) return false;
  if (Notification.permission !== 'granted') return false;

  // On Android Chrome / PWA, `new Notification()` throws Illegal constructor;
  // ServiceWorkerRegistration.showNotification() works across both mobile & desktop.
  if ('serviceWorker' in navigator) {
    try {
      const reg = await navigator.serviceWorker.ready;
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, {
          body,
          icon: '/icon-192.png',
          badge: '/icon-192.png',
          tag: 'rinsky-reminder',
          requireInteraction: false
        });
        return true;
      }
    } catch {
      // Fall through to standard Notification constructor
    }
  }

  try {
    new Notification(title, { body, icon: '/icon-192.png' });
    return true;
  } catch {
    return false;
  }
}

export function getReminderSettings(): ReminderSettings {
  try {
    const raw = localStorage.getItem(REMINDER_SETTINGS_KEY);
    if (!raw) {
      return { enabled: false, leadMinutes: 60 };
    }
    const parsed = JSON.parse(raw);
    return {
      enabled: Boolean(parsed.enabled),
      leadMinutes: typeof parsed.leadMinutes === 'number' && parsed.leadMinutes > 0 ? parsed.leadMinutes : 60
    };
  } catch {
    return { enabled: false, leadMinutes: 60 };
  }
}

export function saveReminderSettings(settings: ReminderSettings): void {
  try {
    localStorage.setItem(REMINDER_SETTINGS_KEY, JSON.stringify(settings));
  } catch (err) {
    console.error('Failed to save reminder settings:', err);
  }
}

export function isNativeAndroid(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

function hashOrderIdToInt(orderId: string): number {
  let hash = 0;
  for (let i = 0; i < orderId.length; i++) {
    hash = (hash * 31 + orderId.charCodeAt(i)) | 0;
  }
  const positive = Math.abs(hash);
  return (positive % 2000000000) + 1000;
}

export function computeReminderDate(
  orderDate: string,
  deliveryTime: string,
  leadMinutes: number
): Date | null {
  const dateObj = parseLocalDate(orderDate);
  if (!dateObj) return null;

  const parts = deliveryTime.split(':');
  const hours = parseInt(parts[0] || '6', 10);
  const minutes = parseInt(parts[1] || '0', 10);
  if (isNaN(hours) || isNaN(minutes)) return null;

  const deliveryDateTime = new Date(
    dateObj.getFullYear(),
    dateObj.getMonth(),
    dateObj.getDate(),
    hours,
    minutes,
    0,
    0
  );

  return new Date(deliveryDateTime.getTime() - leadMinutes * 60 * 1000);
}

export function getUpcomingReminders(
  orders: Order[],
  leadMinutes: number,
  nowMs = Date.now()
): ScheduledReminderPreview[] {
  const result: ScheduledReminderPreview[] = [];

  for (const ord of orders) {
    if (ord.orderStatus === 'CANCELLED' || ord.orderStatus === 'COMPLETED') {
      continue;
    }
    const reminderAt = computeReminderDate(ord.orderDate, ord.deliveryTime, leadMinutes);
    if (!reminderAt || reminderAt.getTime() <= nowMs) {
      continue;
    }
    result.push({
      orderId: ord.id,
      customerName: ord.customerName,
      orderDate: ord.orderDate,
      deliveryTime: ord.deliveryTime,
      reminderAt
    });
  }

  return result.sort((a, b) => a.reminderAt.getTime() - b.reminderAt.getTime());
}

function formatLeadLabel(leadMinutes: number): string {
  if (leadMinutes === 60) return '1 jam lagi';
  if (leadMinutes === 120) return '2 jam lagi';
  return `${leadMinutes} menit lagi`;
}

function buildItemsPreview(order: Order): string {
  if (!order.items || order.items.length === 0) return 'Lihat detail pesanan';
  const top = order.items.slice(0, 3).map(it => `${it.qty}x ${it.name}`);
  const extra = order.items.length > 3 ? ` +${order.items.length - 3} lainnya` : '';
  return top.join(', ') + extra;
}

async function ensureAndroidChannel(): Promise<void> {
  if (!isNativeAndroid()) return;
  try {
    await LocalNotifications.createChannel({
      id: ANDROID_CHANNEL_ID,
      name: 'Pengingat Jam Kirim Rinsky',
      description: 'Notifikasi pengingat jadwal pengiriman kue',
      importance: 5,
      visibility: 1,
      lights: true,
      vibration: true
    });
  } catch (err) {
    console.error('Failed to create notification channel:', err);
  }
}

export async function checkExactAlarmGranted(): Promise<boolean> {
  if (!isNativeAndroid()) return true;
  try {
    const res = await LocalNotifications.checkExactNotificationSetting();
    return res.exact_alarm === 'granted';
  } catch {
    return true;
  }
}

export async function openExactAlarmSettings(): Promise<boolean> {
  if (!isNativeAndroid()) return true;
  try {
    const res = await LocalNotifications.changeExactNotificationSetting();
    return res.exact_alarm === 'granted';
  } catch {
    return false;
  }
}

export async function requestReminderPermission(): Promise<'granted' | 'denied'> {
  if (Capacitor.isNativePlatform()) {
    try {
      const current = await LocalNotifications.checkPermissions();
      if (current.display === 'granted') {
        await ensureAndroidChannel();
        return 'granted';
      }
      const res = await LocalNotifications.requestPermissions();
      if (res.display === 'granted') {
        await ensureAndroidChannel();
        return 'granted';
      }
      return 'denied';
    } catch (err) {
      console.error('Native permission error:', err);
      return 'denied';
    }
  }

  if (typeof window !== 'undefined' && 'Notification' in window) {
    if (Notification.permission === 'granted') return 'granted';
    if (Notification.permission === 'denied') return 'denied';
    const result = await Notification.requestPermission();
    return result === 'granted' ? 'granted' : 'denied';
  }

  return 'denied';
}

export async function syncNativeOrderReminders(
  orders: Order[],
  settings: ReminderSettings
): Promise<number> {
  if (!Capacitor.isNativePlatform()) {
    return 0;
  }

  try {
    const pending = await LocalNotifications.getPending();
    if (pending.notifications.length > 0) {
      await LocalNotifications.cancel({
        notifications: pending.notifications.map(n => ({ id: n.id }))
      });
    }

    if (!settings.enabled) {
      return 0;
    }

    const perm = await LocalNotifications.checkPermissions();
    if (perm.display !== 'granted') {
      return 0;
    }

    await ensureAndroidChannel();

    const nowMs = Date.now();
    const upcoming = getUpcomingReminders(orders, settings.leadMinutes, nowMs);
    if (upcoming.length === 0) {
      return 0;
    }

    const orderMap = new Map(orders.map(o => [o.id, o]));
    const leadLabel = formatLeadLabel(settings.leadMinutes);

    const notifications = upcoming
      .map(item => {
        const order = orderMap.get(item.orderId);
        if (!order) return null;
        return {
          id: hashOrderIdToInt(order.id),
          title: `⏰ Kirim ${leadLabel}: ${order.customerName} (${order.deliveryTime})`,
          body: `📍 ${order.location || '-'} • ${buildItemsPreview(order)}`,
          schedule: {
            at: item.reminderAt,
            allowWhileIdle: true
          },
          channelId: ANDROID_CHANNEL_ID,
          extra: {
            orderId: order.id,
            orderDate: order.orderDate
          }
        };
      })
      .filter((n): n is NonNullable<typeof n> => n !== null);

    if (notifications.length > 0) {
      await LocalNotifications.schedule({ notifications });
    }

    return notifications.length;
  } catch (err) {
    console.error('Failed to sync native reminders:', err);
    return 0;
  }
}

export async function sendTestReminder(
  leadMinutes: number
): Promise<{ ok: boolean; exactWarning?: boolean; reason?: string }> {
  const perm = await requestReminderPermission();
  if (perm !== 'granted') {
    return { ok: false, reason: 'permission_denied' };
  }

  const leadLabel = formatLeadLabel(leadMinutes);
  const title = `⏰ Tes Pengingat (${leadLabel})`;
  const body = 'Notifikasi Rinsky aktif! Pengingat akan berbunyi sebelum jam kirim.';

  if (Capacitor.isNativePlatform()) {
    await ensureAndroidChannel();
    const exactGranted = await checkExactAlarmGranted();
    const triggerAt = new Date(Date.now() + 5000);
    const result = await LocalNotifications.schedule({
      notifications: [
        {
          id: 999,
          title,
          body,
          schedule: {
            at: triggerAt,
            allowWhileIdle: true
          },
          channelId: ANDROID_CHANNEL_ID
        }
      ]
    });
    const hasExactWarning = !exactGranted || Boolean(result.warning);
    return { ok: true, exactWarning: hasExactWarning };
  }

  playReminderChime();
  const shown = await showWebNotification(title, body);
  if (!shown) {
    return { ok: false, reason: 'web_notification_unavailable' };
  }
  return { ok: true };
}

function getWebNotifiedSet(): Set<string> {
  try {
    const raw = localStorage.getItem(WEB_NOTIFIED_KEY);
    return raw ? new Set(JSON.parse(raw)) : new Set();
  } catch {
    return new Set();
  }
}

function saveWebNotifiedSet(set: Set<string>): void {
  try {
    const arr = Array.from(set).slice(-100);
    localStorage.setItem(WEB_NOTIFIED_KEY, JSON.stringify(arr));
  } catch {
    // ignore storage errors
  }
}

export function checkAndFireWebReminders(orders: Order[], settings: ReminderSettings): void {
  if (Capacitor.isNativePlatform() || !settings.enabled) return;
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;

  const nowMs = Date.now();
  const notified = getWebNotifiedSet();
  let changed = false;

  for (const ord of orders) {
    if (ord.orderStatus === 'CANCELLED' || ord.orderStatus === 'COMPLETED') continue;

    const reminderAt = computeReminderDate(ord.orderDate, ord.deliveryTime, settings.leadMinutes);
    const deliveryAt = computeReminderDate(ord.orderDate, ord.deliveryTime, 0);
    if (!reminderAt || !deliveryAt) continue;

    const key = `${ord.id}_${ord.orderDate}_${ord.deliveryTime}_${settings.leadMinutes}`;
    if (nowMs >= reminderAt.getTime() && nowMs <= deliveryAt.getTime() && !notified.has(key)) {
      const leadLabel = formatLeadLabel(settings.leadMinutes);
      playReminderChime();
      void showWebNotification(
        `⏰ Kirim ${leadLabel}: ${ord.customerName} (${ord.deliveryTime})`,
        `📍 ${ord.location || '-'} • ${buildItemsPreview(ord)}`
      );
      notified.add(key);
      changed = true;
    }
  }

  if (changed) {
    saveWebNotifiedSet(notified);
  }
}

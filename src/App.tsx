import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import {
  Order,
  SnackMenuItem,
  OrderStatus,
  PaymentStatus
} from './types/order';
import {
  BackupPayload,
  applyCloudKitchenChecks,
  getStoredOrders,
  saveStoredOrders,
  getStoredPricelist,
  saveStoredPricelist,
  markOrdersDirty,
  markOrderDeleted,
  markPricelistDirty,
  resetAllData
} from './utils/storage';
import { CloudSyncStatus, syncWithCloud } from './utils/sync';
import { Navbar } from './components/Navbar';
import { DateSelector } from './components/DateSelector';
import { OrderCard } from './components/OrderCard';
import { KitchenView } from './components/KitchenView';
import { SmartPasteModal } from './components/SmartPasteModal';
import { NewOrderModal } from './components/NewOrderModal';
import { MenuPriceView } from './components/MenuPriceView';
import { InvoiceModal } from './components/InvoiceModal';
import { ReminderModal } from './components/ReminderModal';
import { SyncModal } from './components/SyncModal';
import { BellRing, CalendarClock, Plus, Sparkles, ChefHat, VolumeX } from 'lucide-react';
import { formatDateIndo } from './utils/whatsapp';
import { getTodayDateStr } from './utils/date';
import {
  ActiveAlarmState,
  ReminderSettings,
  getReminderSettings,
  saveReminderSettings,
  syncNativeOrderReminders,
  checkAndFireWebReminders,
  subscribeAlarmState,
  stopReminderAlarm
} from './utils/notifications';

function getInitialSelectedDate(ordersList: Order[]): string {
  const today = getTodayDateStr();
  if (ordersList.some(o => o.orderDate === today)) return today;
  if (ordersList.length > 0) {
    const sortedDates = Array.from(new Set(ordersList.map(o => o.orderDate))).sort();
    const upcoming = sortedDates.find(d => d >= today);
    return upcoming || sortedDates[0];
  }
  return today;
}

export const App: React.FC = () => {
  const [orders, setOrders] = useState<Order[]>(() => getStoredOrders());
  const [pricelist, setPricelist] = useState<SnackMenuItem[]>(() => getStoredPricelist());
  const [selectedDate, setSelectedDate] = useState<string>(() =>
    getInitialSelectedDate(getStoredOrders())
  );
  const [activeTab, setActiveTab] = useState<'orders' | 'kitchen' | 'paste' | 'menu'>('orders');

  // Modals & Reminder Settings
  const [isNewOrderOpen, setIsNewOrderOpen] = useState(false);
  const [editingOrder, setEditingOrder] = useState<Order | null>(null);
  const [isSmartPasteOpen, setIsSmartPasteOpen] = useState(false);
  const [invoiceOrder, setInvoiceOrder] = useState<Order | null>(null);
  const [isReminderOpen, setIsReminderOpen] = useState(false);
  const [isSyncOpen, setIsSyncOpen] = useState(false);
  const [syncStatus, setSyncStatus] = useState<CloudSyncStatus>('idle');
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [kitchenSyncVersion, setKitchenSyncVersion] = useState(0);
  const [reminderSettings, setReminderSettings] = useState<ReminderSettings>(() =>
    getReminderSettings()
  );
  const [alarmState, setAlarmState] = useState<ActiveAlarmState>({ active: false, label: '' });

  const ordersRef = useRef(orders);
  const pricelistRef = useRef(pricelist);
  const syncTimerRef = useRef<number | null>(null);

  useEffect(() => {
    ordersRef.current = orders;
  }, [orders]);

  useEffect(() => {
    pricelistRef.current = pricelist;
  }, [pricelist]);

  const performCloudSync = useCallback(async () => {
    setSyncStatus('syncing');
    const result = await syncWithCloud(ordersRef.current, pricelistRef.current);
    setSyncStatus(result.status);
    setSyncMessage(result.message || null);

    if (result.status === 'synced') {
      if (result.orders) {
        setOrders(result.orders);
        ordersRef.current = result.orders;
      }
      if (result.pricelist) {
        setPricelist(result.pricelist);
        pricelistRef.current = result.pricelist;
      }
      if (result.syncedAt) {
        setLastSyncedAt(result.syncedAt);
      }
      setKitchenSyncVersion(v => v + 1);
    }
  }, []);

  const scheduleCloudSync = useCallback(() => {
    if (syncTimerRef.current !== null) {
      window.clearTimeout(syncTimerRef.current);
    }
    syncTimerRef.current = window.setTimeout(() => {
      syncTimerRef.current = null;
      void performCloudSync();
    }, 350);
  }, [performCloudSync]);

  // Initial sync, online recovery, and background 15s polling for multi-device updates
  useEffect(() => {
    const initTimer = window.setTimeout(() => {
      void performCloudSync();
    }, 0);

    const handleOnline = () => {
      void performCloudSync();
    };
    window.addEventListener('online', handleOnline);

    const pollId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void performCloudSync();
      }
    }, 15000);

    return () => {
      window.clearTimeout(initTimer);
      window.removeEventListener('online', handleOnline);
      window.clearInterval(pollId);
    };
  }, [performCloudSync]);

  useEffect(() => {
    return subscribeAlarmState(setAlarmState);
  }, []);

  // Sync native Android local notifications and web reminder check
  useEffect(() => {
    void syncNativeOrderReminders(orders, reminderSettings);

    if (!reminderSettings.enabled || Capacitor.isNativePlatform()) {
      return;
    }

    checkAndFireWebReminders(orders, reminderSettings);
    const intervalId = window.setInterval(() => {
      checkAndFireWebReminders(orders, reminderSettings);
    }, 30000);

    return () => window.clearInterval(intervalId);
  }, [orders, reminderSettings]);

  // Navigate to order date when tapping a native Android notification
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;

    const listenerPromise = LocalNotifications.addListener(
      'localNotificationActionPerformed',
      action => {
        stopReminderAlarm();
        if (action.actionId === 'STOP_ALARM') {
          return;
        }
        const orderDate = action.notification?.extra?.orderDate as string | undefined;
        if (orderDate) {
          setSelectedDate(orderDate);
          setActiveTab('orders');
        }
      }
    );

    return () => {
      void listenerPromise.then(handle => handle.remove());
    };
  }, []);

  const handleUpdateReminderSettings = (next: ReminderSettings) => {
    setReminderSettings(next);
    saveReminderSettings(next);
  };

  // Update storage whenever orders change
  const handleUpdateOrders = (newOrders: Order[]) => {
    setOrders(newOrders);
    ordersRef.current = newOrders;
    saveStoredOrders(newOrders);
    scheduleCloudSync();
  };

  const handleUpdatePricelist = (newList: SnackMenuItem[]) => {
    setPricelist(newList);
    pricelistRef.current = newList;
    saveStoredPricelist(newList);
    markPricelistDirty();
    scheduleCloudSync();
  };

  const handleSaveOrder = (order: Order) => {
    const stampedOrder: Order = { ...order, updatedAt: new Date().toISOString() };
    const existingIdx = orders.findIndex(o => o.id === stampedOrder.id);
    let updated: Order[];
    if (existingIdx >= 0) {
      updated = [...orders];
      updated[existingIdx] = stampedOrder;
    } else {
      updated = [stampedOrder, ...orders];
    }
    markOrdersDirty([stampedOrder.id]);
    handleUpdateOrders(updated);
    if (invoiceOrder?.id === stampedOrder.id) {
      setInvoiceOrder(stampedOrder);
    }
    setSelectedDate(stampedOrder.orderDate);
  };

  const handleDeleteOrder = (orderId: string) => {
    if (window.confirm('Yakin ingin menghapus pesanan ini?')) {
      markOrderDeleted(orderId);
      const updated = orders.filter(o => o.id !== orderId);
      handleUpdateOrders(updated);
      if (invoiceOrder?.id === orderId) {
        setInvoiceOrder(null);
      }
    }
  };

  const handleUpdateStatus = (orderId: string, status: OrderStatus) => {
    const nowIso = new Date().toISOString();
    const updated = orders.map(o =>
      o.id === orderId ? { ...o, orderStatus: status, updatedAt: nowIso } : o
    );
    markOrdersDirty([orderId]);
    handleUpdateOrders(updated);
    if (invoiceOrder?.id === orderId) {
      setInvoiceOrder(updated.find(o => o.id === orderId) || null);
    }
  };

  const handleUpdatePayment = (orderId: string, payment: PaymentStatus) => {
    const nowIso = new Date().toISOString();
    const updated = orders.map(o => {
      if (o.id === orderId) {
        return {
          ...o,
          paymentStatus: payment,
          paidAmount:
            payment === 'PAID'
              ? o.totalPrice
              : payment === 'UNPAID'
              ? 0
              : Math.min(o.totalPrice, Math.max(0, o.paidAmount || 0)),
          paymentMethod: payment === 'UNPAID' ? undefined : o.paymentMethod,
          paidAt: payment === 'PAID' ? o.paidAt || nowIso : undefined,
          updatedAt: nowIso
        };
      }
      return o;
    });
    markOrdersDirty([orderId]);
    handleUpdateOrders(updated);
    if (invoiceOrder?.id === orderId) {
      setInvoiceOrder(updated.find(o => o.id === orderId) || null);
    }
  };

  const handleDetailedPaymentUpdate = (
    orderId: string,
    status: PaymentStatus,
    paidAmount?: number,
    paymentMethod?: string
  ) => {
    const nowIso = new Date().toISOString();
    const updated = orders.map(o => {
      if (o.id === orderId) {
        return {
          ...o,
          paymentStatus: status,
          paidAmount:
            status === 'PAID'
              ? o.totalPrice
              : status === 'UNPAID'
              ? 0
              : Math.min(o.totalPrice, Math.max(0, paidAmount || 0)),
          paymentMethod: status === 'UNPAID' ? undefined : paymentMethod,
          paidAt: status === 'PAID' ? o.paidAt || nowIso : undefined,
          updatedAt: nowIso
        };
      }
      return o;
    });
    markOrdersDirty([orderId]);
    handleUpdateOrders(updated);
    if (invoiceOrder?.id === orderId) {
      setInvoiceOrder(updated.find(o => o.id === orderId) || null);
    }
  };

  const handleImportOrders = (newOrders: Order[]) => {
    const nowIso = new Date().toISOString();
    const stamped = newOrders.map(o => ({ ...o, updatedAt: nowIso }));
    markOrdersDirty(stamped.map(o => o.id));
    const updated = [...stamped, ...orders];
    handleUpdateOrders(updated);
    if (stamped.length > 0) {
      setSelectedDate(stamped[0].orderDate);
      setActiveTab('orders');
    }
  };

  const handleRestoreBackup = (payload: BackupPayload) => {
    const nowIso = new Date().toISOString();
    const restoredOrders = payload.orders.map(o => ({ ...o, updatedAt: nowIso }));
    markOrdersDirty(restoredOrders.map(o => o.id));
    markPricelistDirty();
    applyCloudKitchenChecks(payload.kitchenChecks || {});
    setPricelist(payload.pricelist);
    pricelistRef.current = payload.pricelist;
    saveStoredPricelist(payload.pricelist);
    handleUpdateOrders(restoredOrders);
    setKitchenSyncVersion(v => v + 1);
    if (restoredOrders.length > 0) {
      setSelectedDate(restoredOrders[0].orderDate);
    }
  };

  const handleResetData = () => {
    if (window.confirm('Reset semua data ke contoh awal 24 & 25 November?')) {
      resetAllData();
      setOrders(getStoredOrders());
      setPricelist(getStoredPricelist());
      setInvoiceOrder(null);
      setSelectedDate('2026-11-24');
    }
  };

  // Filter orders for the selected date, sorted by active first then delivery time
  const dayOrders = orders
    .filter(o => o.orderDate === selectedDate)
    .sort((a, b) => {
      const aCancelled = a.orderStatus === 'CANCELLED' ? 1 : 0;
      const bCancelled = b.orderStatus === 'CANCELLED' ? 1 : 0;
      if (aCancelled !== bCancelled) return aCancelled - bCancelled;
      return a.deliveryTime.localeCompare(b.deliveryTime);
    });

  const activeDayOrders = dayOrders.filter(o => o.orderStatus !== 'CANCELLED');
  const cancelledDayCount = dayOrders.length - activeDayOrders.length;
  const availableDates = Array.from(new Set(orders.map(o => o.orderDate)));

  return (
    <div className="min-h-screen bg-slate-100 flex justify-center print:min-h-0 print:bg-white print:block">
      {/* Mobile Screen Shell */}
      <div className="w-full max-w-md bg-slate-50 min-h-screen flex flex-col shadow-xl relative border-x border-slate-200 print:max-w-none print:min-h-0 print:bg-white print:shadow-none print:border-none print:block">
        {/* Top Navbar */}
        <Navbar
          activeTab={activeTab}
          setActiveTab={setActiveTab}
          onOpenNewOrder={() => {
            setEditingOrder(null);
            setIsNewOrderOpen(true);
          }}
          onOpenSmartPaste={() => setIsSmartPasteOpen(true)}
          onOpenReminders={() => setIsReminderOpen(true)}
          remindersEnabled={reminderSettings.enabled}
          onOpenSync={() => setIsSyncOpen(true)}
          syncStatus={syncStatus}
          onResetData={handleResetData}
          ordersCount={activeDayOrders.length}
        />

        {/* Date Selector bar (visible on 'orders' and 'kitchen' tabs) */}
        {(activeTab === 'orders' || activeTab === 'kitchen') && (
          <DateSelector
            selectedDate={selectedDate}
            onSelectDate={setSelectedDate}
            availableDates={availableDates}
          />
        )}

        {/* Active 15s Alarm Banner with Manual Stop */}
        {alarmState.active && (
          <div className="mx-4 mt-3 bg-rose-600 text-white rounded-xl px-3.5 py-2.5 shadow-md flex items-center justify-between gap-2 animate-pulse print:hidden">
            <div className="flex items-center gap-2 min-w-0">
              <BellRing className="w-4 h-4 shrink-0" />
              <span className="text-xs font-bold truncate">{alarmState.label}</span>
            </div>
            <button
              type="button"
              onClick={stopReminderAlarm}
              className="flex items-center gap-1 bg-white text-rose-700 hover:bg-rose-50 px-2.5 py-1 rounded-lg text-xs font-extrabold shrink-0 active:scale-95"
            >
              <VolumeX className="w-3.5 h-3.5" />
              <span>Matikan</span>
            </button>
          </div>
        )}

        {/* Main Body */}
        <main className="flex-1 p-4 pb-24 overflow-y-auto print:hidden">
          {/* TAB 1: ORDERS TIMELINE */}
          {activeTab === 'orders' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="font-bold text-slate-900 text-sm">Jadwal Pengiriman</h2>
                  <p className="text-[11px] text-slate-500">
                    {activeDayOrders.length} pesanan aktif
                    {cancelledDayCount > 0 ? ` (${cancelledDayCount} dibatalkan)` : ''} pada{' '}
                    {formatDateIndo(selectedDate)}
                  </p>
                </div>

                <button
                  onClick={() => setActiveTab('kitchen')}
                  className="flex items-center gap-1 text-xs text-amber-700 bg-amber-50 hover:bg-amber-100 border border-amber-200 px-2.5 py-1 rounded-lg font-semibold active:scale-95 transition-all"
                >
                  <ChefHat className="w-3.5 h-3.5 text-amber-600" />
                  <span>Lihat Rekap Dapur</span>
                </button>
              </div>

              {dayOrders.length === 0 ? (
                <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-8 text-center text-slate-400 mt-2">
                  <CalendarClock className="w-10 h-10 mx-auto mb-2 opacity-40 text-slate-400" />
                  <p className="text-sm font-semibold text-slate-600">Tidak ada jadwal pesanan</p>
                  <p className="text-xs text-slate-400 mt-1 mb-4">
                    Belum ada pesanan untuk tanggal ini
                  </p>
                  <div className="flex items-center justify-center gap-2">
                    <button
                      onClick={() => setIsSmartPasteOpen(true)}
                      className="inline-flex items-center gap-1.5 bg-amber-50 text-amber-700 border border-amber-200 px-3 py-1.5 rounded-xl text-xs font-bold"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Paste WA</span>
                    </button>
                    <button
                      onClick={() => {
                        setEditingOrder(null);
                        setIsNewOrderOpen(true);
                      }}
                      className="inline-flex items-center gap-1.5 bg-amber-500 text-white px-3 py-1.5 rounded-xl text-xs font-bold"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Tambah Manual</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  {dayOrders.map(order => (
                    <OrderCard
                      key={order.id}
                      order={order}
                      onUpdateStatus={handleUpdateStatus}
                      onUpdatePayment={handleUpdatePayment}
                      onDelete={handleDeleteOrder}
                      onEdit={ord => {
                        setEditingOrder(ord);
                        setIsNewOrderOpen(true);
                      }}
                      onOpenInvoice={ord => setInvoiceOrder(ord)}
                    />
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 2: KITCHEN SUMMARY */}
          {activeTab === 'kitchen' && (
            <KitchenView
              key={`${selectedDate}-${kitchenSyncVersion}`}
              selectedDate={selectedDate}
              orders={activeDayOrders}
              onChecksChanged={scheduleCloudSync}
            />
          )}

          {/* TAB 3: SMART PASTE TAB */}
          {activeTab === 'paste' && (
            <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-4 shadow-xs">
              <div>
                <h2 className="font-bold text-slate-900 text-base">Pencatat Kilat (Smart Paste)</h2>
                <p className="text-xs text-slate-500">
                  Salin teks pesanan dari WhatsApp / grup chat, lalu tempel untuk diproses otomatis.
                </p>
              </div>

              <button
                onClick={() => setIsSmartPasteOpen(true)}
                className="w-full flex items-center justify-center gap-2 bg-amber-500 hover:bg-amber-600 active:scale-98 text-white font-bold p-3.5 rounded-xl text-xs shadow-xs transition-all"
              >
                <Sparkles className="w-4 h-4" />
                <span>Buka Kolom Paste Teks</span>
              </button>

              <div className="bg-amber-50/60 rounded-xl p-3 border border-amber-200/60 text-xs text-slate-700 space-y-2">
                <span className="font-bold text-amber-900 block">💡 Format yang Didukung:</span>
                <p className="text-[11px] text-slate-600 font-mono bg-white p-2 rounded-lg border border-amber-100">
                  Selasa, 24 November<br />
                  1.Diaz Al Amanah jam 6= 20k<br />
                  Pastel 5<br />
                  <br />
                  2.Lutfiah Gis jam 11= 390k<br />
                  Pastel 25<br />
                  Ragout 25<br />
                  Lemper 25<br />
                  Martabak mix 25
                </p>
                <ul className="text-[11px] text-slate-600 list-disc list-inside space-y-1">
                  <li>Nama kue singkatan (contoh: <i>sosol</i>, <i>mercon</i>, <i>ragout</i>) otomatis dicocokkan ke daftar menu resmi.</li>
                  <li>Paket seperti <i>Kue nampan (...)</i> dan <i>1 dus</i> otomatis dihitung ke rekap dapur.</li>
                </ul>
              </div>
            </div>
          )}

          {/* TAB 4: PRICELIST & OMSET */}
          {activeTab === 'menu' && (
            <MenuPriceView
              pricelist={pricelist}
              onUpdatePricelist={handleUpdatePricelist}
              orders={orders}
              selectedDate={selectedDate}
              onOpenInvoice={ord => setInvoiceOrder(ord)}
              onJumpToDate={date => {
                setSelectedDate(date);
                setActiveTab('orders');
              }}
            />
          )}
        </main>

        {/* Modals */}
        <SmartPasteModal
          isOpen={isSmartPasteOpen}
          onClose={() => setIsSmartPasteOpen(false)}
          onImportOrders={handleImportOrders}
          pricelist={pricelist}
          currentDate={selectedDate}
        />

        <NewOrderModal
          isOpen={isNewOrderOpen}
          onClose={() => {
            setIsNewOrderOpen(false);
            setEditingOrder(null);
          }}
          onSaveOrder={handleSaveOrder}
          editOrder={editingOrder}
          defaultDate={selectedDate}
          pricelist={pricelist}
        />

        {/* Invoice Modal */}
        <InvoiceModal
          order={invoiceOrder}
          isOpen={!!invoiceOrder}
          onClose={() => setInvoiceOrder(null)}
          onUpdatePayment={handleDetailedPaymentUpdate}
        />

        {/* Reminder Settings Modal */}
        <ReminderModal
          isOpen={isReminderOpen}
          onClose={() => setIsReminderOpen(false)}
          settings={reminderSettings}
          onUpdateSettings={handleUpdateReminderSettings}
          orders={orders}
        />

        {/* Cloud Sync & Backup Modal */}
        <SyncModal
          isOpen={isSyncOpen}
          onClose={() => setIsSyncOpen(false)}
          syncStatus={syncStatus}
          lastSyncedAt={lastSyncedAt}
          syncMessage={syncMessage}
          onSyncNow={performCloudSync}
          orders={orders}
          pricelist={pricelist}
          onRestoreBackup={handleRestoreBackup}
        />
      </div>
    </div>
  );
};

export default App;

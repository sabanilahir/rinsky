import React, { useState, useEffect } from 'react';
import { Capacitor } from '@capacitor/core';
import { Bell, BellRing, Clock, Smartphone, X, CheckCircle2, AlertCircle, VolumeX } from 'lucide-react';
import { Order } from '../types/order';
import {
  ActiveAlarmState,
  ReminderSettings,
  getUpcomingReminders,
  requestReminderPermission,
  sendTestReminder,
  openExactAlarmSettings,
  subscribeAlarmState,
  stopReminderAlarm
} from '../utils/notifications';
import { formatDateIndo } from '../utils/whatsapp';

interface ReminderModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: ReminderSettings;
  onUpdateSettings: (next: ReminderSettings) => void;
  orders: Order[];
}

export const ReminderModal: React.FC<ReminderModalProps> = ({
  isOpen,
  onClose,
  settings,
  onUpdateSettings,
  orders
}) => {
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [needsExactAlarm, setNeedsExactAlarm] = useState(false);
  const [alarmState, setAlarmState] = useState<ActiveAlarmState>({ active: false, label: '' });

  useEffect(() => {
    return subscribeAlarmState(setAlarmState);
  }, []);

  if (!isOpen) return null;

  const isNative = Capacitor.isNativePlatform();
  const upcoming = getUpcomingReminders(orders, settings.leadMinutes);

  const handleToggleEnabled = async () => {
    setStatusMessage(null);
    setErrorMessage(null);

    if (!settings.enabled) {
      const perm = await requestReminderPermission();
      if (perm !== 'granted') {
        setErrorMessage(
          isNative
            ? 'Izin notifikasi ditolak. Aktifkan izin notifikasi Rinsky di Pengaturan HP Android.'
            : 'Izin notifikasi browser ditolak. Izinkan notifikasi di pengaturan browser Anda.'
        );
        return;
      }
      onUpdateSettings({ ...settings, enabled: true });
      setStatusMessage('Pengingat jam kirim berhasil diaktifkan!');
    } else {
      onUpdateSettings({ ...settings, enabled: false });
      setStatusMessage('Pengingat jam kirim dimatikan.');
    }
  };

  const handleChangeLead = (minutes: number) => {
    onUpdateSettings({ ...settings, leadMinutes: minutes });
  };

  const handleTest = async () => {
    setStatusMessage(null);
    setErrorMessage(null);
    setNeedsExactAlarm(false);

    const res = await sendTestReminder(settings.leadMinutes);
    if (!res.ok) {
      setErrorMessage('Gagal mengirim tes notifikasi. Pastikan izin notifikasi sudah diizinkan.');
      return;
    }

    if (isNative) {
      if (res.exactWarning) {
        setNeedsExactAlarm(true);
        setStatusMessage(
          'Tes dijadwalkan, tetapi izin "Alarm & Pengingat (Exact Alarm)" belum aktif di Android sehingga bunyi bisa tertunda. Tekan tombol di bawah untuk mengizinkan.'
        );
      } else {
        setStatusMessage(
          'Tes dijadwalkan! Notifikasi akan berbunyi dalam 5 detik (pastikan volume notifikasi HP tidak silent/DND).'
        );
      }
    } else {
      setStatusMessage('Notifikasi tes + suara chime berhasil dikirim!');
    }
  };

  const handleGrantExactAlarm = async () => {
    const granted = await openExactAlarmSettings();
    if (granted) {
      setNeedsExactAlarm(false);
      setStatusMessage('Izin Alarm Tepat Waktu aktif! Silakan coba Tes Bunyi lagi.');
    }
  };

  const formatTimeHM = (date: Date) => {
    const h = String(date.getHours()).padStart(2, '0');
    const m = String(date.getMinutes()).padStart(2, '0');
    return `${h}:${m}`;
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white rounded-2xl w-full max-w-md shadow-xl border border-slate-100 max-h-[90vh] flex flex-col my-auto">
        {/* Header */}
        <div className="p-4 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="p-2 bg-amber-100 text-amber-700 rounded-xl">
              {settings.enabled ? <BellRing className="w-5 h-5" /> : <Bell className="w-5 h-5" />}
            </div>
            <div>
              <h3 className="font-bold text-slate-900 text-base">Pengingat Jam Kirim</h3>
              <p className="text-xs text-slate-500">Alarm otomatis sebelum waktu pengiriman</p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Tutup pengaturan pengingat"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 space-y-4 overflow-y-auto flex-1">
          {/* Platform Badge */}
          <div
            className={`rounded-xl p-3 border text-xs flex items-start gap-2.5 ${
              isNative
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-amber-50 border-amber-200 text-amber-900'
            }`}
          >
            <Smartphone className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <span className="font-bold block">
                {isNative ? 'Mode Native APK Android Aktif' : 'Mode Browser / PWA'}
              </span>
              <span className="text-[11px] opacity-90">
                {isNative
                  ? 'Alarm berbunyi 15 detik otomatis berhenti, atau bisa dimatikan manual dari tombol "Matikan Alarm" di notifikasi meski aplikasi ditutup.'
                  : 'Di browser/PWA, alarm berbunyi 15 detik otomatis berhenti atau bisa dimatikan manual dari tombol "Matikan". Untuk alarm saat aplikasi ditutup total, gunakan APK Android.'}
              </span>
            </div>
          </div>

          {/* Toggle Switch */}
          <div className="flex items-center justify-between bg-slate-50 p-3 rounded-xl border border-slate-200">
            <div>
              <span className="font-bold text-slate-900 text-sm block">Aktifkan Pengingat</span>
              <span className="text-[11px] text-slate-500">
                Otomatis menjadwalkan pesanan aktif yang belum selesai
              </span>
            </div>
            <button
              type="button"
              onClick={handleToggleEnabled}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all active:scale-95 ${
                settings.enabled
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'bg-slate-200 text-slate-700 hover:bg-slate-300'
              }`}
            >
              {settings.enabled ? 'Aktif' : 'Mati'}
            </button>
          </div>

          {/* Lead Time Options */}
          <div>
            <label className="text-xs font-bold text-slate-700 block mb-2">
              Waktu Pengingat Sebelum Jam Kirim:
            </label>
            <div className="grid grid-cols-3 gap-2">
              {[
                { mins: 30, label: '30 Menit' },
                { mins: 60, label: '1 Jam' },
                { mins: 120, label: '2 Jam' }
              ].map(opt => (
                <button
                  key={opt.mins}
                  type="button"
                  onClick={() => handleChangeLead(opt.mins)}
                  className={`py-2 rounded-xl text-xs font-bold border transition-all ${
                    settings.leadMinutes === opt.mins
                      ? 'bg-amber-500 text-white border-amber-500 shadow-xs'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Status / Error Feedback */}
          {statusMessage && (
            <div className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 p-2.5 rounded-xl space-y-2">
              <div className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <span>{statusMessage}</span>
              </div>
              {needsExactAlarm && (
                <button
                  type="button"
                  onClick={handleGrantExactAlarm}
                  className="w-full py-1.5 px-3 rounded-lg bg-amber-500 hover:bg-amber-600 text-white font-bold text-xs"
                >
                  Izinkan Alarm Tepat Waktu
                </button>
              )}
            </div>
          )}
          {errorMessage && (
            <div className="flex items-start gap-2 text-xs text-rose-800 bg-rose-50 border border-rose-200 p-2.5 rounded-xl">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
          )}

          {/* Upcoming Scheduled Reminders */}
          <div className="pt-2 border-t border-slate-100">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-amber-600" />
                Jadwal Pengingat Mendatang ({upcoming.length})
              </span>
            </div>

            {upcoming.length === 0 ? (
              <p className="text-xs text-slate-400 italic bg-slate-50 p-3 rounded-xl text-center">
                Belum ada pesanan mendatang yang waktunya belum lewat.
              </p>
            ) : (
              <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                {upcoming.slice(0, 6).map(item => (
                  <div
                    key={item.orderId}
                    className="flex items-center justify-between text-xs bg-slate-50 px-3 py-2 rounded-xl border border-slate-200"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-800 truncate">{item.customerName}</div>
                      <div className="text-[10px] text-slate-500">
                        {formatDateIndo(item.orderDate)} • Kirim {item.deliveryTime}
                      </div>
                    </div>
                    <span className="font-mono font-bold text-amber-700 bg-amber-100 px-2 py-0.5 rounded-lg shrink-0">
                      🔔 {formatTimeHM(item.reminderAt)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-slate-100 flex items-center justify-between gap-2 bg-slate-50 rounded-b-2xl">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleTest}
              className="px-3 py-2 rounded-xl text-xs font-bold bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 active:scale-95 transition-all"
            >
              {isNative ? 'Tes Bunyi (5 dtk)' : 'Tes Notifikasi'}
            </button>

            {alarmState.active && (
              <button
                type="button"
                onClick={stopReminderAlarm}
                className="flex items-center gap-1 px-3 py-2 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white active:scale-95 transition-all"
              >
                <VolumeX className="w-3.5 h-3.5" />
                <span>Matikan</span>
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-800 hover:bg-slate-900 text-white active:scale-95 transition-all"
          >
            Selesai
          </button>
        </div>
      </div>
    </div>
  );
};

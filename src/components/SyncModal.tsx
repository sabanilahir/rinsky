import React, { useRef, useState } from 'react';
import {
  Cloud,
  CloudOff,
  Download,
  RefreshCw,
  Upload,
  X,
  CheckCircle2,
  AlertCircle
} from 'lucide-react';
import { Order, SnackMenuItem } from '../types/order';
import { CloudSyncStatus } from '../utils/sync';
import { BackupPayload, createBackupPayload } from '../utils/storage';

interface SyncModalProps {
  isOpen: boolean;
  onClose: () => void;
  syncStatus: CloudSyncStatus;
  lastSyncedAt: string | null;
  syncMessage: string | null;
  onSyncNow: () => Promise<void>;
  orders: Order[];
  pricelist: SnackMenuItem[];
  onRestoreBackup: (payload: BackupPayload) => void;
}

export const SyncModal: React.FC<SyncModalProps> = ({
  isOpen,
  onClose,
  syncStatus,
  lastSyncedAt,
  syncMessage,
  onSyncNow,
  orders,
  pricelist,
  onRestoreBackup
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [backupFeedback, setBackupFeedback] = useState<string | null>(null);
  const [backupError, setBackupError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleExportJson = () => {
    setBackupError(null);
    const payload = createBackupPayload(orders, pricelist);
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const dateTag = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `rinsky-backup-${dateTag}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setBackupFeedback(`File backup (${orders.length} pesanan) berhasil diunduh.`);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setBackupFeedback(null);
    setBackupError(null);
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Partial<BackupPayload>;
      if (!Array.isArray(parsed.orders) || !Array.isArray(parsed.pricelist)) {
        setBackupError('Format file backup tidak valid.');
        return;
      }
      if (
        !window.confirm(
          `Pulihkan ${parsed.orders.length} pesanan dan ${parsed.pricelist.length} menu dari file backup ini?`
        )
      ) {
        return;
      }
      onRestoreBackup({
        version: parsed.version || 1,
        exportedAt: parsed.exportedAt || new Date().toISOString(),
        orders: parsed.orders,
        pricelist: parsed.pricelist,
        kitchenChecks: parsed.kitchenChecks || {}
      });
      setBackupFeedback(`Berhasil memulihkan ${parsed.orders.length} pesanan!`);
    } catch {
      setBackupError('Gagal membaca file backup JSON.');
    } finally {
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const statusConfig = {
    synced: {
      bg: 'bg-emerald-50 border-emerald-200 text-emerald-900',
      title: 'Terhubung ke Cloud Database',
      desc: lastSyncedAt
        ? `Terakhir sinkron: ${new Date(lastSyncedAt).toLocaleTimeString('id-ID')}`
        : 'Semua perangkat otomatis tersinkron.'
    },
    syncing: {
      bg: 'bg-amber-50 border-amber-200 text-amber-900',
      title: 'Sedang Menyinkronkan...',
      desc: 'Mengirim dan mengambil data terbaru dari cloud.'
    },
    offline: {
      bg: 'bg-slate-100 border-slate-300 text-slate-800',
      title: 'Mode Offline (Lokal)',
      desc: 'Data tetap aman tersimpan di HP dan akan otomatis sync saat internet kembali.'
    },
    unconfigured: {
      bg: 'bg-amber-50 border-amber-200 text-amber-900',
      title: 'Mode Lokal — Database Cloud Belum Dihubungkan',
      desc: 'Data aman di HP ini. Hubungkan Neon Postgres di Vercel untuk sync multi-HP otomatis.'
    },
    error: {
      bg: 'bg-rose-50 border-rose-200 text-rose-900',
      title: 'Gagal Sinkronisasi Cloud',
      desc: syncMessage || 'Data lokal tetap aman. Coba sinkronkan ulang.'
    },
    idle: {
      bg: 'bg-slate-50 border-slate-200 text-slate-800',
      title: 'Menyiapkan Sinkronisasi',
      desc: 'Memeriksa status koneksi cloud...'
    }
  }[syncStatus];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white rounded-2xl w-full max-w-md shadow-xl border border-slate-100 max-h-[90vh] flex flex-col my-auto">
        <div className="p-4 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="p-2 bg-amber-100 text-amber-700 rounded-xl">
              {syncStatus === 'offline' || syncStatus === 'error' ? (
                <CloudOff className="w-5 h-5" />
              ) : (
                <Cloud className="w-5 h-5" />
              )}
            </div>
            <div>
              <h3 className="font-bold text-slate-900 text-base">Cloud Sync &amp; Backup</h3>
              <p className="text-xs text-slate-500">Pusatkan data antar HP Admin &amp; Dapur</p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Tutup modal sync"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 space-y-4 overflow-y-auto flex-1">
          {/* Status Box */}
          <div className={`rounded-xl p-3 border text-xs space-y-1 ${statusConfig.bg}`}>
            <div className="font-bold">{statusConfig.title}</div>
            <div className="text-[11px] opacity-90">{statusConfig.desc}</div>
          </div>

          {/* Sync Now Button */}
          <button
            type="button"
            onClick={() => void onSyncNow()}
            disabled={syncStatus === 'syncing'}
            className="w-full flex items-center justify-center gap-2 bg-amber-500 hover:bg-amber-600 disabled:bg-slate-200 disabled:text-slate-400 text-white font-bold py-2.5 rounded-xl text-xs shadow-xs active:scale-98 transition-all"
          >
            <RefreshCw className={`w-4 h-4 ${syncStatus === 'syncing' ? 'animate-spin' : ''}`} />
            <span>{syncStatus === 'syncing' ? 'Menyinkronkan...' : 'Sinkronkan Sekarang'}</span>
          </button>

          {/* Setup Guide if DB not provisioned yet */}
          {syncStatus === 'unconfigured' && (
            <div className="bg-slate-50 rounded-xl p-3 border border-slate-200 text-[11px] text-slate-700 space-y-1.5">
              <div className="font-bold text-slate-900">Cara Mengaktifkan Database Cloud (Gratis):</div>
              <ol className="list-decimal list-inside space-y-1">
                <li>Buka project <b>rinsky</b> di dashboard <b>Vercel</b>.</li>
                <li>Masuk ke tab <b>Storage → Create Database → Neon Postgres</b>.</li>
                <li>Klik <b>Connect</b> ke project <b>rinsky</b> lalu <b>Redeploy</b> 1x.</li>
                <li>Saat aplikasi dibuka lagi di HP yang sudah ada datanya, seluruh pesanan otomatis termigrasi ke cloud!</li>
              </ol>
            </div>
          )}

          {/* Manual JSON Backup / Restore */}
          <div className="pt-2 border-t border-slate-100 space-y-2">
            <span className="text-xs font-bold text-slate-800 block">
              Backup &amp; Restore File Manual (.json)
            </span>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleExportJson}
                className="flex items-center justify-center gap-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold py-2 rounded-xl text-xs active:scale-95 transition-all"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export JSON</span>
              </button>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex items-center justify-center gap-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold py-2 rounded-xl text-xs active:scale-95 transition-all"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Restore JSON</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/json,.json"
                onChange={handleFileChange}
                className="hidden"
              />
            </div>

            {backupFeedback && (
              <div className="flex items-start gap-2 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 p-2 rounded-xl">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <span>{backupFeedback}</span>
              </div>
            )}
            {backupError && (
              <div className="flex items-start gap-2 text-xs text-rose-800 bg-rose-50 border border-rose-200 p-2 rounded-xl">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{backupError}</span>
              </div>
            )}
          </div>
        </div>

        <div className="p-4 border-t border-slate-100 flex justify-end bg-slate-50 rounded-b-2xl">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-800 hover:bg-slate-900 text-white active:scale-95 transition-all"
          >
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
};

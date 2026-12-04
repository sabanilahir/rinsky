import React, { useState } from 'react';
import {
  Search,
  Plus,
  Edit2,
  Check,
  TrendingUp,
  ChevronLeft,
  ChevronRight,
  Copy,
  Share2,
  Award,
  Calendar,
  AlertCircle,
  FileText
} from 'lucide-react';
import { SnackMenuItem, SnackCategory, Order } from '../types/order';
import {
  RINSKY_CONTACT,
  formatRupiah,
  formatDateIndo,
  generateMonthlyReportText,
  openWhatsApp
} from '../utils/whatsapp';
import { generateUniqueId, formatShortDatePill } from '../utils/date';
import { buildSalesReport, getCollectedAmount, shiftMonthKey } from '../utils/reports';

interface MenuPriceViewProps {
  pricelist: SnackMenuItem[];
  onUpdatePricelist: (list: SnackMenuItem[]) => void;
  orders: Order[];
  selectedDate: string;
  onOpenInvoice: (order: Order) => void;
  onJumpToDate: (date: string) => void;
}

type ReportPeriod = 'daily' | 'weekly' | 'monthly';
type UnpaidFilter = 'ALL' | 'UNPAID' | 'DP';

export const MenuPriceView: React.FC<MenuPriceViewProps> = ({
  pricelist,
  onUpdatePricelist,
  orders,
  selectedDate,
  onOpenInvoice,
  onJumpToDate
}) => {
  const [search, setSearch] = useState('');
  const [activeCategory, setActiveCategory] = useState<string>('all');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editPrice, setEditPrice] = useState<number>(0);

  // Report state
  const [reportPeriod, setReportPeriod] = useState<ReportPeriod>('monthly');
  const [selectedMonth, setSelectedMonth] = useState<string>(() => selectedDate.slice(0, 7));
  const [copiedReport, setCopiedReport] = useState(false);
  const [showUnpaidPanel, setShowUnpaidPanel] = useState(true);
  const [unpaidFilter, setUnpaidFilter] = useState<UnpaidFilter>('ALL');

  // New snack state
  const [showAddModal, setShowAddModal] = useState(false);
  const [newName, setNewName] = useState('');
  const [newCat, setNewCat] = useState<SnackCategory>('asin');
  const [newPrice, setNewPrice] = useState<number>(4000);
  const [newAliases, setNewAliases] = useState('');

  const report = buildSalesReport(orders, selectedDate, selectedMonth);

  const periodOrders = orders
    .filter(o => o.orderStatus !== 'CANCELLED')
    .filter(o => {
      if (reportPeriod === 'daily') return o.orderDate === selectedDate;
      if (reportPeriod === 'weekly') {
        return o.orderDate >= report.weekly.start && o.orderDate <= report.weekly.end;
      }
      return o.orderDate.startsWith(report.monthly.monthKey);
    });

  const unpaidOrders = periodOrders
    .filter(o => o.paymentStatus !== 'PAID')
    .filter(o => (unpaidFilter === 'ALL' ? true : o.paymentStatus === unpaidFilter))
    .sort((a, b) => a.orderDate.localeCompare(b.orderDate) || a.deliveryTime.localeCompare(b.deliveryTime));

  const totalUnpaidOrdersCount = periodOrders.filter(o => o.paymentStatus !== 'PAID').length;

  const activeSummary =
    reportPeriod === 'daily'
      ? report.daily
      : reportPeriod === 'weekly'
      ? report.weekly
      : report.monthly;

  const activePeriodSubtitle =
    reportPeriod === 'daily'
      ? formatDateIndo(report.daily.date)
      : reportPeriod === 'weekly'
      ? `Minggu ${report.weekly.label}`
      : report.monthly.monthLabel;

  const handleCopyMonthlyReport = () => {
    const text = generateMonthlyReportText(report.monthly);
    navigator.clipboard.writeText(text);
    setCopiedReport(true);
    setTimeout(() => setCopiedReport(false), 2000);
  };

  const handleShareMonthlyWA = () => {
    const text = generateMonthlyReportText(report.monthly);
    openWhatsApp(text);
  };

  const startEditPrice = (item: SnackMenuItem) => {
    setEditingId(item.id);
    setEditPrice(item.price);
  };

  const saveEditPrice = (itemId: string) => {
    const safePrice = Math.max(0, Number.isFinite(editPrice) ? editPrice : 0);
    const updated = pricelist.map(it => (it.id === itemId ? { ...it, price: safePrice } : it));
    onUpdatePricelist(updated);
    setEditingId(null);
  };

  const handleAddNewItem = () => {
    if (!newName.trim()) return;
    const aliasesList = newAliases
      .split(',')
      .map(a => a.trim().toLowerCase())
      .filter(Boolean);
    if (!aliasesList.includes(newName.trim().toLowerCase())) {
      aliasesList.unshift(newName.trim().toLowerCase());
    }

    const newItem: SnackMenuItem = {
      id: generateUniqueId('snack-custom'),
      name: newName.trim(),
      category: newCat,
      price: Math.max(0, Number.isFinite(newPrice) ? newPrice : 0),
      aliases: aliasesList
    };

    onUpdatePricelist([...pricelist, newItem]);
    setNewName('');
    setNewPrice(4000);
    setNewAliases('');
    setShowAddModal(false);
  };

  const filteredItems = pricelist.filter(item => {
    const matchesCat = activeCategory === 'all' || item.category === activeCategory;
    const matchesSearch =
      item.name.toLowerCase().includes(search.toLowerCase()) ||
      item.aliases.some(a => a.toLowerCase().includes(search.toLowerCase()));
    return matchesCat && matchesSearch;
  });

  return (
    <div className="space-y-4 pb-20">
      {/* Sales Report Card (Daily / Weekly / Monthly) */}
      <div className="bg-gradient-to-r from-slate-900 to-slate-800 text-white rounded-2xl p-4 shadow-sm space-y-3">
        {/* Period Switcher */}
        <div className="grid grid-cols-3 gap-1 bg-slate-800/90 p-1 rounded-xl border border-slate-700/60">
          {[
            { id: 'daily' as ReportPeriod, label: 'Harian' },
            { id: 'weekly' as ReportPeriod, label: 'Mingguan' },
            { id: 'monthly' as ReportPeriod, label: 'Bulanan' }
          ].map(tab => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setReportPeriod(tab.id)}
              className={`py-1.5 rounded-lg text-xs font-bold transition-all ${
                reportPeriod === tab.id
                  ? 'bg-amber-500 text-white shadow-xs'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Month Selector when Monthly tab is active */}
        {reportPeriod === 'monthly' && (
          <div className="flex items-center justify-between bg-slate-800/70 px-2.5 py-1.5 rounded-xl border border-slate-700/50">
            <button
              type="button"
              onClick={() => setSelectedMonth(prev => shiftMonthKey(prev, -1))}
              aria-label="Bulan sebelumnya"
              className="p-1 text-slate-300 hover:text-white rounded-lg hover:bg-slate-700"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-1.5 text-xs font-bold text-amber-300">
              <Calendar className="w-3.5 h-3.5" />
              <span>{report.monthly.monthLabel}</span>
            </div>
            <button
              type="button"
              onClick={() => setSelectedMonth(prev => shiftMonthKey(prev, 1))}
              aria-label="Bulan berikutnya"
              className="p-1 text-slate-300 hover:text-white rounded-lg hover:bg-slate-700"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Headline Metric */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="p-2 bg-amber-500 rounded-xl text-white shrink-0">
              <TrendingUp className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="font-bold text-sm">
                {reportPeriod === 'daily'
                  ? 'Nominal Terjual Harian'
                  : reportPeriod === 'weekly'
                  ? 'Nominal Terjual Mingguan'
                  : 'Nominal Terjual Bulanan'}
              </h3>
              <p className="text-[11px] text-slate-400 truncate">{activePeriodSubtitle}</p>
            </div>
          </div>
          <div className="text-right shrink-0">
            <span className="font-mono font-extrabold text-amber-400 text-lg block">
              {formatRupiah(activeSummary.totalOmset)}
            </span>
            <span className="text-[10px] text-slate-400">
              {activeSummary.orderCount} pesanan • {activeSummary.totalPcs} pcs
            </span>
          </div>
        </div>

        {/* Collected vs Unpaid */}
        <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-700/60 text-xs">
          <div className="bg-slate-800/80 p-2 rounded-xl">
            <span className="text-emerald-400 block text-[10px] uppercase font-bold">
              Uang Masuk (Lunas + DP)
            </span>
            <span className="font-mono font-bold text-white text-sm">
              {formatRupiah(activeSummary.collected)}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setShowUnpaidPanel(prev => !prev)}
            className="bg-slate-800/80 hover:bg-slate-700/80 p-2 rounded-xl text-left transition-colors border border-transparent hover:border-rose-400/40"
          >
            <span className="text-rose-400 flex items-center justify-between text-[10px] uppercase font-bold">
              <span>Piutang (Sisa Tagihan)</span>
              {totalUnpaidOrdersCount > 0 && (
                <span className="bg-rose-500/20 text-rose-300 px-1.5 py-0.2 rounded-full normal-case">
                  {totalUnpaidOrdersCount} psn
                </span>
              )}
            </span>
            <span className="font-mono font-bold text-white text-sm block">
              {formatRupiah(activeSummary.unpaid)}
            </span>
          </button>
        </div>

        <div className="flex items-center justify-between text-[11px] text-slate-400 pt-0.5">
          <span>
            Akumulasi semua tanggal:{' '}
            <span className="text-white font-mono font-bold">{formatRupiah(report.allTimeOmset)}</span>
          </span>
          {reportPeriod === 'monthly' && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleCopyMonthlyReport}
                className="flex items-center gap-1 bg-slate-800 hover:bg-slate-700 text-slate-200 px-2 py-1 rounded-lg text-[10px] font-semibold"
              >
                {copiedReport ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                <span>{copiedReport ? 'Tersalin' : 'Salin'}</span>
              </button>
              <button
                type="button"
                onClick={handleShareMonthlyWA}
                className="flex items-center gap-1 bg-emerald-600 hover:bg-emerald-700 text-white px-2 py-1 rounded-lg text-[10px] font-bold"
              >
                <Share2 className="w-3 h-3" />
                <span>WA</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Clickable Unpaid / DP Transactions List */}
      {showUnpaidPanel && totalUnpaidOrdersCount > 0 && (
        <div className="bg-white rounded-2xl border border-rose-200 p-3.5 space-y-2.5 shadow-2xs">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <h4 className="font-bold text-rose-800 text-xs uppercase tracking-wider flex items-center gap-1.5">
              <AlertCircle className="w-4 h-4 text-rose-600" />
              Belum Lunas / DP ({totalUnpaidOrdersCount})
            </h4>
            <div className="flex items-center gap-1 text-[10px]">
              {(
                [
                  { id: 'ALL', label: 'Semua' },
                  { id: 'UNPAID', label: 'Belum Bayar' },
                  { id: 'DP', label: 'DP' }
                ] as { id: UnpaidFilter; label: string }[]
              ).map(f => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setUnpaidFilter(f.id)}
                  className={`px-2 py-0.5 rounded-full font-semibold ${
                    unpaidFilter === f.id
                      ? 'bg-rose-600 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          <p className="text-[11px] text-slate-500">
            Klik transaksi untuk langsung membuka faktur &amp; ubah status bayar.
          </p>

          {unpaidOrders.length === 0 ? (
            <p className="text-xs text-slate-400 italic text-center py-2">
              Tidak ada transaksi untuk filter ini.
            </p>
          ) : (
            <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
              {unpaidOrders.map(ord => {
                const paid = getCollectedAmount(ord);
                const remaining = Math.max(0, ord.totalPrice - paid);
                const { shortDate } = formatShortDatePill(ord.orderDate);

                return (
                  <button
                    key={ord.id}
                    type="button"
                    onClick={() => onOpenInvoice(ord)}
                    className="w-full text-left flex items-center justify-between gap-2 text-xs bg-rose-50/40 hover:bg-amber-50 px-3 py-2 rounded-xl border border-rose-100 hover:border-amber-300 transition-all active:scale-99"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="font-bold text-slate-900 truncate">{ord.customerName}</span>
                        <span
                          className={`text-[10px] font-bold px-1.5 py-0.2 rounded-full shrink-0 ${
                            ord.paymentStatus === 'DP'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-rose-100 text-rose-700'
                          }`}
                        >
                          {ord.paymentStatus === 'DP' ? 'DP' : 'Belum Bayar'}
                        </span>
                      </div>
                      <div className="text-[10px] text-slate-500 truncate mt-0.5">
                        {shortDate} • Jam {ord.deliveryTime} • {ord.location}
                      </div>
                    </div>

                    <div className="text-right shrink-0 flex items-center gap-1.5">
                      <div>
                        <span className="font-mono font-bold text-rose-700 block">
                          Sisa {formatRupiah(remaining)}
                        </span>
                        {ord.paymentStatus === 'DP' && (
                          <span className="text-[10px] text-slate-400 font-mono block">
                            Total {formatRupiah(ord.totalPrice)}
                          </span>
                        )}
                      </div>
                      <FileText className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Weekly Breakdown Detail */}
      {reportPeriod === 'weekly' && (
        <div className="bg-white rounded-2xl border border-slate-200 p-3.5 space-y-2 shadow-2xs">
          <h4 className="font-bold text-slate-900 text-xs uppercase tracking-wider">
            Rincian Harian Minggu Ini ({report.weekly.label})
          </h4>
          <div className="space-y-1.5">
            {report.weekly.days.map(day => (
              <button
                key={day.date}
                type="button"
                onClick={() => onJumpToDate(day.date)}
                className={`w-full text-left flex items-center justify-between text-xs px-2.5 py-1.5 rounded-xl border transition-all hover:border-amber-300 ${
                  day.date === selectedDate
                    ? 'bg-amber-50 border-amber-200'
                    : 'bg-slate-50 border-slate-100'
                }`}
              >
                <div>
                  <span className="font-semibold text-slate-800">{day.shortLabel}</span>
                  <span className="text-[10px] text-slate-400 ml-2">
                    {day.orderCount > 0 ? `${day.orderCount} psn • ${day.totalPcs} pcs` : 'Tidak ada order'}
                  </span>
                </div>
                <span
                  className={`font-mono font-bold ${
                    day.totalOmset > 0 ? 'text-slate-900' : 'text-slate-300'
                  }`}
                >
                  {formatRupiah(day.totalOmset)}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Monthly Detailed Breakdowns (Weekly + Daily + Top Items) */}
      {reportPeriod === 'monthly' && (
        <div className="space-y-3">
          {/* Weekly Breakdown inside Month */}
          <div className="bg-white rounded-2xl border border-slate-200 p-3.5 space-y-2 shadow-2xs">
            <h4 className="font-bold text-slate-900 text-xs uppercase tracking-wider">
              Rekap Mingguan — {report.monthly.monthLabel}
            </h4>
            <div className="space-y-1.5">
              {report.monthly.weeklyBreakdown.map(w => (
                <div
                  key={w.weekIndex}
                  className="flex items-center justify-between text-xs bg-slate-50 px-2.5 py-2 rounded-xl border border-slate-100"
                >
                  <div>
                    <span className="font-semibold text-slate-800 block">{w.label}</span>
                    <span className="text-[10px] text-slate-500">
                      {w.orderCount} pesanan • {w.totalPcs} pcs
                    </span>
                  </div>
                  <div className="text-right">
                    <span
                      className={`font-mono font-bold block ${
                        w.totalOmset > 0 ? 'text-slate-900' : 'text-slate-300'
                      }`}
                    >
                      {formatRupiah(w.totalOmset)}
                    </span>
                    {w.unpaid > 0 && (
                      <span className="text-[10px] text-rose-600 font-mono">
                        Piutang {formatRupiah(w.unpaid)}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Daily Breakdown inside Month */}
          <div className="bg-white rounded-2xl border border-slate-200 p-3.5 space-y-2 shadow-2xs">
            <h4 className="font-bold text-slate-900 text-xs uppercase tracking-wider">
              Rekap Harian — {report.monthly.monthLabel}
            </h4>
            {report.monthly.dailyBreakdown.length === 0 ? (
              <p className="text-xs text-slate-400 italic text-center py-2">
                Belum ada pesanan pada bulan {report.monthly.monthLabel}.
              </p>
            ) : (
              <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                {report.monthly.dailyBreakdown.map(d => (
                  <button
                    key={d.date}
                    type="button"
                    onClick={() => onJumpToDate(d.date)}
                    className="w-full text-left flex items-center justify-between text-xs bg-slate-50 hover:bg-amber-50 px-2.5 py-1.5 rounded-xl border border-slate-100 hover:border-amber-300 transition-all"
                  >
                    <div>
                      <span className="font-semibold text-slate-800">{d.shortLabel}</span>
                      <span className="text-[10px] text-slate-500 ml-2">
                        {d.orderCount} psn • {d.totalPcs} pcs
                      </span>
                    </div>
                    <div className="text-right">
                      <span className="font-mono font-bold text-slate-900 block">
                        {formatRupiah(d.totalOmset)}
                      </span>
                      {d.unpaid > 0 && (
                        <span className="text-[10px] font-mono text-rose-600 block">
                          Piutang {formatRupiah(d.unpaid)}
                        </span>
                      )}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Top 5 Items in Month */}
          {report.monthly.topItems.length > 0 && (
            <div className="bg-white rounded-2xl border border-slate-200 p-3.5 space-y-2 shadow-2xs">
              <h4 className="font-bold text-slate-900 text-xs uppercase tracking-wider flex items-center gap-1.5">
                <Award className="w-4 h-4 text-amber-500" />
                Kue Terlaris — {report.monthly.monthLabel}
              </h4>
              <div className="space-y-1.5">
                {report.monthly.topItems.map((it, idx) => (
                  <div
                    key={it.name}
                    className="flex items-center justify-between text-xs bg-amber-50/50 px-2.5 py-1.5 rounded-xl border border-amber-100"
                  >
                    <div className="flex items-center gap-2">
                      <span className="w-5 h-5 rounded-full bg-amber-500 text-white font-bold text-[10px] flex items-center justify-center">
                        {idx + 1}
                      </span>
                      <span className="font-semibold text-slate-800">{it.name}</span>
                    </div>
                    <div className="text-right font-mono">
                      <span className="font-bold text-amber-800">{it.qty} pcs</span>
                      <span className="text-[10px] text-slate-500 ml-1.5">
                        ({formatRupiah(it.revenue)})
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Header Pricelist & Add Button */}
      <div className="flex items-center justify-between pt-2">
        <div>
          <h3 className="font-bold text-slate-900 text-base">Pricelist Aneka Kue</h3>
          <p className="text-xs text-slate-500">
            Master harga resmi Rinsky Snack & Cake • {RINSKY_CONTACT.name} ({RINSKY_CONTACT.phone})
          </p>
        </div>
        <button
          onClick={() => setShowAddModal(true)}
          className="flex items-center gap-1 bg-amber-500 hover:bg-amber-600 active:scale-95 text-white px-3 py-1.5 rounded-xl text-xs font-bold shadow-xs transition-all"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Tambah Menu</span>
        </button>
      </div>

      {/* Search & Category Filter */}
      <div className="space-y-2">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            placeholder="Cari kue atau alias (contoh: pastel, sosol)..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="w-full text-xs pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-white focus:outline-hidden focus:ring-2 focus:ring-amber-500"
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
          {[
            { id: 'all', label: 'Semua' },
            { id: 'asin', label: 'Snack Asin' },
            { id: 'manis', label: 'Snack Manis' },
            { id: 'tradisional', label: 'Tradisional' },
            { id: 'lainnya', label: 'Lainnya' }
          ].map(c => (
            <button
              key={c.id}
              onClick={() => setActiveCategory(c.id)}
              className={`px-3 py-1 rounded-full text-xs font-semibold whitespace-nowrap transition-all ${
                activeCategory === c.id
                  ? 'bg-amber-500 text-white'
                  : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>
      </div>

      {/* Pricelist Cards */}
      <div className="space-y-2">
        {filteredItems.map(item => (
          <div
            key={item.id}
            className="bg-white rounded-xl border border-slate-200 p-3 flex items-center justify-between gap-3 shadow-2xs hover:border-amber-300 transition-all"
          >
            <div>
              <div className="flex items-center gap-2">
                <span className="font-bold text-slate-900 text-xs">{item.name}</span>
                <span className="text-[10px] bg-slate-100 text-slate-600 px-1.5 py-0.2 rounded-md capitalize">
                  {item.category}
                </span>
              </div>
              <div className="flex flex-wrap gap-1 mt-1">
                {item.aliases.slice(0, 3).map((a, aIdx) => (
                  <span key={aIdx} className="text-[9px] text-slate-400 bg-slate-50 border border-slate-100 px-1 rounded">
                    {a}
                  </span>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {editingId === item.id ? (
                <div className="flex items-center gap-1">
                  <input
                    type="number"
                    min={0}
                    value={editPrice}
                    onChange={e => setEditPrice(Number(e.target.value))}
                    className="w-20 text-xs font-mono font-bold p-1 rounded border border-amber-500 text-right"
                  />
                  <button
                    onClick={() => saveEditPrice(item.id)}
                    aria-label="Simpan harga"
                    className="p-1 bg-emerald-600 text-white rounded hover:bg-emerald-700"
                  >
                    <Check className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-1.5">
                  <span className="font-mono font-bold text-slate-800 text-xs">
                    {formatRupiah(item.price)}
                  </span>
                  <button
                    onClick={() => startEditPrice(item)}
                    className="p-1 text-slate-400 hover:text-amber-600 hover:bg-amber-50 rounded"
                    title="Ubah Harga"
                  >
                    <Edit2 className="w-3 h-3" />
                  </button>
                </div>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Add New Snack Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl w-full max-w-sm p-4 shadow-xl border border-slate-100 space-y-3">
            <h4 className="font-bold text-slate-900 text-sm">Tambah Menu Baru</h4>
            <div>
              <label className="text-[11px] font-semibold text-slate-600 block mb-1">Nama Kue</label>
              <input
                type="text"
                placeholder="Contoh: Risol Rogout Pedas"
                value={newName}
                onChange={e => setNewName(e.target.value)}
                className="w-full text-xs p-2 rounded-xl border border-slate-200 bg-slate-50"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[11px] font-semibold text-slate-600 block mb-1">Kategori</label>
                <select
                  value={newCat}
                  onChange={e => setNewCat(e.target.value as SnackCategory)}
                  className="w-full text-xs p-2 rounded-xl border border-slate-200 bg-slate-50 font-medium"
                >
                  <option value="asin">Snack Asin</option>
                  <option value="manis">Snack Manis</option>
                  <option value="tradisional">Tradisional</option>
                  <option value="lainnya">Lainnya</option>
                </select>
              </div>
              <div>
                <label className="text-[11px] font-semibold text-slate-600 block mb-1">Harga (Rp)</label>
                <input
                  type="number"
                  min={0}
                  value={newPrice}
                  onChange={e => setNewPrice(Number(e.target.value))}
                  className="w-full text-xs p-2 rounded-xl border border-slate-200 bg-slate-50 font-mono font-bold"
                />
              </div>
            </div>
            <div>
              <label className="text-[11px] font-semibold text-slate-600 block mb-1">
                Alias Singkatan (Pisahkan dengan koma)
              </label>
              <input
                type="text"
                placeholder="misal: rogout pedas, rogut"
                value={newAliases}
                onChange={e => setNewAliases(e.target.value)}
                className="w-full text-xs p-2 rounded-xl border border-slate-200 bg-slate-50"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                onClick={() => setShowAddModal(false)}
                className="px-3 py-1.5 text-xs text-slate-500 font-semibold"
              >
                Batal
              </button>
              <button
                onClick={handleAddNewItem}
                className="px-4 py-1.5 text-xs font-bold bg-amber-500 text-white rounded-xl shadow-xs"
              >
                Simpan Menu
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

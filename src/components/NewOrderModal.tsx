import React, { useState } from 'react';
import {
  X,
  Plus,
  Trash2,
  Check,
  ShoppingBag
} from 'lucide-react';
import {
  Order,
  OrderItem,
  PaymentStatus,
  OrderStatus,
  SnackMenuItem,
  SnackCategory
} from '../types/order';
import { formatRupiah } from '../utils/whatsapp';
import { generateUniqueId } from '../utils/date';
import { normalizeTime } from '../utils/parser';

interface NewOrderModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaveOrder: (order: Order) => void;
  editOrder?: Order | null;
  defaultDate: string;
  pricelist: SnackMenuItem[];
}

const PAYMENT_METHODS = ['Transfer Bank', 'Transfer BCA', 'QRIS', 'Tunai'];

const NewOrderModalContent: React.FC<Omit<NewOrderModalProps, 'isOpen'>> = ({
  onClose,
  onSaveOrder,
  editOrder,
  defaultDate,
  pricelist
}) => {
  const initialItems = editOrder ? editOrder.items.map(it => ({ ...it })) : [];
  const initialCalculated = initialItems.reduce((acc, it) => acc + it.totalPrice, 0);

  const [orderDate, setOrderDate] = useState(editOrder ? editOrder.orderDate : defaultDate);
  const [deliveryTime, setDeliveryTime] = useState(editOrder ? editOrder.deliveryTime : '06:00');
  const [customerName, setCustomerName] = useState(editOrder ? editOrder.customerName : '');
  const [location, setLocation] = useState(editOrder ? editOrder.location : '');
  const [items, setItems] = useState<OrderItem[]>(initialItems);
  const [totalPrice, setTotalPrice] = useState<number>(editOrder ? editOrder.totalPrice : 0);
  const [isCustomTotal, setIsCustomTotal] = useState<boolean>(
    editOrder ? editOrder.totalPrice !== initialCalculated : false
  );
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatus>(
    editOrder ? editOrder.paymentStatus : 'UNPAID'
  );
  const [dpInput, setDpInput] = useState<string>(
    editOrder?.paidAmount && editOrder.paidAmount > 0 ? String(editOrder.paidAmount) : ''
  );
  const [paymentMethod, setPaymentMethod] = useState<string>(
    editOrder?.paymentMethod || 'Transfer Bank'
  );
  const [orderStatus, setOrderStatus] = useState<OrderStatus>(
    editOrder ? editOrder.orderStatus : 'PENDING'
  );
  const [notes, setNotes] = useState(editOrder?.notes || '');
  const [activeCategory, setActiveCategory] = useState<SnackCategory>('asin');

  // Custom item inline form
  const [showCustomItem, setShowCustomItem] = useState(false);
  const [customName, setCustomName] = useState('');
  const [customQty, setCustomQty] = useState<number>(5);
  const [customPrice, setCustomPrice] = useState<number>(4000);

  const calculatedTotal = items.reduce((acc, it) => acc + it.totalPrice, 0);

  const applyItemsUpdate = (nextItems: OrderItem[]) => {
    setItems(nextItems);
    if (!isCustomTotal) {
      setTotalPrice(nextItems.reduce((acc, it) => acc + it.totalPrice, 0));
    }
  };

  const addItemFromMenu = (menuItem: SnackMenuItem) => {
    const existingIdx = items.findIndex(it => it.name === menuItem.name && !it.packageGroup);
    if (existingIdx >= 0) {
      const updated = items.map((it, idx) =>
        idx === existingIdx
          ? {
              ...it,
              qty: it.qty + 5,
              totalPrice: (it.qty + 5) * it.pricePerUnit
            }
          : it
      );
      applyItemsUpdate(updated);
    } else {
      const newItem: OrderItem = {
        id: generateUniqueId('it'),
        name: menuItem.name,
        qty: 5,
        pricePerUnit: menuItem.price,
        totalPrice: 5 * menuItem.price
      };
      applyItemsUpdate([...items, newItem]);
    }
  };

  const handleAddCustomItem = () => {
    if (!customName.trim()) return;
    const safeQty = Math.max(1, Number.isFinite(customQty) ? customQty : 1);
    const safePrice = Math.max(0, Number.isFinite(customPrice) ? customPrice : 0);
    const newItem: OrderItem = {
      id: generateUniqueId('it'),
      name: customName.trim(),
      qty: safeQty,
      pricePerUnit: safePrice,
      totalPrice: safeQty * safePrice
    };
    applyItemsUpdate([...items, newItem]);
    setCustomName('');
    setCustomQty(5);
    setCustomPrice(4000);
    setShowCustomItem(false);
  };

  const updateItemQty = (index: number, newQty: number) => {
    if (newQty <= 0) {
      applyItemsUpdate(items.filter((_, idx) => idx !== index));
      return;
    }
    const updated = items.map((it, idx) =>
      idx === index
        ? {
            ...it,
            qty: newQty,
            totalPrice: newQty * it.pricePerUnit
          }
        : it
    );
    applyItemsUpdate(updated);
  };

  const updateItemPrice = (index: number, newPrice: number) => {
    const safePrice = Math.max(0, Number.isFinite(newPrice) ? newPrice : 0);
    const updated = items.map((it, idx) =>
      idx === index
        ? {
            ...it,
            pricePerUnit: safePrice,
            totalPrice: it.qty * safePrice
          }
        : it
    );
    applyItemsUpdate(updated);
  };

  const updateItemMeta = (index: number, field: 'packageGroup' | 'note', value: string) => {
    const updated = items.map((it, idx) =>
      idx === index
        ? {
            ...it,
            [field]: value || undefined
          }
        : it
    );
    setItems(updated);
  };

  const removeItem = (index: number) => {
    applyItemsUpdate(items.filter((_, idx) => idx !== index));
  };

  const handleSave = () => {
    if (!customerName.trim()) {
      alert('Mohon isi nama pemesan');
      return;
    }

    const finalTotal = isCustomTotal
      ? Math.max(0, Number.isFinite(totalPrice) ? totalPrice : 0)
      : calculatedTotal;

    const parsedDp = parseInt(dpInput, 10);
    const finalPaidAmount =
      paymentStatus === 'PAID'
        ? finalTotal
        : paymentStatus === 'DP'
        ? Math.min(finalTotal, Math.max(0, isNaN(parsedDp) ? 0 : parsedDp))
        : 0;

    const orderToSave: Order = {
      id: editOrder ? editOrder.id : generateUniqueId('ord'),
      invoiceNumber: editOrder?.invoiceNumber,
      orderDate,
      deliveryTime: normalizeTime(deliveryTime),
      customerName: customerName.trim(),
      location: location.trim() || '-',
      items,
      totalPrice: finalTotal,
      paymentStatus,
      paidAmount: finalPaidAmount,
      paymentMethod: paymentStatus !== 'UNPAID' ? paymentMethod : undefined,
      paidAt:
        paymentStatus === 'PAID'
          ? editOrder?.paidAt || new Date().toISOString()
          : undefined,
      orderStatus,
      notes: notes.trim() || undefined,
      rawText: editOrder?.rawText,
      createdAt: editOrder ? editOrder.createdAt : new Date().toISOString()
    };

    onSaveOrder(orderToSave);
    onClose();
  };

  const availableCategories: SnackCategory[] = pricelist.some(it => it.category === 'lainnya')
    ? ['asin', 'manis', 'tradisional', 'lainnya']
    : ['asin', 'manis', 'tradisional'];
  const filteredPricelist = pricelist.filter(it => it.category === activeCategory);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white rounded-2xl w-full max-w-lg shadow-xl border border-slate-100 max-h-[92vh] flex flex-col my-auto">
        {/* Header */}
        <div className="p-4 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="p-2 bg-amber-500 text-white rounded-xl">
              <ShoppingBag className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-slate-900 text-base">
                {editOrder ? 'Edit Pesanan' : 'Tambah Pesanan Baru'}
              </h3>
              <p className="text-xs text-slate-500">Isi detail pesanan pelanggan</p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Tutup modal pesanan"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <div className="p-4 space-y-4 overflow-y-auto flex-1">
          {/* Tanggal & Jam */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-[11px] font-bold text-slate-600 block mb-1">Tanggal</label>
              <input
                type="date"
                value={orderDate}
                onChange={e => setOrderDate(e.target.value)}
                className="w-full text-xs p-2.5 rounded-xl border border-slate-200 bg-slate-50 font-medium"
              />
            </div>
            <div>
              <label className="text-[11px] font-bold text-slate-600 block mb-1">Jam Kirim</label>
              <input
                type="text"
                placeholder="06:00"
                value={deliveryTime}
                onChange={e => setDeliveryTime(e.target.value)}
                className="w-full text-xs p-2.5 rounded-xl border border-slate-200 bg-slate-50 font-mono font-bold text-center"
              />
            </div>
          </div>

          {/* Nama & Lokasi */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-[11px] font-bold text-slate-600 block mb-1">Nama Pemesan</label>
              <input
                type="text"
                placeholder="misal: Diaz"
                value={customerName}
                onChange={e => setCustomerName(e.target.value)}
                className="w-full text-xs p-2.5 rounded-xl border border-slate-200 bg-slate-50 font-semibold"
              />
            </div>
            <div>
              <label className="text-[11px] font-bold text-slate-600 block mb-1">Lokasi / Alamat</label>
              <input
                type="text"
                placeholder="misal: Al Amanah"
                value={location}
                onChange={e => setLocation(e.target.value)}
                className="w-full text-xs p-2.5 rounded-xl border border-slate-200 bg-slate-50"
              />
            </div>
          </div>

          {/* Quick Menu Selection */}
          <div className="pt-2 border-t border-slate-100">
            <div className="flex items-center justify-between mb-2 gap-2 flex-wrap">
              <span className="text-xs font-bold text-slate-800">Pilih Menu @rinsky_id (+5 pcs)</span>
              <div className="flex gap-1 text-[10px]">
                {availableCategories.map(cat => (
                  <button
                    key={cat}
                    onClick={() => setActiveCategory(cat)}
                    className={`px-2 py-0.5 rounded-full capitalize font-semibold ${
                      activeCategory === cat
                        ? 'bg-amber-500 text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto p-1.5 bg-slate-50 rounded-xl border border-slate-200">
              {filteredPricelist.map(snack => (
                <button
                  key={snack.id}
                  onClick={() => addItemFromMenu(snack)}
                  className="flex items-center gap-1 bg-white hover:bg-amber-50 border border-slate-200 hover:border-amber-400 px-2 py-1 rounded-lg text-xs font-medium text-slate-800 transition-all active:scale-95"
                >
                  <Plus className="w-3 h-3 text-amber-600" />
                  <span>{snack.name}</span>
                  <span className="text-[10px] text-slate-400">@{formatRupiah(snack.price)}</span>
                </button>
              ))}
            </div>

            <div className="mt-2">
              <button
                type="button"
                onClick={() => setShowCustomItem(prev => !prev)}
                className="text-[11px] font-semibold text-amber-700 hover:text-amber-800 underline"
              >
                {showCustomItem ? 'Tutup item custom' : '+ Tambah item di luar pricelist'}
              </button>

              {showCustomItem && (
                <div className="mt-2 grid grid-cols-12 gap-1.5 bg-amber-50/60 p-2 rounded-xl border border-amber-200">
                  <input
                    type="text"
                    placeholder="Nama kue"
                    value={customName}
                    onChange={e => setCustomName(e.target.value)}
                    className="col-span-5 text-xs p-1.5 rounded-lg border border-slate-200 bg-white"
                  />
                  <input
                    type="number"
                    min={1}
                    placeholder="Qty"
                    value={customQty}
                    onChange={e => setCustomQty(Number(e.target.value))}
                    className="col-span-2 text-xs p-1.5 rounded-lg border border-slate-200 bg-white font-mono text-center"
                  />
                  <input
                    type="number"
                    min={0}
                    placeholder="Harga"
                    value={customPrice}
                    onChange={e => setCustomPrice(Number(e.target.value))}
                    className="col-span-3 text-xs p-1.5 rounded-lg border border-slate-200 bg-white font-mono text-right"
                  />
                  <button
                    type="button"
                    onClick={handleAddCustomItem}
                    className="col-span-2 bg-amber-500 hover:bg-amber-600 text-white rounded-lg text-xs font-bold"
                  >
                    +Add
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Selected Items Table */}
          <div className="pt-2 border-t border-slate-100">
            <span className="text-xs font-bold text-slate-800 block mb-2">
              Rincian Item Pesanan ({items.length})
            </span>

            {items.length === 0 ? (
              <p className="text-xs text-slate-400 italic text-center py-3 bg-slate-50 rounded-xl">
                Belum ada kue dipilih. Klik menu di atas.
              </p>
            ) : (
              <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
                {items.map((it, idx) => (
                  <div key={it.id || idx} className="bg-slate-50 p-2.5 rounded-xl border border-slate-200 text-xs space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="font-semibold text-slate-800 truncate">{it.name}</div>
                        <div className="flex items-center gap-1 text-[10px] text-slate-500 mt-0.5">
                          <span>@Rp</span>
                          <input
                            type="number"
                            min={0}
                            value={it.pricePerUnit}
                            onChange={e => updateItemPrice(idx, Number(e.target.value))}
                            className="w-16 font-mono font-semibold text-slate-700 bg-white border border-slate-200 rounded px-1 py-0.5 text-right"
                          />
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <div className="flex items-center bg-white border border-slate-300 rounded-lg px-1 py-0.5">
                          <button
                            type="button"
                            onClick={() => updateItemQty(idx, it.qty - 5)}
                            className="font-bold text-slate-400 hover:text-slate-700 px-1 text-[10px]"
                          >
                            -5
                          </button>
                          <button
                            type="button"
                            onClick={() => updateItemQty(idx, it.qty - 1)}
                            className="font-bold text-slate-500 hover:text-slate-800 px-1"
                          >
                            -
                          </button>
                          <input
                            type="number"
                            min={1}
                            value={it.qty}
                            onChange={e => updateItemQty(idx, parseInt(e.target.value, 10) || 1)}
                            className="w-10 font-mono font-bold text-amber-700 text-center bg-transparent focus:outline-hidden"
                          />
                          <button
                            type="button"
                            onClick={() => updateItemQty(idx, it.qty + 1)}
                            className="font-bold text-slate-500 hover:text-slate-800 px-1"
                          >
                            +
                          </button>
                          <button
                            type="button"
                            onClick={() => updateItemQty(idx, it.qty + 5)}
                            className="font-bold text-slate-400 hover:text-slate-700 px-1 text-[10px]"
                          >
                            +5
                          </button>
                        </div>

                        <span className="font-mono font-semibold text-slate-700 min-w-[62px] text-right">
                          {formatRupiah(it.totalPrice)}
                        </span>

                        <button
                          type="button"
                          onClick={() => removeItem(idx)}
                          aria-label="Hapus item"
                          className="text-slate-400 hover:text-rose-600 p-1"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-1.5">
                      <input
                        type="text"
                        placeholder="Kemasan (mis: 1 dus / Kue nampan)"
                        value={it.packageGroup || ''}
                        onChange={e => updateItemMeta(idx, 'packageGroup', e.target.value)}
                        className="text-[10px] px-2 py-1 rounded-lg border border-slate-200 bg-white text-slate-700"
                      />
                      <input
                        type="text"
                        placeholder="Catatan item (mis: klo buat / pedas)"
                        value={it.note || ''}
                        onChange={e => updateItemMeta(idx, 'note', e.target.value)}
                        className="text-[10px] px-2 py-1 rounded-lg border border-slate-200 bg-white text-slate-700"
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Total Price, Payment Status & Order Status */}
          <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-100">
            <div>
              <label className="text-[11px] font-bold text-slate-600 block mb-1">
                Total Tagihan (Rp)
              </label>
              <input
                type="number"
                min={0}
                value={totalPrice}
                onChange={e => {
                  setIsCustomTotal(true);
                  setTotalPrice(Number(e.target.value));
                }}
                className="w-full text-xs font-mono font-bold p-2.5 rounded-xl border border-slate-200 bg-slate-50"
              />
              <div className="flex items-center justify-between text-[10px] text-slate-400 mt-0.5">
                <span>Kalkulasi: {formatRupiah(calculatedTotal)}</span>
                {isCustomTotal && totalPrice !== calculatedTotal && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsCustomTotal(false);
                      setTotalPrice(calculatedTotal);
                    }}
                    className="text-amber-600 font-semibold underline"
                  >
                    Reset
                  </button>
                )}
              </div>
            </div>

            <div>
              <label className="text-[11px] font-bold text-slate-600 block mb-1">Status Pembayaran</label>
              <select
                value={paymentStatus}
                onChange={e => setPaymentStatus(e.target.value as PaymentStatus)}
                className="w-full text-xs font-bold p-2.5 rounded-xl border border-slate-200 bg-slate-50"
              >
                <option value="UNPAID">🔴 Belum Bayar</option>
                <option value="DP">🟡 DP (Uang Muka)</option>
                <option value="PAID">🟢 Lunas</option>
              </select>
            </div>
          </div>

          {/* Payment Details & Order Status */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-[11px] font-bold text-slate-600 block mb-1">Status Pengerjaan</label>
              <select
                value={orderStatus}
                onChange={e => setOrderStatus(e.target.value as OrderStatus)}
                className="w-full text-xs font-bold p-2.5 rounded-xl border border-slate-200 bg-slate-50"
              >
                <option value="PENDING">⏳ Belum Dibuat</option>
                <option value="IN_PRODUCTION">👨‍🍳 Sedang Dibuat</option>
                <option value="READY">📦 Siap Antar</option>
                <option value="COMPLETED">✅ Selesai</option>
                <option value="CANCELLED">❌ Dibatalkan</option>
              </select>
            </div>

            {paymentStatus !== 'UNPAID' ? (
              <div>
                <label className="text-[11px] font-bold text-slate-600 block mb-1">Metode Bayar</label>
                <select
                  value={paymentMethod}
                  onChange={e => setPaymentMethod(e.target.value)}
                  className="w-full text-xs font-semibold p-2.5 rounded-xl border border-slate-200 bg-slate-50"
                >
                  {PAYMENT_METHODS.map(m => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div />
            )}
          </div>

          {paymentStatus === 'DP' && (
            <div>
              <label className="text-[11px] font-bold text-slate-600 block mb-1">
                Nominal DP Sudah Dibayar (Rp)
              </label>
              <input
                type="number"
                min={0}
                max={totalPrice}
                placeholder={`Misal: ${Math.round((isCustomTotal ? totalPrice : calculatedTotal) / 2)}`}
                value={dpInput}
                onChange={e => setDpInput(e.target.value)}
                className="w-full text-xs font-mono font-bold p-2.5 rounded-xl border border-amber-300 bg-amber-50/40"
              />
            </div>
          )}

          {/* Notes */}
          <div>
            <label className="text-[11px] font-bold text-slate-600 block mb-1">Catatan Khusus</label>
            <input
              type="text"
              placeholder="misal: 1 dus isi 5 ketan, risol, talam / cabe dipisah"
              value={notes}
              onChange={e => setNotes(e.target.value)}
              className="w-full text-xs p-2.5 rounded-xl border border-slate-200 bg-slate-50"
            />
          </div>
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-slate-100 flex items-center justify-end gap-2 bg-slate-50 rounded-b-2xl">
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-200"
          >
            Batal
          </button>
          <button
            onClick={handleSave}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-amber-500 hover:bg-amber-600 text-white shadow-xs active:scale-95 transition-all"
          >
            <Check className="w-4 h-4" />
            <span>{editOrder ? 'Simpan Perubahan' : 'Buat Pesanan'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};

export const NewOrderModal: React.FC<NewOrderModalProps> = ({
  isOpen,
  onClose,
  onSaveOrder,
  editOrder,
  defaultDate,
  pricelist
}) => {
  if (!isOpen) return null;

  return (
    <NewOrderModalContent
      key={editOrder ? editOrder.id : `new-${defaultDate}`}
      onClose={onClose}
      onSaveOrder={onSaveOrder}
      editOrder={editOrder}
      defaultDate={defaultDate}
      pricelist={pricelist}
    />
  );
};

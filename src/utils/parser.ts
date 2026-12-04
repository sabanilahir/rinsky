import { Order, OrderItem, PaymentStatus, SnackMenuItem } from '../types/order';
import { matchSnackItem } from './matcher';
import { generateUniqueId, getTodayDateStr, parseLocalDate } from './date';

// Helper to format date "Selasa, 24 November" or "24/11/2026" to "2026-11-24"
export function parseDateHeader(
  text: string,
  referenceYear = new Date().getFullYear()
): string | null {
  const monthMap: Record<string, string> = {
    januari: '01', jan: '01',
    februari: '02', feb: '02',
    maret: '03', mar: '03',
    april: '04', apr: '04',
    mei: '05', may: '05',
    juni: '06', jun: '06',
    juli: '07', jul: '07',
    agustus: '08', agu: '08', ags: '08', aug: '08',
    september: '09', sep: '09', sept: '09',
    oktober: '10', okt: '10', oct: '10',
    november: '11', nov: '11',
    desember: '12', des: '12', dec: '12'
  };

  const clean = text.toLowerCase().trim();

  // Format: "Selasa, 24 November" or "24 November 2026"
  const textDateMatch = clean.match(/\b(\d{1,2})\s+([a-z]+)(?:\s+(20\d{2}))?\b/);
  if (textDateMatch) {
    const dayNum = parseInt(textDateMatch[1], 10);
    const monthStr = textDateMatch[2];
    const month = monthMap[monthStr];
    const year = textDateMatch[3] || String(referenceYear);
    if (month && dayNum >= 1 && dayNum <= 31) {
      const candidate = `${year}-${month}-${String(dayNum).padStart(2, '0')}`;
      if (parseLocalDate(candidate)) return candidate;
    }
  }

  // Format: "24/11/2026" or "24-11-2026" (only when line looks like a standalone date header)
  const numericDateMatch = clean.match(/^(?:[a-z]+,\s*)?(\d{1,2})[/-](\d{1,2})(?:[/-](20\d{2}))?$/);
  if (numericDateMatch) {
    const day = numericDateMatch[1].padStart(2, '0');
    const month = numericDateMatch[2].padStart(2, '0');
    const year = numericDateMatch[3] || String(referenceYear);
    const candidate = `${year}-${month}-${day}`;
    if (parseLocalDate(candidate)) return candidate;
  }

  return null;
}

// Normalize time: "jam 6" -> "06:00", "jam 6.30" -> "06:30", "06.30" -> "06:30", "jam 19" -> "19:00"
export function normalizeTime(raw: string): string {
  const clean = raw
    .toLowerCase()
    .replace(/\b(jam|pukul|pkl|wib|wita|wit)\b/g, '')
    .trim();
  const parts = clean.split(/[.:]/);
  let hours = parseInt(parts[0], 10);
  let minutes = parts[1] ? parseInt(parts[1], 10) : 0;

  if (isNaN(hours)) return '06:00';
  if (isNaN(minutes)) minutes = 0;

  hours = Math.min(23, Math.max(0, hours));
  minutes = Math.min(59, Math.max(0, minutes));

  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

// Normalize price text: "20k" -> 20000, "20rb" -> 20000, "1.5k" -> 1500, "160.000" -> 160000
export function parsePriceText(raw: string): number {
  let clean = raw.toLowerCase().replace(/rp|\s|=/g, '').trim();
  if (clean.endsWith('ribu')) {
    clean = clean.slice(0, -4) + 'k';
  } else if (clean.endsWith('rb')) {
    clean = clean.slice(0, -2) + 'k';
  }

  if (clean.endsWith('k')) {
    const numStr = clean.slice(0, -1).replace(',', '.');
    const num = parseFloat(numStr);
    return isNaN(num) ? 0 : Math.round(num * 1000);
  }

  clean = clean.replace(/[.,]/g, '');
  const num = parseInt(clean, 10);
  return isNaN(num) ? 0 : num;
}

const HONORIFICS = new Set([
  'bu', 'ibu', 'pak', 'bpk', 'bapak', 'kak', 'mbak', 'mas', 'teh', 'bang', 'om', 'tante', 'dr', 'dok'
]);

function splitCustomerAndLocation(rawNameLoc: string): { customerName: string; location: string } {
  const trimmed = rawNameLoc.trim();
  if (!trimmed) return { customerName: 'Pelanggan', location: '-' };

  // Pattern: "Ibu Rina (Gis)"
  const parenMatch = trimmed.match(/^(.+?)\s*\(([^)]+)\)\s*$/);
  if (parenMatch) {
    return {
      customerName: parenMatch[1].trim() || 'Pelanggan',
      location: parenMatch[2].trim() || '-'
    };
  }

  // Pattern: "Bu Sari - Al Amanah" or "Bu Sari @ Gis" or "Bu Sari / Gis"
  const sepMatch = trimmed.match(/^(.+?)\s*(?:-|@|\/)\s*(.+)$/);
  if (sepMatch) {
    return {
      customerName: sepMatch[1].trim() || 'Pelanggan',
      location: sepMatch[2].trim() || '-'
    };
  }

  const parts = trimmed.split(/\s+/);
  if (parts.length >= 2 && HONORIFICS.has(parts[0].toLowerCase())) {
    return {
      customerName: `${parts[0]} ${parts[1]}`,
      location: parts.slice(2).join(' ') || '-'
    };
  }

  return {
    customerName: parts[0] || 'Pelanggan',
    location: parts.slice(1).join(' ') || '-'
  };
}

export function parseRawOrdersText(
  rawText: string,
  pricelist: SnackMenuItem[],
  defaultDate = getTodayDateStr()
): Order[] {
  const lines = rawText.split('\n').map(l => l.trim());
  const parsedOrders: Order[] = [];

  const parsedDefaultYear = parseInt(defaultDate.slice(0, 4), 10);
  const referenceYear = isNaN(parsedDefaultYear) ? new Date().getFullYear() : parsedDefaultYear;

  let currentDate = defaultDate;
  let currentOrder: Partial<Order> | null = null;
  let currentItems: OrderItem[] = [];
  let currentPackageGroup: string | undefined = undefined;
  let rawOrderBuffer: string[] = [];

  const finishCurrentOrder = () => {
    if (currentOrder && currentOrder.customerName) {
      const calculatedTotal = currentItems.reduce((acc, it) => acc + it.totalPrice, 0);
      const finalPrice =
        currentOrder.totalPrice && currentOrder.totalPrice > 0
          ? currentOrder.totalPrice
          : calculatedTotal;

      const paymentStatus: PaymentStatus =
        currentOrder.paymentStatus || (currentOrder.totalPrice ? 'PAID' : 'UNPAID');

      parsedOrders.push({
        id: generateUniqueId('ord'),
        orderDate: currentOrder.orderDate || currentDate,
        deliveryTime: currentOrder.deliveryTime || '06:00',
        customerName: currentOrder.customerName,
        location: currentOrder.location || '-',
        items: [...currentItems],
        totalPrice: finalPrice,
        paymentStatus,
        paidAmount:
          paymentStatus === 'PAID'
            ? finalPrice
            : paymentStatus === 'DP'
            ? currentOrder.paidAmount || 0
            : 0,
        orderStatus: 'PENDING',
        notes: currentOrder.notes,
        rawText: rawOrderBuffer.join('\n'),
        createdAt: new Date().toISOString()
      });
    }
    currentOrder = null;
    currentItems = [];
    currentPackageGroup = undefined;
    rawOrderBuffer = [];
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line) {
      if (currentPackageGroup) {
        currentPackageGroup = undefined;
      }
      continue;
    }

    // Check if line is a Date Header (e.g. "Selasa, 24 November" or "Rabu, 25 November")
    const detectedDate = parseDateHeader(line, referenceYear);
    if (detectedDate) {
      finishCurrentOrder();
      currentDate = detectedDate;
      continue;
    }

    // Check explicit note lines within an active order before header matching
    if (currentOrder) {
      const noteLineMatch = line.match(/^(?:catatan|ket|keterangan|note|nb)\s*[:=-]\s*(.+)$/i);
      if (noteLineMatch) {
        rawOrderBuffer.push(line);
        const noteText = noteLineMatch[1].trim();
        currentOrder.notes = currentOrder.notes ? `${currentOrder.notes}; ${noteText}` : noteText;
        continue;
      }
    }

    // Check if line is an Order Header e.g.:
    // "1.Diaz Al Amanah jam 6= 20k"
    // "1.Kiran panser jam 6.30"
    // "1. Bu Sari - Cipayung 06.30 = Rp 150.000"
    const headerRegex =
      /^(\d+[.)]\s*)?(.+?)\s+((?:jam|pukul|pkl)\s*\d{1,2}(?:[.:]\d{1,2})?|\d{1,2}[.:]\d{2})(?:\s*(?:wib|wita|wit))?(?:\s*=\s*(?:rp\s*)?([0-9.,]+(?:\s*(?:k|rb|ribu))?))?$/i;
    const headerMatch = line.match(headerRegex);

    if (headerMatch) {
      finishCurrentOrder();
      rawOrderBuffer.push(line);

      const rawNameLoc = headerMatch[2].trim();
      const rawTime = headerMatch[3].trim();
      const rawPrice = headerMatch[4]?.trim();

      const { customerName, location } = splitCustomerAndLocation(rawNameLoc);
      const deliveryTime = normalizeTime(rawTime);
      const totalPrice = rawPrice ? parsePriceText(rawPrice) : 0;

      currentOrder = {
        orderDate: currentDate,
        customerName,
        location,
        deliveryTime,
        totalPrice,
        paymentStatus: totalPrice > 0 ? 'PAID' : 'UNPAID'
      };
      continue;
    }

    if (!currentOrder) {
      continue;
    }

    rawOrderBuffer.push(line);

    // Check standalone payment indicator e.g. "Lunas" or "DP 50k"
    if (/^lunas$/i.test(line)) {
      currentOrder.paymentStatus = 'PAID';
      continue;
    }
    const dpMatch = line.match(/^dp\s*(?:rp\s*)?([0-9.,]+(?:\s*(?:k|rb|ribu))?)$/i);
    if (dpMatch) {
      currentOrder.paymentStatus = 'DP';
      currentOrder.paidAmount = parsePriceText(dpMatch[1]);
      continue;
    }

    // Check package indicator line e.g. "1 dus", "2 dus", "snack box", "box"
    const packageGroupMatch = line.match(/^(\d+\s*(?:dus|box|nampan)|snack\s*box|box)$/i);
    if (packageGroupMatch) {
      currentPackageGroup = packageGroupMatch[0];
      continue;
    }

    // Check inline package e.g. "Kue nampan ( 15 martabak, 15 ketan srundeng)"
    const nampanMatch = line.match(/(?:(\d+)\s*)?(?:kue\s*)?nampan\s*\(\s*(.*?)\s*\)/i);
    if (nampanMatch) {
      const groupName = nampanMatch[1] ? `${nampanMatch[1]} Kue nampan` : 'Kue nampan';
      const innerItems = nampanMatch[2].split(/[,+]/);
      for (const rawSubItem of innerItems) {
        const cleanedSub = rawSubItem.trim();
        if (cleanedSub) {
          parseAndAddItem(cleanedSub, pricelist, currentItems, groupName);
        }
      }
      continue;
    }

    // Standard item line
    parseAndAddItem(line, pricelist, currentItems, currentPackageGroup);
  }

  finishCurrentOrder();
  return parsedOrders;
}

function stripUnitPrefix(note?: string): string | undefined {
  if (!note) return undefined;
  let cleaned = note.replace(/^(?:pcs|buah|biji|bj)\b[\s,-]*/i, '').trim();
  const wrappedParen = cleaned.match(/^\(([^)]+)\)$/);
  if (wrappedParen) {
    cleaned = wrappedParen[1].trim();
  }
  return cleaned || undefined;
}

function parseAndAddItem(
  line: string,
  pricelist: SnackMenuItem[],
  itemsList: OrderItem[],
  packageGroup?: string
) {
  let itemName = '';
  let qty = 1;
  let customNote: string | undefined;

  // Format A: "Pastel x 5", "Pastel x5", "Arem2 10", "Talam 20 klo buat", "Tahu isi (pedas) 10"
  const fmtNameFirst = line.match(
    /^([A-Za-z][A-Za-z0-9\s/()-]*?)(?:\s+|\s*[x=]\s*)(\d+)(?:\s+(.*))?$/i
  );
  // Format B: "15 martabak", "5x Pastel", "5xPastel", "10 pcs Pastel (pedas)"
  const fmtQtyFirst = line.match(
    /^(\d+)\s*(?:x\s*|(?:pcs|buah|biji|bj)\b\s*|\s+)([A-Za-z][A-Za-z0-9\s/-]*?)(?:\s*\(([^)]+)\))?$/i
  );

  if (fmtQtyFirst) {
    qty = parseInt(fmtQtyFirst[1], 10);
    itemName = fmtQtyFirst[2].trim();
    customNote = fmtQtyFirst[3]?.trim();
  } else if (fmtNameFirst) {
    itemName = fmtNameFirst[1].trim();
    qty = parseInt(fmtNameFirst[2], 10);
    customNote = stripUnitPrefix(fmtNameFirst[3]?.trim());
  } else {
    itemName = line.trim();
    qty = 1;
  }

  // Extract inline parenthetical note from itemName if present e.g. "Tahu isi (pedas)"
  const inlineParenNote = itemName.match(/^(.+?)\s*\(([^)]+)\)\s*$/);
  if (inlineParenNote) {
    itemName = inlineParenNote[1].trim();
    customNote = customNote ? `${inlineParenNote[2].trim()}, ${customNote}` : inlineParenNote[2].trim();
  }

  const { item, detectedNote } = matchSnackItem(itemName, pricelist);
  const finalName = item ? item.name : itemName;
  const unitPrice = item ? item.price : 0;
  const safeQty = isNaN(qty) || qty <= 0 ? 1 : qty;
  const note = customNote || detectedNote;

  itemsList.push({
    id: generateUniqueId('item'),
    name: finalName,
    qty: safeQty,
    pricePerUnit: unitPrice,
    totalPrice: safeQty * unitPrice,
    packageGroup,
    note
  });
}

import { Order } from '../types/order';
import { addDaysToDateStr, formatLocalYMD, parseLocalDate } from './date';

export interface SalesSummary {
  orderCount: number;
  totalPcs: number;
  totalOmset: number;
  collected: number;
  unpaid: number;
}

export interface DailyReportRow extends SalesSummary {
  date: string;
  shortLabel: string;
}

export interface WeeklyReportRow extends SalesSummary {
  weekIndex: number;
  start: string;
  end: string;
  label: string;
}

export interface TopItemRow {
  name: string;
  qty: number;
  revenue: number;
}

export interface MonthlySalesReport extends SalesSummary {
  monthKey: string; // YYYY-MM
  monthLabel: string;
  weeklyBreakdown: WeeklyReportRow[];
  dailyBreakdown: DailyReportRow[];
  topItems: TopItemRow[];
}

export interface FullSalesReport {
  daily: SalesSummary & { date: string };
  weekly: SalesSummary & { start: string; end: string; label: string; days: DailyReportRow[] };
  monthly: MonthlySalesReport;
  availableMonths: string[];
  allTimeOmset: number;
}

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const FULL_MONTHS = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
];
const SHORT_DAYS = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];

export function getCollectedAmount(order: Order): number {
  if (order.paymentStatus === 'PAID') return order.totalPrice;
  if (order.paymentStatus === 'DP') {
    return Math.min(order.totalPrice, Math.max(0, order.paidAmount || 0));
  }
  return 0;
}

export function summarizeOrders(orders: Order[]): SalesSummary {
  let totalPcs = 0;
  let totalOmset = 0;
  let collected = 0;

  for (const ord of orders) {
    totalOmset += ord.totalPrice;
    collected += getCollectedAmount(ord);
    for (const it of ord.items) {
      totalPcs += it.qty;
    }
  }

  return {
    orderCount: orders.length,
    totalPcs,
    totalOmset,
    collected,
    unpaid: Math.max(0, totalOmset - collected)
  };
}

export function formatShortRangeLabel(startStr: string, endStr: string): string {
  const start = parseLocalDate(startStr);
  const end = parseLocalDate(endStr);
  if (!start || !end) return `${startStr} - ${endStr}`;

  const sDay = start.getDate();
  const sMon = SHORT_MONTHS[start.getMonth()];
  const eDay = end.getDate();
  const eMon = SHORT_MONTHS[end.getMonth()];
  const eYear = end.getFullYear();

  if (start.getMonth() === end.getMonth() && start.getFullYear() === end.getFullYear()) {
    return `${sDay}–${eDay} ${eMon} ${eYear}`;
  }
  return `${sDay} ${sMon}–${eDay} ${eMon} ${eYear}`;
}

export function formatMonthLabel(monthKey: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(monthKey);
  if (!match) return monthKey;
  const year = match[1];
  const monthIdx = parseInt(match[2], 10) - 1;
  return `${FULL_MONTHS[monthIdx] || match[2]} ${year}`;
}

export function shiftMonthKey(monthKey: string, delta: number): string {
  const match = /^(\d{4})-(\d{2})$/.exec(monthKey);
  if (!match) return monthKey;
  const year = parseInt(match[1], 10);
  const monthIdx = parseInt(match[2], 10) - 1;
  const shifted = new Date(year, monthIdx + delta, 1);
  return `${shifted.getFullYear()}-${String(shifted.getMonth() + 1).padStart(2, '0')}`;
}

export function getMondayOfWeek(dateStr: string): string {
  const dateObj = parseLocalDate(dateStr) || new Date();
  const day = dateObj.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  const monday = new Date(dateObj.getFullYear(), dateObj.getMonth(), dateObj.getDate() + diff);
  return formatLocalYMD(monday);
}

function getShortDayLabel(dateStr: string): string {
  const d = parseLocalDate(dateStr);
  if (!d) return dateStr;
  return `${SHORT_DAYS[d.getDay()]} ${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function buildSalesReport(
  orders: Order[],
  selectedDate: string,
  selectedMonth?: string
): FullSalesReport {
  const activeOrders = orders.filter(o => o.orderStatus !== 'CANCELLED');
  const monthKey = selectedMonth || selectedDate.slice(0, 7);

  // 1. Daily
  const dailyOrders = activeOrders.filter(o => o.orderDate === selectedDate);
  const daily = {
    date: selectedDate,
    ...summarizeOrders(dailyOrders)
  };

  // 2. Weekly (Monday to Sunday containing selectedDate)
  const weekStart = getMondayOfWeek(selectedDate);
  const weekEnd = addDaysToDateStr(weekStart, 6);
  const weekOrders = activeOrders.filter(o => o.orderDate >= weekStart && o.orderDate <= weekEnd);
  const weekDays: DailyReportRow[] = [];
  for (let i = 0; i < 7; i++) {
    const dStr = addDaysToDateStr(weekStart, i);
    const dayOrds = weekOrders.filter(o => o.orderDate === dStr);
    weekDays.push({
      date: dStr,
      shortLabel: getShortDayLabel(dStr),
      ...summarizeOrders(dayOrds)
    });
  }
  const weekly = {
    start: weekStart,
    end: weekEnd,
    label: formatShortRangeLabel(weekStart, weekEnd),
    days: weekDays,
    ...summarizeOrders(weekOrders)
  };

  // 3. Monthly
  const monthOrders = activeOrders.filter(o => o.orderDate.startsWith(monthKey));
  const monthSummary = summarizeOrders(monthOrders);

  // Weekly breakdown inside selected month (bucketed into calendar weeks 1-7, 8-14, 15-21, 22-28, 29-end or Mon-Sun clipped to month)
  const matchMonth = /^(\d{4})-(\d{2})$/.exec(monthKey);
  const weeklyBreakdown: WeeklyReportRow[] = [];
  if (matchMonth) {
    const y = parseInt(matchMonth[1], 10);
    const m = parseInt(matchMonth[2], 10);
    const lastDayNum = new Date(y, m, 0).getDate();
    const monthStart = `${monthKey}-01`;
    const monthEnd = `${monthKey}-${String(lastDayNum).padStart(2, '0')}`;

    let cursor = monthStart;
    let weekIndex = 1;
    while (cursor <= monthEnd) {
      const parsedCursor = parseLocalDate(cursor)!;
      const dayOfWeek = parsedCursor.getDay();
      const daysUntilSunday = dayOfWeek === 0 ? 0 : 7 - dayOfWeek;
      const rawEnd = addDaysToDateStr(cursor, daysUntilSunday);
      const clippedEnd = rawEnd > monthEnd ? monthEnd : rawEnd;

      const wOrders = monthOrders.filter(o => o.orderDate >= cursor && o.orderDate <= clippedEnd);
      weeklyBreakdown.push({
        weekIndex,
        start: cursor,
        end: clippedEnd,
        label: `Minggu ${weekIndex} (${formatShortRangeLabel(cursor, clippedEnd)})`,
        ...summarizeOrders(wOrders)
      });

      cursor = addDaysToDateStr(clippedEnd, 1);
      weekIndex++;
    }
  }

  // Daily breakdown inside selected month (dates that have orders)
  const monthDates = Array.from(new Set(monthOrders.map(o => o.orderDate))).sort();
  const dailyBreakdown: DailyReportRow[] = monthDates.map(dStr => ({
    date: dStr,
    shortLabel: getShortDayLabel(dStr),
    ...summarizeOrders(monthOrders.filter(o => o.orderDate === dStr))
  }));

  // Top 5 items in selected month
  const itemTotals = new Map<string, TopItemRow>();
  for (const ord of monthOrders) {
    for (const it of ord.items) {
      const existing = itemTotals.get(it.name) || { name: it.name, qty: 0, revenue: 0 };
      existing.qty += it.qty;
      existing.revenue += it.totalPrice;
      itemTotals.set(it.name, existing);
    }
  }
  const topItems = Array.from(itemTotals.values())
    .sort((a, b) => b.qty - a.qty || b.revenue - a.revenue)
    .slice(0, 5);

  const availableMonths = Array.from(
    new Set([monthKey, selectedDate.slice(0, 7), ...activeOrders.map(o => o.orderDate.slice(0, 7))])
  ).sort();

  const allTimeOmset = activeOrders.reduce((acc, o) => acc + o.totalPrice, 0);

  return {
    daily,
    weekly,
    monthly: {
      monthKey,
      monthLabel: formatMonthLabel(monthKey),
      weeklyBreakdown,
      dailyBreakdown,
      topItems,
      ...monthSummary
    },
    availableMonths,
    allTimeOmset
  };
}

import { INITIAL_PRICELIST } from './data/initialPricelist';
import { matchSnackItem } from './utils/matcher';
import { parseRawOrdersText, parsePriceText } from './utils/parser';
import { addDaysToDateStr, formatDateIndo } from './utils/date';
import { computeReminderDate, getUpcomingReminders } from './utils/notifications';
import { buildSalesReport } from './utils/reports';
import { generateKitchenSummaryText, generateDeliveryScheduleText, generateMonthlyReportText } from './utils/whatsapp';

console.log('====================================================');
console.log('🧪 TESTING RINSKY ORDER APP LOGIC & SMART PARSER');
console.log('====================================================\n');

let hasFailure = false;
const assert = (cond: boolean, okMsg: string, failMsg: string) => {
  if (cond) {
    console.log(`  ✅ ${okMsg}`);
  } else {
    console.error(`  ❌ ${failMsg}`);
    hasFailure = true;
  }
};

// 1. Test Alias Matching
console.log('1. Testing Alias Matcher:');
const testCases = [
  { raw: 'Sosol', expected: 'Sosis solo' },
  { raw: 'Ragout', expected: 'Risol Ragout' },
  { raw: 'Risol rogout', expected: 'Risol Ragout' },
  { raw: 'Brownis milo', expected: 'Brownis Cup' },
  { raw: 'Mercon', expected: 'Risol Mercon' },
  { raw: 'Ketan serundeng', expected: 'Ketan srundeng' },
  { raw: 'Martabak mix', expected: 'Martabak manis' },
  { raw: 'Talam', expected: 'Kue talam' },
  { raw: 'Lemper', expected: 'Lemper ayam' },
  { raw: 'Arem2', expected: 'Arem Arem' },
  { raw: 'Risol', expected: 'Risol Ragout' },
  { raw: 'Risol beef', expected: 'Risol Beef Mayo' },
  { raw: 'Kue Lumpur', expected: null }
];

for (const tc of testCases) {
  const { item, detectedNote } = matchSnackItem(tc.raw, INITIAL_PRICELIST);
  const matchedName = item ? item.name : null;
  assert(
    matchedName === tc.expected,
    `"${tc.raw}" -> "${matchedName}" (Note: ${detectedNote || '-'})`,
    `"${tc.raw}" expected "${tc.expected}", got "${matchedName}"`
  );
}

// 2. Test Smart Paste with original 24 & 25 Nov data
console.log('\n2. Testing Smart Paste Parser with 24 & 25 Nov Data:');
const rawInput = `Selasa, 24 November
1.Diaz Al Amanah jam 6= 20k
Pastel 5

2.Lutfiah Gis jam 11= 390k
Pastel 25
Ragout 25
Lemper 25
Martabak mix 25

3.Asri Gis jam 12=160k
Pastel 20
Sosol 20

4.Fani Cipayung residence jam 19= 360k
Brownis milo 80


Rabu, 25 November
1.Kiran panser jam 6.30
Kue nampan ( 15 martabak, 15 ketan srundeng) 

2.Rully jam 6
Risol rogout 20
Talam 20 klo buat 
Ketan serundeng 20

 1 dus 
Ketan serundeng 5
Risol 5
Talam 5

3.Yoland CGV jam 6.30=40k
Mercon 10`;

const parsed = parseRawOrdersText(rawInput, INITIAL_PRICELIST, '2026-11-24');
assert(parsed.length === 7, `Berhasil mengekstrak 7 pesanan`, `Expected 7 orders, got ${parsed.length}`);

// 3. Test Kitchen Summary Calculation for 24 Nov
console.log('\n3. Testing Kitchen Aggregation for Selasa, 24 Nov:');
const nov24Orders = parsed.filter(o => o.orderDate === '2026-11-24');
const itemCounts24: Record<string, number> = {};
nov24Orders.forEach(o => {
  o.items.forEach(it => {
    itemCounts24[it.name] = (itemCounts24[it.name] || 0) + it.qty;
  });
});

assert(
  itemCounts24['Pastel'] === 50,
  'Pastel 24 Nov PAS 50 pcs (5 + 25 + 20)',
  `Pastel 24 Nov mismatch: expected 50, got ${itemCounts24['Pastel']}`
);

// 4. Test Kitchen Summary Calculation for 25 Nov (includes nampan + dus)
console.log('\n4. Testing Kitchen Aggregation for Rabu, 25 Nov:');
const nov25Orders = parsed.filter(o => o.orderDate === '2026-11-25');
const itemCounts25: Record<string, number> = {};
nov25Orders.forEach(o => {
  o.items.forEach(it => {
    itemCounts25[it.name] = (itemCounts25[it.name] || 0) + it.qty;
  });
});

assert(
  itemCounts25['Ketan srundeng'] === 40,
  'Ketan srundeng 25 Nov PAS 40 pcs (15 nampan + 20 satuan + 5 dus)',
  `Ketan srundeng mismatch: expected 40, got ${itemCounts25['Ketan srundeng']}`
);
assert(
  itemCounts25['Risol Ragout'] === 25,
  'Risol Ragout 25 Nov PAS 25 pcs (20 satuan + 5 dus)',
  `Risol Ragout mismatch: expected 25, got ${itemCounts25['Risol Ragout']}`
);
assert(
  itemCounts25['Kue talam'] === 25,
  'Kue talam 25 Nov PAS 25 pcs (20 satuan + 5 dus)',
  `Kue talam mismatch: expected 25, got ${itemCounts25['Kue talam']}`
);

// 5. Test New Extended Formats & Date Helpers
console.log('\n5. Testing Extended Formats, Price Parser, WhatsApp & Date Helpers:');
assert(parsePriceText('20rb') === 20000, 'parsePriceText("20rb") === 20000', 'parsePriceText("20rb") failed');
assert(parsePriceText('1,5k') === 1500, 'parsePriceText("1,5k") === 1500', 'parsePriceText("1,5k") failed');
assert(parsePriceText('Rp 160.000') === 160000, 'parsePriceText("Rp 160.000") === 160000', 'parsePriceText("Rp 160.000") failed');

assert(addDaysToDateStr('2026-11-24', 1) === '2026-11-25', 'addDaysToDateStr(+1) works cleanly', 'addDaysToDateStr(+1) failed');
assert(addDaysToDateStr('2026-11-24', -1) === '2026-11-23', 'addDaysToDateStr(-1) works cleanly', 'addDaysToDateStr(-1) failed');
assert(formatDateIndo('2026-11-24') === 'Selasa, 24 November 2026', 'formatDateIndo("2026-11-24") correct', 'formatDateIndo failed');

const extendedInput = `05/12/2026
1. Bu Sari - Cipayung 06.30 wib = Rp 150.000
Arem2 10
5xPastel
Kue Lumpur 5
DP 50k
Catatan: cabe dipisah jam 06.30`;

const extParsed = parseRawOrdersText(extendedInput, INITIAL_PRICELIST);
assert(extParsed.length === 1, 'Extended format extracted 1 order', `Expected 1 order, got ${extParsed.length}`);
if (extParsed[0]) {
  const ord = extParsed[0];
  assert(ord.orderDate === '2026-12-05', `Parsed numeric date ${ord.orderDate}`, `Wrong date ${ord.orderDate}`);
  assert(ord.customerName === 'Bu Sari', `Parsed name "${ord.customerName}"`, `Wrong name "${ord.customerName}"`);
  assert(ord.location === 'Cipayung', `Parsed location "${ord.location}"`, `Wrong location "${ord.location}"`);
  assert(ord.deliveryTime === '06:30', `Parsed time ${ord.deliveryTime}`, `Wrong time ${ord.deliveryTime}`);
  assert(ord.paymentStatus === 'DP' && ord.paidAmount === 50000, 'Parsed DP 50k', `Wrong DP ${ord.paymentStatus}/${ord.paidAmount}`);
  assert(ord.notes === 'cabe dipisah jam 06.30', `Parsed notes "${ord.notes}"`, `Wrong notes "${ord.notes}"`);
  assert(ord.items.length === 3, `Parsed 3 items`, `Expected 3 items, got ${ord.items.length}`);
  assert(ord.items[0]?.name === 'Arem Arem' && ord.items[0]?.qty === 10, 'Arem2 10 -> Arem Arem 10x', 'Arem2 10 failed');
  assert(ord.items[1]?.name === 'Pastel' && ord.items[1]?.qty === 5, '5xPastel -> Pastel 5x', '5xPastel failed');
  assert(ord.items[2]?.name === 'Kue Lumpur' && ord.items[2]?.pricePerUnit === 0, 'Unmatched Kue Lumpur has price 0', 'Unmatched price check failed');
}

const kitchenSummary = generateKitchenSummaryText('2026-11-24', []);
const deliveryText = generateDeliveryScheduleText('2026-11-24', [
  ...nov24Orders,
  { ...nov24Orders[0], id: 'cancelled-1', customerName: 'BatalTest', orderStatus: 'CANCELLED' }
]);
assert(kitchenSummary.includes('Selasa, 24 November 2026'), 'Kitchen summary header valid', 'Kitchen summary header failed');
assert(!deliveryText.includes('BatalTest'), 'Cancelled orders excluded from delivery WA text', 'Cancelled order leaked into delivery text');

// 6. Test Reminder Time Calculations
console.log('\n6. Testing Delivery Reminder Calculations:');
const remDate = computeReminderDate('2026-12-05', '06:30', 60);
assert(
  !!remDate && remDate.getHours() === 5 && remDate.getMinutes() === 30,
  'Reminder 60m before 06:30 triggers at 05:30',
  'Reminder calculation failed'
);
const upcomingList = getUpcomingReminders(
  [
    { ...nov24Orders[0], id: 'rem-1', orderDate: '2026-12-05', deliveryTime: '08:00', orderStatus: 'PENDING' },
    { ...nov24Orders[0], id: 'rem-2', orderDate: '2026-12-05', deliveryTime: '08:00', orderStatus: 'CANCELLED' },
    { ...nov24Orders[0], id: 'rem-3', orderDate: '2026-12-05', deliveryTime: '08:00', orderStatus: 'COMPLETED' }
  ],
  60,
  new Date(2026, 11, 5, 6, 0, 0).getTime()
);
assert(
  upcomingList.length === 1 && upcomingList[0].orderId === 'rem-1',
  'Only active non-completed/non-cancelled upcoming order scheduled',
  `Expected 1 upcoming reminder, got ${upcomingList.length}`
);

// 7. Test Daily, Weekly & Monthly Sales Report
console.log('\n7. Testing Daily, Weekly & Monthly Sales Reports:');
const reportSample = buildSalesReport(
  [
    ...parsed,
    { ...nov24Orders[0], id: 'cancel-nov', orderStatus: 'CANCELLED', totalPrice: 999000 }
  ],
  '2026-11-24',
  '2026-11'
);
assert(
  reportSample.daily.totalOmset === 930000,
  'Daily 24 Nov omset === 930000 (excluding cancelled)',
  `Expected daily 930000, got ${reportSample.daily.totalOmset}`
);
assert(
  reportSample.weekly.totalOmset === 1362500,
  'Weekly (23-29 Nov) omset === 1362500',
  `Expected weekly 1362500, got ${reportSample.weekly.totalOmset}`
);
assert(
  reportSample.monthly.totalOmset === 1362500 && reportSample.monthly.orderCount === 7,
  'Monthly Nov 2026 omset === 1362500 across 7 orders',
  `Expected monthly 1362500/7, got ${reportSample.monthly.totalOmset}/${reportSample.monthly.orderCount}`
);
assert(
  reportSample.monthly.weeklyBreakdown.length >= 4 && reportSample.monthly.dailyBreakdown.length === 2,
  'Monthly report contains weekly buckets & 2 active days',
  'Monthly breakdown buckets failed'
);
const monthlyText = generateMonthlyReportText(reportSample.monthly);
assert(
  monthlyText.includes('November 2026') && monthlyText.includes('1.362.500'),
  'Monthly WhatsApp report text formatted properly',
  'Monthly WhatsApp report text failed'
);

console.log('\n====================================================');
if (hasFailure) {
  throw new Error('❌ SOME VERIFICATIONS FAILED!');
} else {
  console.log('🎉 ALL LOGICAL VERIFICATIONS COMPLETED SUCCESSFULLY!');
  console.log('====================================================');
}

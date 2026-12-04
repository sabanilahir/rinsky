import React from 'react';
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight } from 'lucide-react';
import {
  addDaysToDateStr,
  formatDateIndo,
  formatShortDatePill,
  getTodayDateStr
} from '../utils/date';

interface DateSelectorProps {
  selectedDate: string;
  onSelectDate: (date: string) => void;
  availableDates: string[];
}

export const DateSelector: React.FC<DateSelectorProps> = ({
  selectedDate,
  onSelectDate,
  availableDates
}) => {
  const todayStr = getTodayDateStr();
  const quickDates = Array.from(new Set([todayStr, selectedDate, ...availableDates])).sort();

  const handlePrevDay = () => {
    onSelectDate(addDaysToDateStr(selectedDate, -1));
  };

  const handleNextDay = () => {
    onSelectDate(addDaysToDateStr(selectedDate, 1));
  };

  return (
    <div className="bg-white border-b border-slate-200 px-4 py-2.5 print:hidden">
      {/* Date Header with Prev/Next */}
      <div className="flex items-center justify-between mb-2">
        <button
          onClick={handlePrevDay}
          aria-label="Hari sebelumnya"
          className="p-1 rounded-lg hover:bg-slate-100 text-slate-600 active:scale-95"
        >
          <ChevronLeft className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-1.5 font-bold text-slate-800 text-sm">
          <CalendarIcon className="w-4 h-4 text-amber-500" />
          <span>{formatDateIndo(selectedDate)}</span>
        </div>

        <button
          onClick={handleNextDay}
          aria-label="Hari berikutnya"
          className="p-1 rounded-lg hover:bg-slate-100 text-slate-600 active:scale-95"
        >
          <ChevronRight className="w-5 h-5" />
        </button>
      </div>

      {/* Quick Pills */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
        {quickDates.map(d => {
          const isSelected = d === selectedDate;
          const isToday = d === todayStr;
          const { dayName, shortDate } = formatShortDatePill(d);

          return (
            <button
              key={d}
              onClick={() => onSelectDate(d)}
              className={`px-3 py-1 rounded-full text-xs font-medium whitespace-nowrap transition-all ${
                isSelected
                  ? 'bg-amber-500 text-white shadow-xs font-semibold'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {isToday ? `Hari ini ${shortDate}` : `${dayName} ${shortDate}`.trim()}
            </button>
          );
        })}

        <label className="relative flex items-center px-2.5 py-1 rounded-full bg-slate-100 text-slate-600 text-xs cursor-pointer hover:bg-slate-200 whitespace-nowrap">
          <span>Pilih</span>
          <input
            type="date"
            value={selectedDate}
            onChange={e => e.target.value && onSelectDate(e.target.value)}
            className="absolute inset-0 opacity-0 cursor-pointer w-full"
          />
        </label>
      </div>
    </div>
  );
};

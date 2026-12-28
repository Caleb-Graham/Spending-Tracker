import { useMemo, useState } from "react";
import type { DateRangeActions, DateRangeState } from "../../hooks/useDateRange";

const startOfYear = (): Date => new Date(new Date().getFullYear(), 0, 1);

export function useRealEstateDateRange(earliestDate?: string): DateRangeState & DateRangeActions {
  const [dateRange, setDateRangeValue] = useState("ytd");
  const [startDate, setStartDate] = useState<Date | null>(startOfYear);
  const [endDate, setEndDate] = useState<Date | null>(() => new Date());

  const setDateRange = async (range: string): Promise<void> => {
    const now = new Date();
    setDateRangeValue(range);
    if (range === "custom") return;
    if (range === "thisMonth") setStartDate(new Date(now.getFullYear(), now.getMonth(), 1));
    if (range === "lastMonth") {
      setStartDate(new Date(now.getFullYear(), now.getMonth() - 1, 1));
      setEndDate(new Date(now.getFullYear(), now.getMonth(), 0));
      return;
    }
    if (range === "ytd") setStartDate(startOfYear());
    if (range === "lastYear") {
      setStartDate(new Date(now.getFullYear() - 1, 0, 1));
      setEndDate(new Date(now.getFullYear() - 1, 11, 31));
      return;
    }
    if (range === "all") setStartDate(earliestDate ? new Date(`${earliestDate}T12:00:00`) : startOfYear());
    setEndDate(now);
  };

  return useMemo(() => ({
    dateRange,
    startDate,
    endDate,
    isLoading: false,
    setDateRange,
    setStartDate,
    setEndDate,
    getDisplayDateRange: () => startDate && endDate
      ? `${startDate.toLocaleDateString()} - ${endDate.toLocaleDateString()}`
      : "Custom Range",
  }), [dateRange, startDate, endDate, earliestDate]);
}

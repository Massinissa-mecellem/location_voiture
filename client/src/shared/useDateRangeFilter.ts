import { useCallback, useEffect, useState } from "react";
import type { DateRangeMeta } from "./types";

interface DateRangeState {
  from: string;
  to: string;
}

function todayInAlgeria(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Algiers",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  return `${parts.find((part) => part.type === "year")?.value}-${parts.find((part) => part.type === "month")?.value}-${parts.find((part) => part.type === "day")?.value}`;
}

function completeRange(meta?: DateRangeMeta): DateRangeState {
  const today = todayInAlgeria();
  return {
    from: meta?.dateMin ?? today,
    to: meta?.dateMax ?? today,
  };
}

export function useDateRangeFilter(meta?: DateRangeMeta) {
  const [range, setRange] = useState<DateRangeState>(() => completeRange(meta));
  const [manuallyChanged, setManuallyChanged] = useState(false);
  const [currentMeta, setCurrentMeta] = useState(meta);

  useEffect(() => {
    if (meta) setCurrentMeta(meta);
  }, [meta?.dateMin, meta?.dateMax]);

  useEffect(() => {
    if (!manuallyChanged) setRange(completeRange(currentMeta));
  }, [currentMeta?.dateMin, currentMeta?.dateMax, manuallyChanged]);

  const updateMeta = useCallback((nextMeta?: DateRangeMeta) => {
    if (nextMeta) setCurrentMeta(nextMeta);
  }, []);

  const changeFrom = useCallback((from: string) => {
    setManuallyChanged(true);
    setRange((current) => ({ ...current, from }));
  }, []);

  const changeTo = useCallback((to: string) => {
    setManuallyChanged(true);
    setRange((current) => ({ ...current, to }));
  }, []);

  const reset = useCallback(() => {
    setManuallyChanged(false);
    setRange(completeRange(currentMeta));
  }, [currentMeta?.dateMin, currentMeta?.dateMax]);

  const error = range.from && range.to && range.from > range.to
    ? "La date « Du » doit être antérieure ou égale à la date « Au »."
    : "";

  return {
    ...range,
    error,
    updateMeta,
    changeFrom,
    changeTo,
    reset,
  };
}

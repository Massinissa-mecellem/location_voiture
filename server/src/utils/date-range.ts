export interface DateRange {
  from?: string;
  to?: string;
}

export interface DateRangeMeta {
  dateMin: string | null;
  dateMax: string | null;
}

export function appendInclusiveDateRange(
  conditions: string[],
  values: unknown[],
  column: string,
  range: DateRange,
  timezoneAware = false,
): void {
  const expression = timezoneAware
    ? `(${column} AT TIME ZONE 'Africa/Algiers')`
    : column;

  if (range.from) {
    values.push(range.from);
    conditions.push(`${expression} >= $${values.length}::date`);
  }
  if (range.to) {
    values.push(range.to);
    conditions.push(`${expression} < ($${values.length}::date + INTERVAL '1 day')`);
  }
}

export function dateRangeMeta(dateMin: string | null, dateMax: string | null): DateRangeMeta {
  return { dateMin, dateMax };
}

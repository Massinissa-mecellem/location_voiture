import { z } from "zod";

const dateTimePattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

export const dateTimeLocalSchema = z.string()
  .regex(dateTimePattern, "La date et l’heure doivent être renseignées.")
  .refine((value) => {
    const parsed = new Date(`${value}:00Z`);
    return !Number.isNaN(parsed.getTime())
      && parsed.toISOString().slice(0, 16) === value;
  }, "La date ou l’heure n’est pas valide.");

export function rentalDays(start: string, end: string): number {
  const startMs = Date.parse(`${start}:00Z`);
  const endMs = Date.parse(`${end}:00Z`);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) return 0;
  return Math.ceil((endMs - startMs) / 86_400_000);
}

export function datePart(dateTime: string): string {
  return dateTime.slice(0, 10);
}

import { z } from "zod";
import { dateOnlySchema } from "../../utils/date-only";
import { dateTimeLocalSchema } from "../../utils/date-time-local";
import { paginationSchema } from "../../utils/pagination";

export const reservationStatuses = ["en_attente", "confirmee", "en_cours", "terminee", "annulee"] as const;

const reservationFieldsSchema = z.object({
  clientId: z.coerce.number().int().positive(),
  vehicleId: z.coerce.number().int().positive(),
  startDateTime: dateTimeLocalSchema,
  endDateTime: dateTimeLocalSchema,
  dailyRate: z.coerce.number().min(0).max(99999999.99).optional(),
  deposit: z.coerce.number().min(0).max(99999999.99).default(0),
  caution: z.coerce.number().min(0).max(99999999.99).default(0),
  accountId: z.preprocess(
    (value) => value === "" || value === null ? null : Number(value),
    z.number().int().positive().nullable().optional(),
  ),
  departureMileage: z.coerce.number().int().min(0).nullable().optional(),
  departureFuel: z.string().trim().max(100).nullable().optional(),
  notes: z.string().trim().max(5000).nullable().optional(),
  status: z.enum(reservationStatuses).default("en_attente"),
});

export const reservationWriteSchema = reservationFieldsSchema.refine((value) => value.endDateTime > value.startDateTime, {
  path: ["endDateTime"],
  message: "La date de fin doit être postérieure à la date de début.",
});

export const reservationUpdateSchema = reservationFieldsSchema.partial()
  .refine((value) => Object.keys(value).length > 0, "Au moins un champ doit être renseigné.")
  .refine(
    (value) => !value.startDateTime || !value.endDateTime || value.endDateTime > value.startDateTime,
    {
      path: ["endDateTime"],
      message: "La date de fin doit être postérieure à la date de début.",
    },
  );

export const reservationListQuerySchema = paginationSchema.extend({
  q: z.string().trim().max(100).optional(),
  statut: z.enum(reservationStatuses).optional(),
  debut: dateOnlySchema.optional(),
  fin: dateOnlySchema.optional(),
  sort: z.enum(["numero", "date_debut", "date_fin", "montant_total"]).default("date_debut"),
  order: z.enum(["asc", "desc"]).default("desc"),
}).refine((value) => !value.debut || !value.fin || value.fin >= value.debut, {
  path: ["fin"],
  message: "La période de fin doit être postérieure ou égale à la période de début.",
});

export type ReservationWrite = z.infer<typeof reservationWriteSchema>;
export type ReservationUpdate = z.infer<typeof reservationUpdateSchema>;
export type ReservationListQuery = z.infer<typeof reservationListQuerySchema>;

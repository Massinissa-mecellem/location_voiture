import { z } from "zod";
import { dateOnlySchema } from "../../utils/date-only";
import { dateTimeLocalSchema } from "../../utils/date-time-local";
import { paginationSchema } from "../../utils/pagination";

export const contractStatuses = ["brouillon", "actif", "annule", "termine"] as const;

const contractFieldsSchema = z.object({
  clientId: z.coerce.number().int().positive(),
  vehicleId: z.coerce.number().int().positive(),
  tariffId: z.coerce.number().int().positive(),
  dailyRate: z.coerce.number().min(0).max(99999999.99),
  includedDays: z.preprocess(
    (value) => value === "" || value === null || (typeof value === "number" && Number.isNaN(value)) ? null : value,
    z.coerce.number().int().min(0).nullable(),
  ),
  caution: z.coerce.number().min(0).max(99999999.99),
  extraKmRate: z.coerce.number().min(0).max(99999999.99),
  stampAmount: z.coerce.number().min(0).max(99999999.99),
  vatRate: z.coerce.number().min(0).max(100),
  paymentMethod: z.preprocess(
    (value) => value === "" ? null : value,
    z.string().trim().max(100).nullable(),
  ),
  accountId: z.preprocess(
    (value) => value === "" || value === null ? null : Number(value),
    z.number().int().positive().nullable().optional(),
  ),
  reservationId: z.coerce.number().int().positive().nullable().optional(),
  startDateTime: dateTimeLocalSchema,
  endDateTime: dateTimeLocalSchema,
  departureMileage: z.coerce.number().min(0).max(99999999.99),
  allowedMileage: z.coerce.number().min(0).max(99999999.99).default(0),
  returnMileage: z.coerce.number().min(0).max(99999999.99).nullable().optional(),
  nextServiceMileage: z.coerce.number().min(0).max(99999999.99).nullable().optional(),
  status: z.enum(contractStatuses).default("actif"),
});

export const contractWriteSchema = contractFieldsSchema
  .refine((value) => value.endDateTime > value.startDateTime, {
    path: ["endDateTime"],
    message: "La date de retour doit être postérieure à la date de départ.",
  })
  .refine(
    (value) => value.returnMileage == null || value.returnMileage >= value.departureMileage,
    {
      path: ["returnMileage"],
      message: "Le kilométrage au retour doit être supérieur ou égal au kilométrage de départ.",
    },
  );

export const contractUpdateSchema = contractFieldsSchema.partial()
  .refine((value) => Object.keys(value).length > 0, "Au moins un champ doit être renseigné.")
  .refine(
    (value) => !value.startDateTime || !value.endDateTime || value.endDateTime > value.startDateTime,
    {
      path: ["endDateTime"],
      message: "La date de retour doit être postérieure à la date de départ.",
    },
  )
  .refine(
    (value) => value.returnMileage == null || value.departureMileage == null || value.returnMileage >= value.departureMileage,
    {
      path: ["returnMileage"],
      message: "Le kilométrage au retour doit être supérieur ou égal au kilométrage de départ.",
    },
  );

export const contractListQuerySchema = paginationSchema.extend({
  q: z.string().trim().max(100).optional(),
  debut: dateOnlySchema.optional(),
  fin: dateOnlySchema.optional(),
  sort: z.enum(["numero", "date_creation", "date_depart", "montant_total"]).default("date_creation"),
  order: z.enum(["asc", "desc"]).default("desc"),
}).refine((value) => !value.debut || !value.fin || value.fin >= value.debut, {
  path: ["fin"],
  message: "La date de fin du filtre doit être postérieure ou égale à la date de début.",
});

export const contractAvailabilitySchema = z.object({
  debut: dateTimeLocalSchema,
  fin: dateTimeLocalSchema,
  reservationId: z.coerce.number().int().positive().optional(),
  contractId: z.coerce.number().int().positive().optional(),
}).refine((value) => value.fin > value.debut, {
  path: ["fin"],
  message: "La date de retour doit être postérieure à la date de départ.",
});

export const contractTariffQuerySchema = z.object({
  vehicleId: z.coerce.number().int().positive(),
});

export type ContractWrite = z.infer<typeof contractWriteSchema>;
export type ContractUpdate = z.infer<typeof contractUpdateSchema>;
export type ContractListQuery = z.infer<typeof contractListQuerySchema>;
export type ContractAvailabilityQuery = z.infer<typeof contractAvailabilitySchema>;

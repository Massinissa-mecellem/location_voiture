import { z } from "zod";
import { dateOnlySchema } from "../../utils/date-only";
import { dateTimeLocalSchema } from "../../utils/date-time-local";
import { paginationSchema } from "../../utils/pagination";

export const vehicleStatuses = ["disponible", "loue", "maintenance", "hors_service"] as const;
export const vehicleManualStatuses = ["disponible", "maintenance", "hors_service"] as const;

const optionalText = (max: number) =>
  z.preprocess(
    (value) => value === "" ? null : value,
    z.string().trim().max(max).nullable().optional(),
  );
const optionalNumber = <T extends z.ZodType>(schema: T) =>
  z.preprocess(
    (value) => value === "" ? null : value,
    schema.nullable().optional(),
  );

export const vehicleWriteSchema = z.object({
  brand: z.string().trim().min(1, "La marque est obligatoire.").max(100),
  model: z.string().trim().min(1, "Le modèle est obligatoire.").max(200),
  serialNumber: z.coerce.number().int().positive(),
  horsepower: z.coerce.number().int().positive(),
  fuel: optionalText(100),
  transmission: optionalText(100),
  registration: z.string().trim().min(1, "L’immatriculation est obligatoire.").max(30),
  year: optionalNumber(z.coerce.number().int().min(1900).max(new Date().getFullYear() + 1)),
  color: optionalText(50),
  seats: optionalNumber(z.coerce.number().int().min(1).max(100)),
  mileage: optionalNumber(z.coerce.number().int().min(0)),
  dailyRate: z.coerce.number().min(0, "Le tarif doit être positif.").max(99999999.99),
  status: z.enum(vehicleManualStatuses).default("disponible"),
});

export const vehicleUpdateSchema = vehicleWriteSchema.partial().refine(
  (value) => Object.keys(value).length > 0,
  "Au moins un champ doit être renseigné.",
);

export const vehicleListQuerySchema = paginationSchema.extend({
  q: z.string().trim().max(100).optional(),
  status: z.enum(vehicleStatuses).optional(),
});

export const vehicleAvailabilityQuerySchema = z.object({
  debut: dateTimeLocalSchema,
  fin: dateTimeLocalSchema,
  excludeId: z.coerce.number().int().positive().optional(),
}).refine((value) => value.fin > value.debut, {
  path: ["fin"],
  message: "La date de fin doit être postérieure à la date de début.",
});

export type VehicleWrite = z.infer<typeof vehicleWriteSchema>;
export type VehicleUpdate = z.infer<typeof vehicleUpdateSchema>;
export type VehicleListQuery = z.infer<typeof vehicleListQuerySchema>;
export type VehicleAvailabilityQuery = z.infer<typeof vehicleAvailabilityQuerySchema>;

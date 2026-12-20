import { z } from "zod";
import { dateOnlySchema } from "../../utils/date-only";
import { paginationSchema } from "../../utils/pagination";

const optionalDate = z
  .union([
    z.literal(""),
    dateOnlySchema,
  ])
  .transform((value) => (value === "" ? null : value))
  .nullable()
  .optional();

export const clientWriteSchema = z.object({
  firstName: z.string().trim().min(1, "Le prénom est obligatoire.").max(100),
  lastName: z.string().trim().min(1, "Le nom est obligatoire.").max(100),
  birthDate: optionalDate,
  phone: z.string().trim().min(1, "Le téléphone est obligatoire.").max(30),
  email: z.union([z.literal(""), z.string().trim().email().max(100)]).transform((value) => value || null).optional(),
  address: z.string().trim().max(500).nullable().optional(),
  city: z.string().trim().max(100).nullable().optional(),
  identityDocumentNumber: z.string().trim().max(100).nullable().optional(),
  drivingLicenseNumber: z.string().trim().max(100).nullable().optional(),
  drivingLicenseExpiry: optionalDate,
});

export const clientUpdateSchema = clientWriteSchema.partial().refine(
  (value) => Object.keys(value).length > 0,
  "Au moins un champ doit être renseigné.",
);

export const clientListQuerySchema = paginationSchema.extend({
  q: z.string().trim().max(100).optional(),
});

export type ClientWrite = z.infer<typeof clientWriteSchema>;
export type ClientUpdate = z.infer<typeof clientUpdateSchema>;
export type ClientListQuery = z.infer<typeof clientListQuerySchema>;

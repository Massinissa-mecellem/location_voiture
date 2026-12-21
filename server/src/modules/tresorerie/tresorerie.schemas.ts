import { z } from "zod";
import { dateOnlySchema } from "../../utils/date-only";
import { paginationSchema } from "../../utils/pagination";

const nullableText = (max: number) => z.preprocess(
  (value) => value === "" ? null : value,
  z.string().trim().max(max).nullable().optional(),
);

const optionalId = z.preprocess(
  (value) => value === "" || value === null ? null : Number(value),
  z.number().int().positive().nullable().optional(),
);

export const accountWriteSchema = z.object({
  name: z.string().trim().min(1).max(100),
  type: z.enum(["especes", "banque", "autre"]),
  openingBalance: z.coerce.number().min(0).max(9999999999.99),
  accountNumber: z.coerce.number().int().positive(),
  bank: z.string().trim().max(60),
  branch: z.string().trim().max(100),
});

export const accountUpdateSchema = accountWriteSchema.partial().extend({
  active: z.boolean().optional(),
});

export const accountListSchema = paginationSchema;

export const accountHistorySchema = paginationSchema.extend({
  from: dateOnlySchema.optional(),
  to: dateOnlySchema.optional(),
}).refine((value) => !value.from || !value.to || value.to >= value.from, {
  path: ["to"],
  message: "La date de fin doit être postérieure ou égale à la date de début.",
});

export const versementSchema = z.object({
  clientId: z.coerce.number().int().positive(),
  amount: z.coerce.number().positive().max(9999999999.99),
  date: dateOnlySchema,
  accountId: z.coerce.number().int().positive(),
  contractId: optionalId,
  reservationId: optionalId,
  type: z.enum(["avance", "complement", "solde", "autre"]),
}).refine((value) => !(value.contractId && value.reservationId), {
  path: ["reservationId"],
  message: "Liez le versement à un contrat ou à une réservation, pas aux deux.",
});

export const versementListSchema = paginationSchema.extend({
  from: dateOnlySchema.optional(),
  to: dateOnlySchema.optional(),
  clientId: z.coerce.number().int().positive().optional(),
  accountId: z.coerce.number().int().positive().optional(),
}).refine((value) => !value.from || !value.to || value.to >= value.from, {
  path: ["to"],
  message: "La date de fin doit être postérieure ou égale à la date de début.",
});

export const expenseSchema = z.object({
  label: z.string().trim().min(1).max(150),
  description: nullableText(5000),
  familyId: optionalId,
  amount: z.coerce.number().positive().max(999999999999.99),
  date: dateOnlySchema,
  time: z.preprocess((value) => value === "" ? null : value, z.string().regex(/^\d{2}:\d{2}$/).nullable().optional()),
  accountId: optionalId,
  tierId: optionalId,
  reference: nullableText(100),
});

export const expenseUpdateSchema = expenseSchema.partial();

export const expenseListSchema = paginationSchema.extend({
  from: dateOnlySchema.optional(),
  to: dateOnlySchema.optional(),
  familyId: z.coerce.number().int().positive().optional(),
  accountId: z.coerce.number().int().positive().optional(),
  tierId: z.coerce.number().int().positive().optional(),
  q: z.string().trim().max(100).optional(),
  sort: z.enum(["date", "amount", "label", "reference"]).default("date"),
  order: z.enum(["asc", "desc"]).default("desc"),
}).refine((value) => !value.from || !value.to || value.to >= value.from, {
  path: ["to"],
  message: "La date de fin doit être postérieure ou égale à la date de début.",
});

export const familySchema = z.object({
  name: z.string().trim().min(1).max(60),
});

export const tierSchema = z.object({
  name: z.string().trim().min(1).max(100),
  address: z.string().trim().min(1).max(100),
  phone: nullableText(100),
  email: nullableText(100).refine((value) => value == null || value === "" || z.string().email().safeParse(value).success, {
    message: "L’adresse courriel est invalide.",
  }),
});

export const summaryQuerySchema = z.object({
  from: dateOnlySchema.optional(),
  to: dateOnlySchema.optional(),
}).refine((value) => !value.from || !value.to || value.to >= value.from, {
  path: ["to"],
  message: "La date de fin doit être postérieure ou égale à la date de début.",
});

export type AccountWrite = z.infer<typeof accountWriteSchema>;
export type AccountUpdate = z.infer<typeof accountUpdateSchema>;
export type AccountHistoryQuery = z.infer<typeof accountHistorySchema>;
export type VersementInput = z.infer<typeof versementSchema>;
export type VersementListQuery = z.infer<typeof versementListSchema>;
export type ExpenseInput = z.infer<typeof expenseSchema>;
export type ExpenseUpdate = z.infer<typeof expenseUpdateSchema>;
export type ExpenseListQuery = z.infer<typeof expenseListSchema>;
export type FamilyInput = z.infer<typeof familySchema>;
export type TierInput = z.infer<typeof tierSchema>;

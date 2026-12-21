import { z } from "zod";

const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "La date doit respecter le format AAAA-MM-JJ.");

export const activityFilterSchema = z.object({
  from: dateSchema.optional(),
  to: dateSchema.optional(),
  userId: z.coerce.number().int().positive().optional(),
  module: z.string().trim().max(40).optional(),
  action: z.enum(["creation", "modification", "suppression", "connexion", "deconnexion", "impression", "export"]).optional(),
  q: z.string().trim().max(160).optional(),
}).refine((value) => !value.from || !value.to || value.from <= value.to, {
  path: ["to"],
  message: "La date de fin doit être égale ou postérieure à la date de début.",
});

export const activityListSchema = activityFilterSchema.extend({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export type ActivityFilter = z.infer<typeof activityFilterSchema>;
export type ActivityListQuery = z.infer<typeof activityListSchema>;

import { z } from "zod";
import { dateOnlySchema } from "../../utils/date-only";

const DAY_IN_MILLISECONDS = 86_400_000;

export const planningQuerySchema = z.object({
  from: dateOnlySchema,
  to: dateOnlySchema,
}).refine(({ from, to }) => to > from, {
  path: ["to"],
  message: "La date de fin doit être postérieure à la date de début.",
}).refine(({ from, to }) => {
  const firstDay = Date.parse(`${from}T00:00:00Z`);
  const lastDay = Date.parse(`${to}T00:00:00Z`);
  return Math.round((lastDay - firstDay) / DAY_IN_MILLISECONDS) < 62;
}, {
  path: ["to"],
  message: "La période affichée ne peut pas dépasser 62 jours.",
});

export type PlanningQuery = z.infer<typeof planningQuerySchema>;

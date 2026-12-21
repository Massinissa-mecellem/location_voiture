import { z } from "zod";
import { AppError } from "../errors/app-error";

const idSchema = z.coerce.number().int().positive();

export function parseId(value: string): number {
  const result = idSchema.safeParse(value);
  if (!result.success) {
    throw new AppError(400, "INVALID_ID", "L’identifiant transmis est invalide.");
  }
  return result.data;
}

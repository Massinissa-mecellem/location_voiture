import { z } from "zod";

export const credentialsSchema = z.object({
  email: z.string().trim().email("Saisissez une adresse courriel valide.").max(254),
  password: z.string().min(12, "Le mot de passe doit contenir au moins 12 caractères.").max(128),
});

export const bootstrapSchema = credentialsSchema.extend({
  name: z.string().trim().min(2, "Saisissez le nom de l’administrateur.").max(120),
});
export const userCreateSchema = credentialsSchema.extend({
  name: z.string().trim().min(2, "Saisissez le nom de l’utilisateur.").max(120),
  role: z.enum(["administrateur", "gestionnaire"]),
});

export type CredentialsInput = z.infer<typeof credentialsSchema>;
export type BootstrapInput = z.infer<typeof bootstrapSchema>;
export type UserCreateInput = z.infer<typeof userCreateSchema>;

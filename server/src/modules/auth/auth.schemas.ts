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

export const userUpdateSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  email: z.string().trim().email().max(254).optional(),
  role: z.enum(["administrateur", "gestionnaire"]).optional(),
  active: z.boolean().optional(),
}).refine((value) => Object.keys(value).length > 0);
export const resetPasswordSchema = z.object({ password: credentialsSchema.shape.password });
export const changePasswordSchema = z.object({
  currentPassword: credentialsSchema.shape.password,
  newPassword: credentialsSchema.shape.password,
}).refine((value) => value.currentPassword !== value.newPassword, { path: ["newPassword"] });
export type UserUpdateInput = z.infer<typeof userUpdateSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

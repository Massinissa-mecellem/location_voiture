import { z } from "zod";

const optionalText = (max: number) => z.preprocess(
  (value) => value === "" ? null : value,
  z.string().trim().max(max).nullable(),
);

export const agencyWriteSchema = z.object({
  name: z.string().trim().min(1, "Le nom de l’agence est obligatoire.").max(150),
  address: optionalText(1000),
  location: optionalText(255),
  phone: optionalText(30),
  email: z.preprocess(
    (value) => value === "" ? null : value,
    z.union([z.string().trim().email("Adresse courriel invalide.").max(254), z.null()]),
  ),
  nif: optionalText(50),
  nis: optionalText(50),
  articleNumber: optionalText(50),
  registerNumber: optionalText(100),
  nin: optionalText(50),
});

export type AgencyWriteInput = z.infer<typeof agencyWriteSchema>;

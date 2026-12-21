import type { ErrorRequestHandler } from "express";
import multer from "multer";
import { ZodError } from "zod";
import { AppError } from "../errors/app-error";

export const errorHandler: ErrorRequestHandler = (error: unknown, _req, res, _next) => {
  if (error instanceof ZodError) {
    res.status(400).json({
      error: {
        code: "VALIDATION_ERROR",
        message: "Certaines données sont invalides.",
        details: error.issues.map((issue) => ({
          field: issue.path.join("."),
          message: issue.message,
        })),
      },
    });
    return;
  }

  if (error instanceof multer.MulterError) {
    const statusCode = error.code === "LIMIT_FILE_SIZE" ? 413 : 400;
    res.status(statusCode).json({
      error: {
        code: error.code,
        message:
          error.code === "LIMIT_FILE_SIZE"
            ? "La photo ne doit pas dépasser 5 Mo."
            : "Le fichier transmis est invalide.",
      },
    });
    return;
  }

  if (error instanceof AppError) {
    res.status(error.statusCode).json({
      error: { code: error.code, message: error.message },
    });
    return;
  }

  if (typeof error === "object" && error !== null && "code" in error) {
    const databaseCode = error.code;
    if (databaseCode === "23505") {
      res.status(409).json({
        error: { code: "DUPLICATE_VALUE", message: "Cette valeur existe déjà." },
      });
      return;
    }
    if (databaseCode === "23503") {
      res.status(409).json({
        error: {
          code: "RELATED_RECORD_EXISTS",
          message: "Cette opération est impossible car des réservations, des contrats ou d’autres éléments sont liés à cet élément.",
        },
      });
      return;
    }
    if (databaseCode === "23514" || databaseCode === "23502" || databaseCode === "22P02") {
      res.status(400).json({
        error: { code: "INVALID_DATA", message: "Les données transmises ne respectent pas les règles métier." },
      });
      return;
    }
  }

  console.error("Erreur API non gérée :", error);
  res.status(500).json({
    error: {
      code: "INTERNAL_SERVER_ERROR",
      message: "Une erreur interne est survenue.",
    },
  });
};

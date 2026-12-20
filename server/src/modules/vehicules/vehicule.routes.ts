import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { Router } from "express";
import multer from "multer";
import { env } from "../../config/env";
import { AppError } from "../../errors/app-error";
import { vehicleController } from "./vehicule.controller";

mkdirSync(env.UPLOAD_DIR, { recursive: true });

const storage = multer.diskStorage({
  destination: env.UPLOAD_DIR,
  filename: (_req, file, callback) => {
    const extensions: Record<string, string> = {
      "image/jpeg": ".jpg",
      "image/png": ".png",
      "image/webp": ".webp",
    };
    callback(null, `${randomUUID()}${extensions[file.mimetype] ?? ""}`);
  },
});

const uploadPhoto = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, callback) => {
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.mimetype)) {
      callback(new AppError(400, "INVALID_IMAGE_TYPE", "La photo doit être au format JPEG, PNG ou WebP."));
      return;
    }
    callback(null, true);
  },
});

export const vehicleRoutes = Router();

vehicleRoutes.get("/", vehicleController.list);
vehicleRoutes.get("/disponibilite", vehicleController.available);
vehicleRoutes.get("/:id", vehicleController.get);
vehicleRoutes.post("/", uploadPhoto.single("photo"), vehicleController.create);
vehicleRoutes.patch("/:id", uploadPhoto.single("photo"), vehicleController.update);
vehicleRoutes.delete("/:id", vehicleController.delete);

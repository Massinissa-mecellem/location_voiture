import { unlink } from "node:fs/promises";
import path from "node:path";
import type { Request, Response } from "express";
import { env } from "../../config/env";
import { parseId } from "../../utils/parse-id";
import {
  vehicleAvailabilityQuerySchema,
  vehicleListQuerySchema,
  vehicleUpdateSchema,
  vehicleWriteSchema,
} from "./vehicule.schemas";
import { vehicleService } from "./vehicule.service";
import { activityContext } from "../journal/activity.service";

function photoPath(filename: string | undefined): string | null {
  return filename ? `/uploads/${filename}` : null;
}

function normalizeMultipartBody(input: unknown) {
  const body = typeof input === "object" && input !== null ? { ...input } : input;
  if (typeof body === "object" && body !== null) {
    for (const field of ["year", "color", "seats", "mileage", "fuel", "transmission"]) {
      if (Reflect.get(body, field) === "") Reflect.set(body, field, null);
    }
  }
  return body;
}

function parseMultipartBody(input: unknown) {
  const body = normalizeMultipartBody(input);
  const parsed = vehicleWriteSchema.safeParse(body);
  if (!parsed.success) throw parsed.error;
  return parsed.data;
}

async function removeUploadedFile(file: Express.Multer.File | undefined): Promise<void> {
  if (!file) return;
  try {
    await unlink(path.join(env.UPLOAD_DIR, file.filename));
  } catch (error) {
    console.error("Impossible de supprimer la photo reçue après un échec :", error);
  }
}

export const vehicleController = {
  async list(req: Request, res: Response) {
    const query = vehicleListQuerySchema.parse(req.query);
    res.json(await vehicleService.list(query));
  },

  async available(req: Request, res: Response) {
    const query = vehicleAvailabilityQuerySchema.parse(req.query);
    res.json(await vehicleService.available(query));
  },

  async get(req: Request<{ id: string }>, res: Response) {
    res.json({ data: await vehicleService.get(parseId(req.params.id)) });
  },

  async create(req: Request, res: Response) {
    try {
      const input = parseMultipartBody(req.body);
      const result = await vehicleService.create(input, photoPath(req.file?.filename), activityContext(req));
      res.status(201).json({ data: result });
    } catch (error) {
      await removeUploadedFile(req.file);
      throw error;
    }
  },

  async update(req: Request<{ id: string }>, res: Response) {
    try {
      const hasOnlyPhoto = req.file !== undefined && Object.keys(req.body).length === 0;
      const input = hasOnlyPhoto ? {} : vehicleUpdateSchema.parse(normalizeMultipartBody(req.body));
      const id = parseId(req.params.id);
      const result = await vehicleService.update(
        id,
        input,
        photoPath(req.file?.filename) ?? undefined,
        activityContext(req),
      );
      res.json({ data: result });
    } catch (error) {
      await removeUploadedFile(req.file);
      throw error;
    }
  },

  async delete(req: Request<{ id: string }>, res: Response) {
    await vehicleService.delete(parseId(req.params.id), activityContext(req));
    res.status(204).end();
  },
};

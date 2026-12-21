import type { Request, Response } from "express";
import { parseId } from "../../utils/parse-id";
import {
  reservationListQuerySchema,
  reservationUpdateSchema,
  reservationWriteSchema,
} from "./reservation.schemas";
import { reservationService } from "./reservation.service";
import { createContractPdf } from "../contrats/contract.pdf";
import { env } from "../../config/env";
import { activityContext } from "../journal/activity.service";
import { agenceService } from "../agence/agence.service";

export const reservationController = {
  async list(req: Request, res: Response) {
    const query = reservationListQuerySchema.parse(req.query);
    res.json(await reservationService.list(query));
  },

  async get(req: Request<{ id: string }>, res: Response) {
    res.json({ data: await reservationService.get(parseId(req.params.id)) });
  },

  async create(req: Request, res: Response) {
    const input = reservationWriteSchema.parse(req.body);
    res.status(201).json({ data: await reservationService.create(input, activityContext(req)) });
  },

  async update(req: Request<{ id: string }>, res: Response) {
    const input = reservationUpdateSchema.parse(req.body);
    res.json({ data: await reservationService.update(parseId(req.params.id), input, activityContext(req)) });
  },

  async delete(req: Request<{ id: string }>, res: Response) {
    await reservationService.delete(parseId(req.params.id), activityContext(req));
    res.status(204).end();
  },

  async contract(req: Request<{ id: string }>, res: Response) {
    const reservation = await reservationService.get(parseId(req.params.id));
    const agency = await agenceService.get();
    res.json({
      data: {
        contractNumber: `CON-${reservation.number}`,
        agency: {
          name: agency?.name || env.AGENCY_NAME,
          address: agency?.address || env.AGENCY_ADDRESS,
          phone: agency?.phone || env.AGENCY_PHONE,
          email: agency?.email || env.AGENCY_EMAIL,
          registerNumber: agency?.registerNumber ?? null,
          nin: agency?.nin ?? null,
          nis: agency?.nis ?? null,
          articleNumber: agency?.articleNumber ?? null,
        },
        location: agency?.location || agency?.address || env.AGENCY_LOCATION || env.AGENCY_ADDRESS,
        generalConditions: env.CONTRACT_TERMS,
        reservation,
      },
    });
  },

  async contractPdf(req: Request<{ id: string }>, res: Response) {
    const reservation = await reservationService.get(parseId(req.params.id));
    const agency = await agenceService.get();
    await reservationService.logContractPdf(reservation.id, activityContext(req));
    const contractNumber = `CON-${reservation.number}`;
    res.setHeader("Content-Type", "application/pdf");
    const disposition = req.query.download === "1" ? "attachment" : "inline";
    res.setHeader(
      "Content-Disposition",
      `${disposition}; filename="${contractNumber.replace(/[^a-zA-Z0-9_-]/g, "-")}.pdf"`,
    );
    createContractPdf(reservation, res, {
      contractNumber,
      clientAddress: [reservation.clientAddress, reservation.clientCity].filter(Boolean).join(", "),
      clientBirthDate: reservation.clientBirthDate,
      clientIdentityNumber: reservation.clientIdentityNumber,
      clientLicenseNumber: reservation.clientLicenseNumber,
      clientLicenseExpiry: reservation.clientLicenseExpiry,
      allowedMileage: "........",
      returnMileage: null,
      extraKilometers: null,
      nextServiceMileage: null,
      includedDays: null,
      paymentMethod: null,
      extraKmRate: "........",
      stampAmount: "0",
      vatRate: 0,
      paymentAmount: reservation.paidAmount,
      createdAt: new Date().toISOString(),
      vehicleYear: reservation.vehicleYear,
      vehicleColor: reservation.vehicleColor,
      lateHourRate: env.CONTRACT_LATE_HOUR_RATE,
      location: agency?.location || agency?.address || env.AGENCY_LOCATION || env.AGENCY_ADDRESS,
      agencyIdentifiers: {
        registerNumber: agency?.registerNumber ?? null,
        nin: agency?.nin ?? null,
        nis: agency?.nis ?? null,
        articleNumber: agency?.articleNumber ?? null,
      },
    });
  },
};

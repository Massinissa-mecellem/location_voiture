import type { Request, Response } from "express";
import { parseId } from "../../utils/parse-id";
import type { ReservationRecord } from "../reservations/reservation.repository";
import { createContractPdf } from "./contract.pdf";
import { env } from "../../config/env";
import {
  contractAvailabilitySchema,
  contractListQuerySchema,
  contractTariffQuerySchema,
  contractUpdateSchema,
  contractWriteSchema,
} from "./contract.schemas";
import { contractService } from "./contract.service";
import { activityContext } from "../journal/activity.service";
import { agenceService } from "../agence/agence.service";

export const contractController = {
  async list(req: Request, res: Response) {
    const query = contractListQuerySchema.parse(req.query);
    res.json(await contractService.list(query));
  },

  async availableVehicles(req: Request, res: Response) {
    const query = contractAvailabilitySchema.parse(req.query);
    const vehicles = await contractService.availableVehicles(query);
    res.json({ data: vehicles });
  },

  async tariffs(req: Request, res: Response) {
    const query = contractTariffQuerySchema.parse(req.query);
    res.json({ data: await contractService.tariffsForVehicle(query.vehicleId) });
  },

  async get(req: Request<{ id: string }>, res: Response) {
    res.json({ data: await contractService.get(parseId(req.params.id)) });
  },

  async create(req: Request, res: Response) {
    const input = contractWriteSchema.parse(req.body);
    res.status(201).json({ data: await contractService.create(input, activityContext(req)) });
  },

  async update(req: Request<{ id: string }>, res: Response) {
    const input = contractUpdateSchema.parse(req.body);
    res.json({ data: await contractService.update(parseId(req.params.id), input, activityContext(req)) });
  },

  async cancel(req: Request<{ id: string }>, res: Response) {
    await contractService.cancel(parseId(req.params.id), activityContext(req));
    res.status(204).end();
  },

  async delete(req: Request<{ id: string }>, res: Response) {
    await contractService.deleteDraft(parseId(req.params.id), activityContext(req));
    res.status(204).end();
  },

  async pdf(req: Request<{ id: string }>, res: Response) {
    const contract = await contractService.get(parseId(req.params.id));
    const agency = await agenceService.get();
    await contractService.logPdfGenerated(contract.id, activityContext(req));
    const contractNumberPart = contract.contractNumber.replace(/^CON-/, "");
    const reservation: ReservationRecord = {
      id: contract.id,
      number: contractNumberPart,
      startDate: contract.startDate,
      endDate: contract.endDate,
      startDateTime: contract.startDateTime,
      endDateTime: contract.endDateTime,
      days: contract.days,
      dailyRate: contract.dailyRate,
      totalAmount: contract.totalAmount,
      paidAmount: contract.paidAmount,
      balanceDue: contract.balanceDue,
      paymentStatus: contract.paymentStatus,
      clientId: contract.clientId,
      vehicleId: contract.vehicleId,
      status: contract.status,
      deposit: "0",
      caution: contract.caution,
      notes: null,
      clientName: contract.clientName,
      clientPhone: contract.clientPhone,
      clientEmail: contract.clientEmail,
      clientAddress: contract.clientAddress,
      clientCity: contract.clientCity,
      clientBirthDate: contract.clientBirthDate,
      clientIdentityNumber: contract.clientIdentityNumber,
      clientLicenseNumber: contract.clientLicenseNumber,
      clientLicenseExpiry: contract.clientLicenseExpiry,
      contractId: contract.id,
      vehicleBrand: contract.vehicleBrand,
      vehicleModel: contract.vehicleModel,
      registration: contract.registration,
      vehicleColor: contract.vehicleColor,
      vehicleYear: contract.vehicleYear,
      mileage: Number(contract.departureMileage),
      fuel: contract.fuel,
      transmission: null,
    };
    res.setHeader("Content-Type", "application/pdf");
    const disposition = req.query.download === "1" ? "attachment" : "inline";
    res.setHeader(
      "Content-Disposition",
      `${disposition}; filename="${contract.contractNumber.replace(/[^a-zA-Z0-9_-]/g, "-")}.pdf"`,
    );
    createContractPdf(reservation, res, {
      contractNumber: contract.contractNumber,
      clientAddress: [contract.clientAddress, contract.clientCity].filter(Boolean).join(", "),
      clientBirthDate: contract.clientBirthDate,
      clientIdentityNumber: contract.clientIdentityNumber,
      clientLicenseNumber: contract.clientLicenseNumber,
      clientLicenseExpiry: contract.clientLicenseExpiry,
      allowedMileage: contract.allowedMileage,
      returnMileage: contract.returnMileage,
      extraKilometers: contract.extraKilometers,
      nextServiceMileage: contract.nextServiceMileage,
      includedDays: contract.tariffSnapshot.includedDays,
      paymentMethod: contract.tariffSnapshot.paymentMethod,
      extraKmRate: contract.tariffSnapshot.extraKmRate ?? "........",
      stampAmount: contract.tariffSnapshot.stampAmount ?? "0",
      vatRate: Number(contract.tariffSnapshot.vatRate ?? 0),
      paymentAmount: contract.paidAmount,
      createdAt: contract.createdAt,
      vehicleYear: contract.vehicleYear,
      vehicleColor: contract.vehicleColor,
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

import type { PoolClient } from "pg";
import { pool } from "../../config/database";
import { AppError } from "../../errors/app-error";
import { pageResult } from "../../utils/pagination";
import type {
  ContractAvailabilityQuery,
  ContractListQuery,
  ContractUpdate,
  ContractWrite,
} from "./contract.schemas";
import {
  contractRepository,
  type ContractWriteValues,
  type TariffRecord,
  type TariffSnapshot,
} from "./contract.repository";
import { tresorerieService } from "../tresorerie/tresorerie.service";
import { changedFields, recordActivity, type ActivityContext } from "../journal/activity.service";
import { rentalDays } from "../../utils/date-time-local";

function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function toTariffSnapshot(tariff: TariffRecord, overrides?: ContractWrite): TariffSnapshot {
  if (tariff.dailyRate === null && overrides?.dailyRate === undefined) {
    throw new AppError(409, "TARIFF_MISSING_DAILY_RATE", "La tarification n’a pas de prix journalier défini.");
  }
  const dailyRate = Number(overrides?.dailyRate ?? tariff.dailyRate);
  const caution = Number(overrides?.caution ?? tariff.caution ?? 0);
  const extraKmRate = Number(overrides?.extraKmRate ?? tariff.extraKmRate ?? 0);
  const stampAmount = Number(overrides?.stampAmount ?? tariff.stampAmount ?? 0);
  const vatRate = Number(overrides?.vatRate ?? tariff.vatRate ?? 0);
  if (
    !Number.isFinite(dailyRate) || dailyRate < 0
    || !Number.isFinite(caution) || caution < 0
    || !Number.isFinite(extraKmRate) || extraKmRate < 0
    || !Number.isFinite(stampAmount) || stampAmount < 0
    || !Number.isFinite(vatRate) || vatRate < 0 || vatRate > 100
  ) {
    throw new AppError(409, "INVALID_TARIFF", "La ligne de tarification contient des montants ou un taux de TVA invalides.");
  }
  return {
    ...tariff,
    dailyRate: String(dailyRate),
    includedDays: overrides?.includedDays === undefined ? tariff.includedDays : overrides.includedDays,
    caution: String(caution),
    extraKmRate: String(extraKmRate),
    stampAmount: String(stampAmount),
    vatRate,
    paymentMethod: overrides?.paymentMethod === undefined ? tariff.paymentMethod : overrides.paymentMethod,
  };
}

function calculateContractAmount(
  days: number,
  returnMileage: number | null | undefined,
  departureMileage: number,
  allowedMileage: number,
  tariff: TariffSnapshot,
) {
  const dailyRate = Number(tariff.dailyRate);
  const extraKmRate = Number(tariff.extraKmRate);
  const stampAmount = Number(tariff.stampAmount);
  const vatRate = Number(tariff.vatRate);
  const extraKilometers = returnMileage == null
    ? null
    : Math.max(0, returnMileage - departureMileage - allowedMileage);
  const rentalAmount = roundMoney(days * dailyRate);
  const extraKilometerAmount = roundMoney((extraKilometers ?? 0) * extraKmRate);
  const subtotal = roundMoney(rentalAmount + extraKilometerAmount + stampAmount);
  const vatAmount = roundMoney(subtotal * vatRate / 100);
  return {
    extraKilometers,
    totalAmount: roundMoney(subtotal + vatAmount),
  };
}

async function validateClient(clientId: number, executor: PoolClient) {
  if (!(await contractRepository.clientExists(clientId, executor))) {
    throw new AppError(404, "CLIENT_NOT_FOUND", "Le client sélectionné est introuvable.");
  }
}

async function validateVehicleAndTariff(
  vehicleId: number,
  tariffId: number,
  executor: PoolClient,
) {
  const vehicle = await validateVehicle(vehicleId, executor);
  if (vehicle.tariffId !== tariffId) {
    throw new AppError(409, "TARIFF_NOT_APPLICABLE", "Cette tarification n’est pas associée au véhicule choisi.");
  }
  const tariff = await contractRepository.findTariffForVehicle(vehicleId, tariffId, executor);
  if (!tariff) {
    throw new AppError(409, "TARIFF_NOT_FOUND", "Aucune tarification applicable n’est configurée pour ce véhicule.");
  }
  return { vehicle, tariff };
}

async function validateVehicle(vehicleId: number, executor: PoolClient) {
  const vehicle = await contractRepository.findVehicleForUpdate(vehicleId, executor);
  if (!vehicle) throw new AppError(404, "VEHICLE_NOT_FOUND", "Le véhicule sélectionné est introuvable.");
  if (["maintenance", "hors_service"].includes(vehicle.status)) {
    throw new AppError(409, "VEHICLE_UNAVAILABLE", "Ce véhicule est en maintenance ou hors service.");
  }
  return vehicle;
}

async function validateReservationLink(
  reservationId: number | null | undefined,
  values: Pick<ContractWrite, "clientId" | "vehicleId" | "startDateTime" | "endDateTime">,
  executor: PoolClient,
  excludeContractId: number | null = null,
) {
  if (reservationId == null) return;
  const reservation = await contractRepository.findReservationForContract(reservationId, executor);
  if (!reservation) {
    throw new AppError(404, "RESERVATION_NOT_FOUND", "La réservation sélectionnée est introuvable.");
  }
  if (
    excludeContractId === null
    && (reservation.status === "annulee" || reservation.status === "terminee")
  ) {
    throw new AppError(409, "RESERVATION_NOT_LINKABLE", "Une réservation annulée ou terminée ne peut pas être liée à un nouveau contrat.");
  }
  if (
    reservation.clientId !== values.clientId
    || reservation.vehicleId !== values.vehicleId
    || reservation.startDateTime !== values.startDateTime
    || reservation.endDateTime !== values.endDateTime
  ) {
    throw new AppError(
      400,
      "RESERVATION_DETAILS_MISMATCH",
      "Le client, le véhicule et les dates doivent correspondre à la réservation liée.",
    );
  }
  if (await contractRepository.reservationExistsWithContract(reservationId, excludeContractId, executor)) {
    throw new AppError(409, "RESERVATION_ALREADY_LINKED", "Cette réservation possède déjà un contrat.");
  }
  return reservation;
}

async function assertNoOverlap(
  vehicleId: number,
  startDateTime: string,
  endDateTime: string,
  reservationId: number | null | undefined,
  contractId: number | null,
  executor: PoolClient,
) {
  const reservationConflict = await contractRepository.hasReservationOverlap(
    vehicleId,
    startDateTime,
    endDateTime,
    reservationId ?? null,
    executor,
  );
  if (reservationConflict) {
    throw new AppError(409, "CONTRACT_RESERVATION_OVERLAP", "Ce véhicule est déjà réservé sur tout ou partie de cette période.");
  }
  const contractConflict = await contractRepository.hasContractOverlap(
    vehicleId,
    startDateTime,
    endDateTime,
    contractId,
    executor,
  );
  if (contractConflict) {
    throw new AppError(409, "CONTRACT_OVERLAP", "Ce véhicule possède déjà un contrat actif sur tout ou partie de cette période.");
  }
}

function valuesWithCalculation(
  input: ContractWrite,
  tariffSnapshot: TariffSnapshot,
): ContractWriteValues {
  const calculation = calculateContractAmount(
    rentalDays(input.startDateTime, input.endDateTime),
    input.returnMileage,
    input.departureMileage,
    input.allowedMileage,
    tariffSnapshot,
  );
  if (Number(tariffSnapshot.caution) > calculation.totalAmount) {
    throw new AppError(400, "CAUTION_EXCEEDS_TOTAL", "L’avance (caution) ne peut pas dépasser le montant total.");
  }
  if (calculation.totalAmount > 99_999_999.99) {
    throw new AppError(400, "CONTRACT_AMOUNT_TOO_LARGE", "Le total du contrat dépasse la limite autorisée.");
  }
  return {
    ...input,
    extraKilometers: calculation.extraKilometers,
    totalAmount: calculation.totalAmount,
    tariffSnapshot,
  };
}

export const contractService = {
  async list(query: ContractListQuery) {
    const result = await contractRepository.list(query);
    return {
      data: result.rows,
      pagination: pageResult(query.page, query.limit, result.total),
      meta: result.meta,
    };
  },

  async get(id: number) {
    const contract = await contractRepository.findById(id);
    if (!contract) throw new AppError(404, "CONTRACT_NOT_FOUND", "Ce contrat est introuvable.");
    return contract;
  },

  async availableVehicles(query: ContractAvailabilityQuery) {
    return contractRepository.listAvailableVehicles(
      query.debut,
      query.fin,
      query.reservationId ?? null,
      query.contractId ?? null,
    );
  },

  async tariffsForVehicle(vehicleId: number) {
    return contractRepository.tariffsForVehicle(vehicleId);
  },

  async create(input: ContractWrite, context: ActivityContext) {
    const connection = await pool.connect();
    try {
      await connection.query("BEGIN");
      await validateClient(input.clientId, connection);
      const linkedReservation = await validateReservationLink(input.reservationId, input, connection);
      if (linkedReservation) {
        input = {
          ...input,
          dailyRate: Number(linkedReservation.dailyRate ?? input.dailyRate),
          caution: Number(linkedReservation.caution),
        };
      }
      const { tariff } = await validateVehicleAndTariff(input.vehicleId, input.tariffId, connection);
      await assertNoOverlap(
        input.vehicleId,
        input.startDateTime,
        input.endDateTime,
        input.reservationId,
        null,
        connection,
      );

      const tariffSnapshot = toTariffSnapshot(tariff, input);
      const values = valuesWithCalculation(input, tariffSnapshot);
      const created = await contractRepository.create(values, connection);
      if (!created) throw new AppError(500, "CONTRACT_CREATE_FAILED", "Le contrat n’a pas pu être créé.");
      await tresorerieService.recordContractAdvance({
        clientId: input.clientId,
        contractId: created.id,
        reservationId: input.reservationId ?? null,
        amount: Number(tariffSnapshot.caution),
        accountId: input.accountId,
        date: new Intl.DateTimeFormat("en-CA", {
          timeZone: "Africa/Algiers",
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
        }).format(new Date()),
      }, connection, context);
      const contract = await contractRepository.findById(created.id, connection);
      await recordActivity(connection, context, {
        action: "creation",
        module: "contrats",
        entityId: created.id,
        entityLabel: `${contract?.contractNumber ?? `CON-${created.id}`} - ${contract?.vehicleBrand ?? ""} ${contract?.vehicleModel ?? ""}`.trim(),
      });
      await connection.query("COMMIT");
      return this.get(created.id);
    } catch (error) {
      await connection.query("ROLLBACK");
      throw error;
    } finally {
      connection.release();
    }
  },

  async update(id: number, changes: ContractUpdate, context: ActivityContext) {
    const connection = await pool.connect();
    try {
      await connection.query("BEGIN");
      const existing = await contractRepository.findForUpdate(id, connection);
      if (!existing) throw new AppError(404, "CONTRACT_NOT_FOUND", "Ce contrat est introuvable.");

      let input: ContractWrite = {
        clientId: changes.clientId ?? existing.clientId,
        vehicleId: changes.vehicleId ?? existing.vehicleId,
        tariffId: changes.tariffId ?? existing.tariffId,
        dailyRate: changes.dailyRate ?? Number(existing.tariffSnapshot.dailyRate ?? 0),
        includedDays: changes.includedDays === undefined
          ? existing.tariffSnapshot.includedDays
          : changes.includedDays,
        caution: changes.caution ?? Number(existing.tariffSnapshot.caution ?? 0),
        extraKmRate: changes.extraKmRate ?? Number(existing.tariffSnapshot.extraKmRate ?? 0),
        stampAmount: changes.stampAmount ?? Number(existing.tariffSnapshot.stampAmount ?? 0),
        vatRate: changes.vatRate ?? Number(existing.tariffSnapshot.vatRate ?? 0),
        paymentMethod: changes.paymentMethod === undefined
          ? existing.tariffSnapshot.paymentMethod
          : changes.paymentMethod,
        reservationId: changes.reservationId === undefined ? existing.reservationId : changes.reservationId,
        startDateTime: changes.startDateTime ?? existing.startDateTime,
        endDateTime: changes.endDateTime ?? existing.endDateTime,
        departureMileage: changes.departureMileage ?? Number(existing.departureMileage),
        allowedMileage: changes.allowedMileage ?? Number(existing.allowedMileage),
        returnMileage: changes.returnMileage === undefined
          ? (existing.returnMileage === null ? null : Number(existing.returnMileage))
          : changes.returnMileage,
        nextServiceMileage: changes.nextServiceMileage === undefined
          ? (existing.nextServiceMileage === null ? null : Number(existing.nextServiceMileage))
          : changes.nextServiceMileage,
        status: changes.status ?? existing.status as ContractWrite["status"],
      };
      if (input.endDateTime <= input.startDateTime) {
        throw new AppError(400, "INVALID_CONTRACT_DATES", "La date de retour doit être postérieure à la date de départ.");
      }
      if (input.returnMileage != null && input.returnMileage < input.departureMileage) {
        throw new AppError(400, "INVALID_CONTRACT_MILEAGE", "Le kilométrage au retour doit être supérieur ou égal au kilométrage de départ.");
      }

      await validateClient(input.clientId, connection);
      const linkedReservation = await validateReservationLink(input.reservationId, input, connection, id);
      if (linkedReservation) {
        input = {
          ...input,
          dailyRate: Number(linkedReservation.dailyRate ?? input.dailyRate),
          caution: Number(linkedReservation.caution),
        };
      } else if (
        existing.reservationId === null
        && Number(input.caution) !== Number(existing.tariffSnapshot.caution ?? 0)
      ) {
        throw new AppError(
          409,
          "CONTRACT_ADVANCE_IMMUTABLE",
          "L’avance d’un contrat enregistré ne peut pas être modifiée ici. Enregistrez un versement ou un remboursement séparément.",
        );
      }
      await validateVehicle(input.vehicleId, connection);
      const baseTariff = input.tariffId === existing.tariffId
        ? existing.tariffSnapshot
        : (await validateVehicleAndTariff(input.vehicleId, input.tariffId, connection)).tariff;
      if (input.tariffId !== existing.tariffId) {
        input = {
          ...input,
          dailyRate: changes.dailyRate ?? Number(baseTariff.dailyRate ?? 0),
          includedDays: changes.includedDays === undefined ? baseTariff.includedDays : changes.includedDays,
          caution: changes.caution ?? Number(baseTariff.caution ?? 0),
          extraKmRate: changes.extraKmRate ?? Number(baseTariff.extraKmRate ?? 0),
          stampAmount: changes.stampAmount ?? Number(baseTariff.stampAmount ?? 0),
          vatRate: changes.vatRate ?? Number(baseTariff.vatRate ?? 0),
          paymentMethod: changes.paymentMethod === undefined ? baseTariff.paymentMethod : changes.paymentMethod,
        };
      }
      const tariffSnapshot = toTariffSnapshot(baseTariff, input);
      if (input.status !== "annule") {
        await assertNoOverlap(input.vehicleId, input.startDateTime, input.endDateTime, input.reservationId, id, connection);
      }

      const values = valuesWithCalculation(input, tariffSnapshot);
      await contractRepository.update(id, values, connection);
      const updated = await contractRepository.findById(id, connection);
      await recordActivity(connection, context, {
        action: "modification",
        module: "contrats",
        entityId: id,
        entityLabel: `${updated?.contractNumber ?? `CON-${id}`} - ${updated?.vehicleBrand ?? ""} ${updated?.vehicleModel ?? ""}`.trim(),
        details: changedFields(
          {
            startDateTime: existing.startDateTime,
            endDateTime: existing.endDateTime,
            status: existing.status,
            totalAmount: existing.totalAmount,
            caution: existing.tariffSnapshot.caution,
            departureMileage: existing.departureMileage,
            returnMileage: existing.returnMileage,
          },
          {
            startDateTime: input.startDateTime,
            endDateTime: input.endDateTime,
            status: input.status,
            totalAmount: values.totalAmount,
            caution: tariffSnapshot.caution,
            departureMileage: input.departureMileage,
            returnMileage: input.returnMileage,
          },
          ["startDateTime", "endDateTime", "status", "totalAmount", "caution", "departureMileage", "returnMileage"],
        ),
      });
      await connection.query("COMMIT");
      return updated;
    } catch (error) {
      await connection.query("ROLLBACK");
      throw error;
    } finally {
      connection.release();
    }
  },

  async cancel(id: number, context: ActivityContext) {
    const connection = await pool.connect();
    try {
      await connection.query("BEGIN");
      const existing = await contractRepository.findForUpdate(id, connection);
      if (!existing) throw new AppError(404, "CONTRACT_NOT_FOUND", "Ce contrat est introuvable.");
      if (existing.status === "annule" || existing.status === "termine") {
        throw new AppError(409, "CONTRACT_NOT_CANCELLABLE", "Ce contrat est déjà annulé ou terminé.");
      }
      await contractRepository.cancel(id, connection);
      await recordActivity(connection, context, {
        action: "modification",
        module: "contrats",
        entityId: id,
        entityLabel: `CON-${String(id).padStart(6, "0")}`,
        details: { status: { before: existing.status, after: "annule" } },
      });
      await connection.query("COMMIT");
    } catch (error) {
      await connection.query("ROLLBACK");
      throw error;
    } finally {
      connection.release();
    }
  },

  async deleteDraft(id: number, context: ActivityContext) {
    const connection = await pool.connect();
    try {
      await connection.query("BEGIN");
      const existing = await contractRepository.findForUpdate(id, connection);
      if (!existing) throw new AppError(404, "CONTRACT_NOT_FOUND", "Ce contrat est introuvable.");
      if (existing.status !== "brouillon") {
        throw new AppError(409, "CONTRACT_MUST_BE_CANCELLED", "Un contrat émis doit être annulé pour conserver son historique.");
      }
      await contractRepository.deleteDraft(id, connection);
      await recordActivity(connection, context, {
        action: "suppression",
        module: "contrats",
        entityId: id,
        entityLabel: `CON-${String(id).padStart(6, "0")}`,
      });
      await connection.query("COMMIT");
    } catch (error) {
      await connection.query("ROLLBACK");
      throw error;
    } finally {
      connection.release();
    }
  },

  async logPdfGenerated(id: number, context: ActivityContext) {
    const connection = await pool.connect();
    try {
      await connection.query("BEGIN");
      const contract = await contractRepository.findById(id, connection);
      if (!contract) throw new AppError(404, "CONTRACT_NOT_FOUND", "Ce contrat est introuvable.");
      await recordActivity(connection, context, {
        action: "impression",
        module: "contrats",
        entityId: id,
        entityLabel: `${contract.contractNumber} - ${contract.vehicleBrand ?? ""} ${contract.vehicleModel ?? ""}`.trim(),
      });
      await connection.query("COMMIT");
    } catch (error) {
      await connection.query("ROLLBACK");
      throw error;
    } finally {
      connection.release();
    }
  },
};

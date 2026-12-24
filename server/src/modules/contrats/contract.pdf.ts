import PDFDocument from "pdfkit";
import type { Response } from "express";
import { env } from "../../config/env";
import type { ReservationRecord } from "../reservations/reservation.repository";
import { contractArticles } from "./contract-articles";

export interface ContractPdfExtras {
  contractNumber: string;
  clientAddress: string;
  clientBirthDate: string | null;
  clientIdentityNumber: string | null;
  clientLicenseNumber: string | null;
  clientLicenseExpiry: string | null;
  allowedMileage: string;
  returnMileage: string | null;
  extraKilometers: string | null;
  nextServiceMileage: string | null;
  includedDays: number | null;
  paymentMethod: string | null;
  extraKmRate: string;
  stampAmount: string;
  vatRate: number;
  paymentAmount: string;
  createdAt: string;
  vehicleYear: number | null;
  vehicleColor: string | null;
  lateHourRate: number;
  location: string;
  agencyIdentifiers?: {
    registerNumber: string | null;
    nin: string | null;
    nis: string | null;
    articleNumber: string | null;
  };
}

const page = { width: 595.28, height: 841.89, margin: 42.52 };
const contentWidth = page.width - page.margin * 2;
const missingValue = "............";

function formatAmount(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === "") return missingValue;
  const amount = Number(value);
  if (!Number.isFinite(amount)) return missingValue;
  const formatted = new Intl.NumberFormat("fr-FR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount).replace(/[\u00A0\u202F]/g, " ");
  return `${formatted} DA`;
}

function formatDate(value: string | null | undefined): string {
  if (!value) return missingValue;
  const date = new Date(`${value.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return missingValue;
  return new Intl.DateTimeFormat("fr-FR", { timeZone: "UTC" }).format(date);
}

function formatDateTime(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? formatDate(value) : formatDate(date.toISOString());
}

function dateTimePart(value: string | null | undefined): string {
  if (!value) return missingValue;
  const match = value.match(/(?:T|\s)(\d{2}:\d{2})/);
  return match?.[1] ?? missingValue;
}

function drawInfoBox(
  document: PDFKit.PDFDocument,
  x: number,
  y: number,
  width: number,
  height: number,
  title: string,
  fields: Array<[string, string | null | undefined]>,
): void {
  document.save();
  document.lineWidth(0.65).strokeColor("#a8a8a8").rect(x, y, width, height).stroke();
  document.font("Helvetica-Bold").fontSize(9).fillColor("#202020")
    .text(title, x + 10, y + 9, { width: width - 20 });
  document.moveTo(x + 10, y + 25).lineTo(x + width - 10, y + 25).strokeColor("#d0d0d0").stroke();

  let fieldY = y + 32;
  const fieldWidth = width - 20;
  for (const [label, rawValue] of fields) {
    const value = rawValue?.trim();
    if (!value) continue;
    document.font("Helvetica").fontSize(7.5);
    const height = document.heightOfString(`${label} : ${value}`, { width: fieldWidth });
    document.font("Helvetica-Bold").fontSize(7.5).fillColor("#202020")
      .text(`${label} : `, x + 10, fieldY, { continued: true });
    document.font("Helvetica").fontSize(7.5).fillColor("#202020")
      .text(value, { width: fieldWidth - 2 });
    fieldY += Math.max(10, height) + 1;
  }
  document.restore();
}

function articleText(
  document: PDFKit.PDFDocument,
  text: string,
  values: Record<string, string>,
  width: number,
): void {
  const parts = text.split(/(\{\{[a-z_]+\}\})/g).filter(Boolean);
  parts.forEach((part, index) => {
    const key = part.startsWith("{{") ? part.slice(2, -2) : null;
    const segment = key ? values[key] ?? missingValue : part;
    const options = {
      width,
      align: "left" as const,
      lineGap: 1.5,
      continued: index < parts.length - 1,
    };
    document.font(key ? "Helvetica-Bold" : "Helvetica").fontSize(8.7).fillColor("#202020");
    if (index === 0) document.text(segment, page.margin, document.y, options);
    else document.text(segment, options);
  });
}

export function createContractPdf(
  reservation: ReservationRecord,
  response: Response,
  extras?: ContractPdfExtras,
): void {
  const document = new PDFDocument({
    size: "A4",
    margins: {
      top: page.margin,
      right: page.margin,
      bottom: page.margin,
      left: page.margin,
    },
    bufferPages: true,
  });
  document.on("error", (error) => response.destroy(error));
  document.pipe(response);

  const startDate = formatDate(reservation.startDateTime);
  const endDate = formatDate(reservation.endDateTime);
  const createdAt = extras?.createdAt ?? new Date().toISOString();
  const contractNumber = extras?.contractNumber ?? `CON-${reservation.number}`;

  const titleY = page.margin + 1;
  const contractNumberY = titleY + 34;
  const identifiersY = contractNumberY + 23;
  document.fillColor("#202020").font("Helvetica-Bold").fontSize(17)
    .text("CONTRAT DE LOCATION", page.margin, titleY, { width: contentWidth, align: "center", lineBreak: false });
  document.font("Helvetica").fontSize(9).fillColor("#404040")
    .text("N\u00B0 " + contractNumber, page.margin, contractNumberY, { width: contentWidth, align: "center", lineBreak: false });
  const identifiers = extras?.agencyIdentifiers;
  const identifierColumns = [
    { label: "R.C.N\u00B0 " + (identifiers?.registerNumber?.trim() || "\u2014"), width: contentWidth * 0.23, align: "left" as const },
    { label: "N.I.N " + (identifiers?.nin?.trim() || "\u2014"), width: contentWidth * 0.20, align: "center" as const },
    { label: "N.I.S " + (identifiers?.nis?.trim() || "\u2014"), width: contentWidth * 0.34, align: "center" as const },
    { label: "N\u00B0ART " + (identifiers?.articleNumber?.trim() || "\u2014"), width: contentWidth * 0.23, align: "right" as const },
  ];
  let identifierX = page.margin;
  document.font("Helvetica-Bold").fontSize(8.5).fillColor("#404040");
  identifierColumns.forEach(({ label, width, align }) => {
    document.text(label, identifierX, identifiersY, { width, align, lineBreak: false, ellipsis: true });
    identifierX += width;
  });
  const headerBottomY = identifiersY + 18;
  document.moveTo(page.margin, headerBottomY).lineTo(page.width - page.margin, headerBottomY)
    .lineWidth(0.8).strokeColor("#b8b8b8").stroke();
  document.y = headerBottomY + 12;
  document.x = page.margin;
  const frameY = document.y;
  const frameGap = 10;
  const frameWidth = (contentWidth - frameGap) / 2;
  const frameHeight = 128;
  const address = extras?.clientAddress || [reservation.clientAddress, reservation.clientCity].filter(Boolean).join(", ");

  drawInfoBox(document, page.margin, frameY, frameWidth, frameHeight, "LOCATAIRE", [
    ["Nom et prénom", reservation.clientName],
    ["Date de naissance", reservation.clientBirthDate ? formatDate(reservation.clientBirthDate) : null],
    ["Adresse", address],
    ["Téléphone", reservation.clientPhone],
    ["N° de permis", reservation.clientLicenseNumber],
    ["Expiration du permis", reservation.clientLicenseExpiry ? formatDate(reservation.clientLicenseExpiry) : null],
    ["Pièce d'identité", reservation.clientIdentityNumber],
  ]);
  drawInfoBox(document, page.margin + frameWidth + frameGap, frameY, frameWidth, frameHeight, "VÉHICULE", [
    ["Marque et modèle", `${reservation.vehicleBrand ?? ""} ${reservation.vehicleModel ?? ""}`.trim()],
    ["Immatriculation", reservation.registration],
    ["Couleur", extras?.vehicleColor ?? reservation.vehicleColor],
    ["Année", extras?.vehicleYear ? String(extras.vehicleYear) : reservation.vehicleYear ? String(reservation.vehicleYear) : null],
    ["Carburant", reservation.fuel],
    ["Kilométrage de départ", reservation.mileage === null ? null : `${reservation.mileage} km`],
  ]);
  document.y = frameY + frameHeight + 12;
  document.x = page.margin;

  const values: Record<string, string> = {
    duree_jours: String(reservation.days),
    date_depart: startDate,
    heure_depart: dateTimePart(reservation.startDateTime),
    date_retour: endDate,
    heure_retour: dateTimePart(reservation.endDateTime),
    tarif_jour: formatAmount(reservation.dailyRate).replace(/ DA$/, ""),
    km_autorise: extras?.allowedMileage || missingValue,
    km_depart: reservation.mileage === null ? missingValue : `${reservation.mileage} km`,
    km_retour: extras?.returnMileage ? `${extras.returnMileage} km` : missingValue,
    tarif_km_supplementaire: extras?.extraKmRate && extras.extraKmRate !== missingValue
      ? formatAmount(extras.extraKmRate).replace(/ DA$/, "")
      : missingValue,
    tarif_retard_heure: formatAmount(extras?.lateHourRate ?? env.CONTRACT_LATE_HOUR_RATE).replace(/ DA$/, ""),
  };

  const financialSummaryHeight = 54;
  const signatureReserve = 82;
  const finalBlockHeight = financialSummaryHeight + 10 + signatureReserve;
  for (const article of contractArticles) {
    document.font("Helvetica").fontSize(8.7);
    const textHeight = document.heightOfString(article.body.replace(
      /\{\{([a-z_]+)\}\}/g,
      (_placeholder, key: string) => values[key] ?? missingValue,
    ), { width: contentWidth, align: "left", lineGap: 1.5 });
    const blockHeight = 15 + textHeight + 7;
    if (document.y + blockHeight > page.height - page.margin - finalBlockHeight) {
      document.addPage();
    }

    document.font("Helvetica-Bold").fontSize(9).fillColor("#202020")
      .text(article.title, page.margin, document.y, { width: contentWidth, align: "left" });
    document.moveDown(0.1);
    articleText(document, article.body, values, contentWidth);
    document.moveDown(0.35);
  }

  document.addPage();
  document.font("Helvetica-Bold").fontSize(13).fillColor("#202020")
    .text("ÉTAT DU VÉHICULE ET INSPECTION", page.margin, page.margin, { width: contentWidth, align: "center" });
  document.moveDown(0.7);
  document.font("Helvetica").fontSize(9).fillColor("#202020")
    .text("Cocher l’état constaté au départ et décrire les défauts dans les observations.", { width: contentWidth });
  document.moveDown(0.55);
  const inspectionRows = ["Carrosserie et peinture", "Pneus et jantes", "Pare-brise, vitres et rétroviseurs", "Feux et clignotants", "Habitacle et sièges", "Équipements et accessoires", "Niveau de carburant", "Kilométrage de départ / retour"];
  const colWidths = [contentWidth * 0.43, contentWidth * 0.14, contentWidth * 0.14, contentWidth * 0.29];
  const rowHeight = 27;
  const drawInspectionRow = (cells: string[], header = false) => {
    const y = document.y;
    document.save().fillColor(header ? "#eeeeee" : "#ffffff").rect(page.margin, y, contentWidth, rowHeight).fill()
      .lineWidth(0.5).strokeColor("#a8a8a8").rect(page.margin, y, contentWidth, rowHeight).stroke();
    let x = page.margin;
    cells.forEach((cell, index) => {
      if (index > 0) document.moveTo(x, y).lineTo(x, y + rowHeight).stroke();
      document.font(header ? "Helvetica-Bold" : "Helvetica").fontSize(header ? 8 : 8.5).fillColor("#202020")
        .text(cell, x + 5, y + 8, { width: colWidths[index]! - 10, height: rowHeight - 10, ellipsis: true });
      x += colWidths[index]!;
    });
    document.restore();
    document.y = y + rowHeight;
  };
  drawInspectionRow(["Élément", "Bon", "À signaler", "Observations"], true);
  inspectionRows.forEach((label) => drawInspectionRow([label, "[ ]", "[ ]", ""]));
  document.moveDown(0.5);
  const addBlankLines = (label: string, count: number) => {
    document.font("Helvetica-Bold").fontSize(9).fillColor("#202020").text(label, { width: contentWidth });
    document.moveDown(0.22);
    for (let i = 0; i < count; i += 1) {
      const y = document.y + 11;
      document.moveTo(page.margin, y).lineTo(page.width - page.margin, y).lineWidth(0.45).strokeColor("#b8b8b8").stroke();
      document.y = y + 16;
    }
    document.moveDown(0.2);
  };
  addBlankLines("Accessoires remis", 2);
  addBlankLines("Dommages ou anomalies constatés", 3);
  addBlankLines("Observations complémentaires", 3);

  if (document.y + finalBlockHeight > page.height - page.margin) document.addPage();
  const summaryY = document.y + 3;
  document.save();
  document.lineWidth(0.65).strokeColor("#a8a8a8")
    .rect(page.margin, summaryY, contentWidth, financialSummaryHeight).stroke();
  document.font("Helvetica-Bold").fontSize(8.5).fillColor("#202020")
    .text("RÉCAPITULATIF FINANCIER", page.margin + 10, summaryY + 8, { width: contentWidth - 20 });
  const paid = Number(reservation.paidAmount);
  const advance = Number(reservation.caution);
  const summaryFields: Array<[string, string]> = [
    ["Montant total", formatAmount(reservation.totalAmount)],
    ["Avance (caution)", formatAmount(reservation.caution)],
    ["Autres versements", formatAmount(Number.isFinite(paid - advance) ? Math.max(0, paid - advance) : 0)],
    ["Reste à payer", formatAmount(reservation.balanceDue)],
  ];
  summaryFields.forEach(([label, value], index) => {
    const column = index % 2;
    const row = Math.floor(index / 2);
    const x = page.margin + 10 + column * (contentWidth / 2);
    const y = summaryY + 25 + row * 14;
    document.font("Helvetica-Bold").fontSize(8).fillColor("#202020")
      .text(`${label} : `, x, y, { continued: true });
    document.font("Helvetica").fontSize(8).text(value, { width: contentWidth / 2 - 20 });
  });
  document.restore();
  document.y = summaryY + financialSummaryHeight + 10;

  const signatureY = Math.max(document.y + 4, page.height - page.margin - 72);
  const signatureWidth = (contentWidth - 36) / 2;
  document.moveTo(page.margin, signatureY).lineTo(page.width - page.margin, signatureY)
    .lineWidth(0.55).strokeColor("#c5c5c5").stroke();
  document.font("Helvetica-Bold").fontSize(9).fillColor("#202020")
    .text("Signature du client", page.margin, signatureY + 9, { width: signatureWidth });
  document.text("Cachet et signature", page.margin + signatureWidth + 36, signatureY + 9, {
    width: signatureWidth,
    align: "right",
  });
  document.font("Helvetica").fontSize(8).fillColor("#404040")
    .text(`${extras?.location || missingValue}, le ${formatDateTime(createdAt)}`, page.margin, signatureY + 56, {
      width: contentWidth,
      align: "center",
    });

  document.end();
}

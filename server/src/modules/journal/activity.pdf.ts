import PDFDocument from "pdfkit";
import type { Response } from "express";
import type { ActivityFilter } from "./activity.schemas";
import type { ActivityRecord } from "./activity.repository";

const page = { width: 841.89, height: 595.28, margin: 28 };
const columns = [
  { title: "N°", width: 28 },
  { title: "Date et heure", width: 94 },
  { title: "Utilisateur", width: 92 },
  { title: "Action", width: 66 },
  { title: "Module", width: 74 },
  { title: "Élément concerné", width: 145 },
  { title: "Détails", width: 270 },
];
const tableWidth = columns.reduce((total, column) => total + column.width, 0);

function dateTime(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("fr-FR", {
    timeZone: "Africa/Algiers",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(date);
}

function actionLabel(action: string) {
  return {
    creation: "Création",
    modification: "Modification",
    suppression: "Suppression",
    connexion: "Connexion",
    deconnexion: "Déconnexion",
    impression: "Impression",
    export: "Export",
  }[action] ?? action;
}

function moduleLabel(module: string) {
  return {
    authentification: "Authentification",
    clients: "Clients",
    contrats: "Contrats",
    vehicules: "Véhicules",
    reservations: "Réservations",
    comptes: "Comptes de trésorerie",
    versements: "Versements",
    depenses: "Dépenses",
    familles_depense: "Familles de dépense",
    tiers: "Tiers",
    journal: "Journal d’activité",
  }[module] ?? module;
}

function shortDate(value: string) {
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat("fr-FR", { timeZone: "UTC" }).format(date);
}

function displayValue(value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

function fieldLabel(field: string) {
  return {
    amount: "Montant",
    date: "Date",
    type: "Type",
    status: "Statut",
    startDate: "Date de début",
    endDate: "Date de retour",
    dailyRate: "Tarif journalier",
    caution: "Avance",
    deposit: "Autre versement",
    totalAmount: "Montant total",
    direction: "Sens",
    label: "Libellé",
    reference: "Référence",
    time: "Heure",
    familyId: "Famille",
    accountId: "Compte",
    tierId: "Tiers",
    name: "Nom",
    address: "Adresse",
    active: "Actif",
    from: "Du",
    to: "Au",
    userId: "Utilisateur",
    module: "Module",
    action: "Action",
    search: "Recherche",
  }[field] ?? field;
}

function summarizeDetails(details: Record<string, unknown>) {
  const entries = Object.entries(details);
  if (!entries.length) return "—";
  return entries.map(([field, value]) => {
    if (typeof value === "object" && value !== null && "before" in value && "after" in value) {
      const change = value as { before: unknown; after: unknown };
      return `${fieldLabel(field)} : ${displayValue(change.before)} -> ${displayValue(change.after)}`;
    }
    return `${fieldLabel(field)} : ${displayValue(value)}`;
  }).join(" ; ").slice(0, 1000);
}

function filterSummary(filters: ActivityFilter) {
  const values = [
    filters.from || filters.to
      ? `Période : ${filters.from ? shortDate(filters.from) : "—"} au ${filters.to ? shortDate(filters.to) : "—"}`
      : "Période : complète",
    filters.userId ? `Utilisateur : ${filters.userId}` : "",
    filters.module ? `Module : ${moduleLabel(filters.module)}` : "",
    filters.action ? `Action : ${actionLabel(filters.action)}` : "",
    filters.q ? `Recherche : ${filters.q}` : "",
  ].filter(Boolean);
  return values.join(" · ").slice(0, 220);
}

function drawTableHeader(document: PDFKit.PDFDocument, y: number) {
  document.save();
  document.rect(page.margin, y, tableWidth, 20).fill("#e8e8e8");
  let x = page.margin;
  for (const column of columns) {
    document.font("Helvetica-Bold").fontSize(7).fillColor("#111")
      .text(column.title, x + 4, y + 6, { width: column.width - 8, height: 9 });
    document.moveTo(x, y).lineTo(x, y + 20).strokeColor("#bdbdbd").lineWidth(0.35).stroke();
    x += column.width;
  }
  document.moveTo(page.margin + tableWidth, y).lineTo(page.margin + tableWidth, y + 20)
    .strokeColor("#bdbdbd").lineWidth(0.35).stroke();
  document.moveTo(page.margin, y + 20).lineTo(page.margin + tableWidth, y + 20)
    .strokeColor("#bdbdbd").lineWidth(0.35).stroke();
  document.restore();
}

function drawPageHeader(
  document: PDFKit.PDFDocument,
  filters: ActivityFilter,
  generatedAt: string,
  generatedBy: string,
) {
  document.font("Helvetica-Bold").fontSize(14).fillColor("#111")
    .text("FM_CARE — Bilan d’activité", page.margin, 20, { width: tableWidth });
  document.font("Helvetica").fontSize(7).fillColor("#333")
    .text(filterSummary(filters), page.margin, 43, { width: tableWidth, height: 11 });
  document.text(`Édité le ${dateTime(generatedAt)} · Par ${generatedBy}`, page.margin, 58, {
    width: tableWidth,
    height: 11,
  });
  document.moveTo(page.margin, 76).lineTo(page.margin + tableWidth, 76)
    .lineWidth(0.6).strokeColor("#bdbdbd").stroke();
  drawTableHeader(document, 84);
  document.y = 107;
}

export function createActivityReportPdf(
  rows: ActivityRecord[],
  filters: ActivityFilter,
  generatedAt: string,
  generatedBy: string,
  response: Response,
) {
  const document = new PDFDocument({
    size: "A4",
    layout: "landscape",
    margins: { top: 20, right: page.margin, bottom: 30, left: page.margin },
    bufferPages: true,
  });
  document.on("error", (error) => response.destroy(error));
  document.pipe(response);
  drawPageHeader(document, filters, generatedAt, generatedBy);

  rows.forEach((row, index) => {
    const cells = [
      String(index + 1),
      dateTime(row.dateAction),
      row.userName,
      actionLabel(row.action),
      moduleLabel(row.module),
      row.entityLabel,
      summarizeDetails(row.details ?? {}),
    ];
    const heights = cells.map((value, cellIndex) => {
      const column = columns[cellIndex];
      return column
        ? document.font("Helvetica").fontSize(6.4).heightOfString(value, {
            width: column.width - 8,
            lineGap: 0.6,
          })
        : 0;
    });
    const rowHeight = Math.max(19, ...heights.map((height) => height + 8));
    if (document.y + rowHeight > page.height - 34) {
      document.addPage();
      drawPageHeader(document, filters, generatedAt, generatedBy);
    }
    const y = document.y;
    document.save();
    if (index % 2 === 1) document.rect(page.margin, y, tableWidth, rowHeight).fill("#f6f6f6");
    let x = page.margin;
    cells.forEach((value, cellIndex) => {
      const column = columns[cellIndex];
      if (!column) return;
      const width = column.width;
      document.font("Helvetica").fontSize(6.4).fillColor("#111")
        .text(value, x + 4, y + 4, { width: width - 8, height: rowHeight - 8, lineGap: 0.6 });
      document.moveTo(x, y).lineTo(x, y + rowHeight).strokeColor("#d1d1d1").lineWidth(0.3).stroke();
      x += width;
    });
    document.moveTo(page.margin + tableWidth, y).lineTo(page.margin + tableWidth, y + rowHeight)
      .strokeColor("#d1d1d1").lineWidth(0.3).stroke();
    document.moveTo(page.margin, y + rowHeight).lineTo(page.margin + tableWidth, y + rowHeight)
      .strokeColor("#d1d1d1").lineWidth(0.3).stroke();
    document.restore();
    document.y = y + rowHeight;
  });

  const pages = document.bufferedPageRange();
  for (let index = 0; index < pages.count; index += 1) {
    document.switchToPage(pages.start + index);
    document.font("Helvetica").fontSize(7).fillColor("#333")
      .text(`Page ${index + 1} / ${pages.count}`, page.margin, page.height - 23, {
        width: tableWidth,
        align: "right",
      });
  }
  document.end();
}

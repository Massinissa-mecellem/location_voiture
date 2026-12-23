import { Car, ChevronLeft, ChevronRight, Plus } from "lucide-react";
import type { PlanningVehicle, Reservation, ReservationStatus } from "../../shared/types";
import { useRangeSelection, type SelectedRange } from "./useRangeSelection";
import { formatDa, formatScheduleDateTimeFr } from "../../shared/formatters";

const DAY_IN_MILLISECONDS = 86_400_000;
const ACTIVE_STATUSES = new Set<ReservationStatus>(["en_attente", "confirmee", "en_cours"]);

const statusLabels: Record<ReservationStatus, string> = {
  en_attente: "En attente",
  confirmee: "Confirmée",
  en_cours: "En cours",
  terminee: "Terminée",
  annulee: "Annulée",
};

function addDays(date: string, count: number): string {
  const parsed = new Date(`${date}T00:00:00Z`);
  parsed.setUTCDate(parsed.getUTCDate() + count);
  return parsed.toISOString().slice(0, 10);
}

function dayDifference(start: string, end: string): number {
  return Math.round((Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / DAY_IN_MILLISECONDS);
}

function datesInRange(from: string, to: string): string[] {
  const count = dayDifference(from, to) + 1;
  return Array.from({ length: count }, (_, index) => addDays(from, index));
}

function dateParts(date: string) {
  const parsed = new Date(`${date}T00:00:00Z`);
  return {
    weekday: new Intl.DateTimeFormat("fr-FR", { weekday: "short", timeZone: "UTC" }).format(parsed),
    day: new Intl.DateTimeFormat("fr-FR", { day: "2-digit", timeZone: "UTC" }).format(parsed),
    month: new Intl.DateTimeFormat("fr-FR", { month: "short", timeZone: "UTC" }).format(parsed),
    monthYear: new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" }).format(parsed),
  };
}

function displayDate(date: string): string {
  return new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeZone: "UTC" })
    .format(new Date(`${date}T00:00:00Z`));
}

function formatMonthDay(date: string): string {
  return new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", timeZone: "UTC" })
    .format(new Date(`${date}T00:00:00Z`));
}

function algeriaToday(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Algiers",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  return `${parts.find((part) => part.type === "year")?.value}-${parts.find((part) => part.type === "month")?.value}-${parts.find((part) => part.type === "day")?.value}`;
}

function vehicleStatusLabel(status: PlanningVehicle["status"]): string {
  if (status === "loue") return "Loué";
  if (status === "maintenance") return "Maintenance";
  if (status === "hors_service") return "Hors service";
  return "Disponible";
}

function reservationTitle(reservation: Reservation, vehicle: PlanningVehicle): string {
  return [
    `Client : ${reservation.clientName}`,
    `Véhicule : ${vehicle.brand ?? ""} ${vehicle.model ?? ""} (${vehicle.registration ?? "sans immatriculation"})`,
    `Dates : du ${formatScheduleDateTimeFr(reservation.startDateTime)} au ${formatScheduleDateTimeFr(reservation.endDateTime)}`,
    `Statut : ${statusLabels[reservation.status]}`,
    `Montant : ${formatDa(reservation.totalAmount)}`,
  ].join("\n");
}

function monthGroups(days: string[]) {
  const groups: { label: string; start: number; count: number }[] = [];
  for (const [index, date] of days.entries()) {
    const label = dateParts(date).monthYear;
    const previous = groups[groups.length - 1];
    if (previous?.label === label) previous.count += 1;
    else groups.push({ label, start: index, count: 1 });
  }
  return groups;
}

function rangeIndexes(range: SelectedRange | null) {
  if (!range) return null;
  return {
    first: Math.min(range.anchorIndex, range.focusIndex),
    last: Math.max(range.anchorIndex, range.focusIndex),
  };
}

function gridColumnsForDays(dayCount: number): string {
  return `var(--planning-vehicle-width) repeat(${dayCount}, minmax(64px, 1fr))`;
}

function gridMinimumWidth(dayCount: number): string {
  return `max(100%, calc(var(--planning-vehicle-width) + ${dayCount * 64}px))`;
}

export function ReservationPlanning({
  vehicles,
  from,
  to,
  onCellSelected,
  onReservationSelected,
}: {
  vehicles: PlanningVehicle[];
  from: string;
  to: string;
  onCellSelected: (vehicleId: number, startDate: string, endDateExclusive: string, dailyRate: number) => void;
  onReservationSelected: (reservation: Reservation) => void;
}) {
  const days = datesInRange(from, to);
  const today = algeriaToday();
  const groups = monthGroups(days);
  const vehiclesById = new Map(vehicles.map((vehicle) => [vehicle.id, vehicle]));
  const canSelect = (vehicleId: number, dayIndex: number) => {
    const date = days[dayIndex];
    const vehicle = vehiclesById.get(vehicleId);
    if (!date || date < today || !vehicle || vehicle.status === "maintenance" || vehicle.status === "hors_service") return false;
    return !vehicle.reservations.some((reservation) =>
      ACTIVE_STATUSES.has(reservation.status) && reservation.startDate <= date && date < reservation.endDate,
    );
  };
  const completeSelection = (range: SelectedRange) => {
    const first = Math.min(range.anchorIndex, range.focusIndex);
    const last = Math.max(range.anchorIndex, range.focusIndex);
    const vehicle = vehiclesById.get(range.vehicleId);
    const startDate = days[first];
    const finalSelectedDate = days[last];
    if (!vehicle || !startDate || !finalSelectedDate) return;
    onCellSelected(range.vehicleId, startDate, addDays(finalSelectedDate, 1), Number(vehicle.dailyRate));
  };
  const {
    containerRef,
    selection,
    cursorPosition,
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onPointerCancel,
    onKeyDown,
  } = useRangeSelection({ dayCount: days.length, canSelect, onComplete: completeSelection });
  const selectedIndexes = rangeIndexes(selection);
  const selectedDays = selectedIndexes ? selectedIndexes.last - selectedIndexes.first + 1 : 0;
  const selectedStartDate = selectedIndexes ? days[selectedIndexes.first] : undefined;
  const selectedEndDate = selectedIndexes ? days[selectedIndexes.last] : undefined;
  const tooltipText = selectedStartDate && selectedEndDate
    ? `${selectedDays} jour${selectedDays > 1 ? "s" : ""} · ${formatMonthDay(selectedStartDate)} au ${formatMonthDay(selectedEndDate)}`
    : "";
  const gridColumns = gridColumnsForDays(days.length);

  return (
    <>
      <div
        ref={containerRef}
        className={`planning-scroll${selection ? " planning-selecting" : ""}`}
        role="region"
        aria-label="Planning des réservations par véhicule"
        tabIndex={0}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
        onLostPointerCapture={onPointerCancel}
        onKeyDown={onKeyDown}
      >
        <div
          className="planning-grid"
          style={{ gridTemplateColumns: gridColumns, gridTemplateRows: "28px 36px", minWidth: gridMinimumWidth(days.length) }}
        >
          <div className="planning-corner" style={{ gridColumn: 1, gridRow: "1 / span 2" }}>Véhicules</div>
          {groups.map((group) => (
            <div
              className="planning-month-heading"
              key={`${group.label}-${group.start}`}
              style={{ gridColumn: `${group.start + 2} / span ${group.count}`, gridRow: 1 }}
            >
              {group.label}
            </div>
          ))}
          {days.map((date, index) => {
            const parts = dateParts(date);
            const dayOfWeek = new Date(`${date}T00:00:00Z`).getUTCDay();
            const classes = [
              "planning-day-heading",
              date === today ? "planning-today" : "",
              [5, 6].includes(dayOfWeek) ? "planning-weekend" : "",
            ].filter(Boolean).join(" ");
            return (
              <div className={classes} key={date} style={{ gridColumn: index + 2, gridRow: 2 }}>
                <span>{parts.weekday}</span>
                <strong className={date === today ? "planning-day-number planning-day-number-today" : "planning-day-number"}>
                  {parts.day}
                </strong>
              </div>
            );
          })}
          {vehicles.map((vehicle, rowIndex) => {
            const gridRow = rowIndex + 3;
            const sortedReservations = [...vehicle.reservations].sort((a, b) =>
              a.startDate.localeCompare(b.startDate) || a.endDate.localeCompare(b.endDate),
            );
            const renderedReservations = sortedReservations.map((reservation) => {
              const periodEndExclusive = addDays(to, 1);
              const clippedStart = reservation.startDate < from ? from : reservation.startDate;
              const clippedEnd = reservation.endDate > periodEndExclusive ? periodEndExclusive : reservation.endDate;
              const startIndex = dayDifference(from, clippedStart);
              const endIndex = dayDifference(from, clippedEnd);
              return {
                reservation,
                startIndex,
                span: Math.max(1, endIndex - startIndex),
                continuesLeft: reservation.startDate < from,
                continuesRight: reservation.endDate > periodEndExclusive,
              };
            });

            return (
              <div className="planning-row-fragment" key={vehicle.id} style={{ display: "contents" }}>
                <div className="planning-vehicle" style={{ gridColumn: 1, gridRow }}>
                  {vehicle.photoUrl
                    ? <img src={`${import.meta.env.VITE_API_ORIGIN ?? "http://localhost:4000"}${vehicle.photoUrl}`} alt="" />
                    : <span className="planning-vehicle-placeholder"><Car size={16} aria-hidden="true" /></span>}
                  <span className="planning-vehicle-info">
                    <strong>{vehicle.brand} {vehicle.model}</strong>
                    <small>{vehicle.registration ?? "Immatriculation non renseignée"}</small>
                    <span className={`planning-vehicle-status planning-vehicle-status-${vehicle.status}`}>
                      <i aria-hidden="true" />{vehicleStatusLabel(vehicle.status)}
                    </span>
                  </span>
                </div>
                {days.map((date, dayIndex) => {
                  const selectable = canSelect(vehicle.id, dayIndex);
                  const isSelected = Boolean(
                    selection &&
                    selection.vehicleId === vehicle.id &&
                    selectedIndexes &&
                    dayIndex >= selectedIndexes.first &&
                    dayIndex <= selectedIndexes.last,
                  );
                  const dayOfWeek = new Date(`${date}T00:00:00Z`).getUTCDay();
                  const classes = [
                    "planning-cell",
                    date === today ? "planning-today" : "",
                    [5, 6].includes(dayOfWeek) ? "planning-weekend" : "",
                    !selectable ? "planning-cell-disabled" : "",
                    isSelected ? "planning-cell-selected" : "",
                    isSelected && dayIndex === selectedIndexes?.first ? "planning-cell-selection-start" : "",
                    isSelected && dayIndex === selectedIndexes?.last ? "planning-cell-selection-end" : "",
                  ].filter(Boolean).join(" ");
                  return (
                    <button
                      className={classes}
                      key={date}
                      type="button"
                      data-vehicle-id={vehicle.id}
                      data-day-index={dayIndex}
                      data-selectable={selectable}
                      aria-label={`Réserver ${vehicle.brand ?? ""} ${vehicle.model ?? ""}, ${displayDate(date)}`}
                      aria-disabled={!selectable}
                      aria-pressed={isSelected}
                      tabIndex={selectable ? 0 : -1}
                      onClick={(event) => event.preventDefault()}
                      style={{ gridColumn: dayIndex + 2, gridRow }}
                    >
                      {selectable && <Plus size={14} className="planning-cell-plus" aria-hidden="true" />}
                    </button>
                  );
                })}
                {renderedReservations.map(({ reservation, startIndex, span, continuesLeft, continuesRight }) => (
                  <button
                    className={`planning-reservation planning-reservation-${reservation.status}`}
                    key={reservation.id}
                    type="button"
                    title={reservationTitle(reservation, vehicle)}
                    aria-label={reservationTitle(reservation, vehicle)}
                    onClick={() => onReservationSelected(reservation)}
                    style={{
                      gridColumn: `${startIndex + 2} / span ${span}`,
                      gridRow,
                    }}
                  >
                    {continuesLeft && <ChevronLeft size={14} aria-hidden="true" />}
                    <span>{reservation.clientName}</span>
                    {continuesRight && <ChevronRight size={14} aria-hidden="true" />}
                  </button>
                ))}
              </div>
            );
          })}
        </div>
      </div>
      {selection && cursorPosition && tooltipText && (
        <div className="planning-selection-tooltip" style={{ left: cursorPosition.x + 14, top: cursorPosition.y + 14 }}>
          {tooltipText}
        </div>
      )}
    </>
  );
}

export function ReservationPlanningSkeleton({ from, to }: { from: string; to: string }) {
  const days = datesInRange(from, to);
  const columns = gridColumnsForDays(days.length);

  return (
    <div className="planning-scroll" role="status" aria-label="Chargement du planning">
      <div
        className="planning-grid"
        style={{ gridTemplateColumns: columns, gridTemplateRows: "28px 36px", minWidth: gridMinimumWidth(days.length) }}
      >
        <div className="planning-corner" style={{ gridColumn: 1, gridRow: "1 / span 2" }}>Véhicules</div>
        {days.map((date, index) => {
          const parts = dateParts(date);
          return (
            <div className="planning-day-heading" key={date} style={{ gridColumn: index + 2, gridRow: 2 }}>
              <span>{parts.weekday}</span><strong className="planning-day-number">{parts.day}</strong>
            </div>
          );
        })}
        {Array.from({ length: 5 }, (_, row) => (
          <div className="planning-skeleton-row" key={row}>
            <span className="planning-skeleton-vehicle" style={{ gridColumn: 1, gridRow: row + 3 }}><i /><i /><i /></span>
            {days.map((date, index) => (
              <span className="planning-skeleton-cell" key={date} style={{ gridColumn: index + 2, gridRow: row + 3 }} />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

export const reservationPlanningStatuses = Object.entries(statusLabels) as [ReservationStatus, string][];

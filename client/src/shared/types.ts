export interface PageInfo {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface ListResponse<T> {
  data: T[];
  pagination: PageInfo;
}

export interface DateRangeMeta {
  dateMin: string | null;
  dateMax: string | null;
}

export interface DateRangeListResponse<T> extends ListResponse<T> {
  meta: DateRangeMeta;
}

export interface Client {
  id: number;
  firstName: string | null;
  lastName: string;
  birthDate: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  city: string | null;
  identityDocumentNumber: string | null;
  drivingLicenseNumber: string | null;
  drivingLicenseExpiry: string | null;
}

export interface Vehicle {
  id: number;
  brand: string | null;
  model: string | null;
  serialNumber: number;
  horsepower: number;
  fuel: string | null;
  transmission: string | null;
  tariffId: number | null;
  photoUrl: string | null;
  registration: string | null;
  year: number | null;
  color: string | null;
  seats: number | null;
  mileage: number | null;
  dailyRate: string;
  status: "disponible" | "loue" | "maintenance" | "hors_service";
  hasReservations: boolean;
}

export type ReservationStatus =
  | "en_attente"
  | "confirmee"
  | "en_cours"
  | "terminee"
  | "annulee";

export interface Reservation {
  id: number;
  number: string;
  startDate: string;
  endDate: string;
  startDateTime: string;
  endDateTime: string;
  days: number;
  dailyRate: string | null;
  totalAmount: string;
  paidAmount: string;
  balanceDue: string;
  paymentStatus: "non_regle" | "partiellement_regle" | "regle";
  clientId: number;
  vehicleId: number;
  status: ReservationStatus;
  deposit: string;
  caution: string;
  contractId: number | null;
  notes: string | null;
  clientName: string;
  clientPhone: string | null;
  clientEmail: string | null;
  vehicleBrand: string | null;
  vehicleModel: string | null;
  registration: string | null;
  mileage: number | null;
  fuel: string | null;
  transmission: string | null;
}

export interface PlanningVehicle extends Vehicle {
  reservations: Reservation[];
}

export type ContractStatus = "brouillon" | "actif" | "annule" | "termine";

export interface ContractTariff {
  id: number;
  dailyRate: string | null;
  includedDays: number | null;
  caution: string | null;
  extraKmRate: string | null;
  stampAmount: string | null;
  vatRate: number | null;
  paymentMethod: string | null;
  status: string | null;
  catalogTotal: string | null;
}

export interface Contract {
  id: number;
  contractNumber: string;
  createdAt: string;
  startDate: string;
  endDate: string;
  startDateTime: string;
  endDateTime: string;
  days: number;
  dailyRate: string;
  totalAmount: string;
  paidAmount: string;
  balanceDue: string;
  paymentStatus: "non_regle" | "partiellement_regle" | "regle";
  caution: string;
  departureMileage: string;
  allowedMileage: string;
  returnMileage: string | null;
  nextServiceMileage: string | null;
  extraKilometers: string | null;
  status: ContractStatus;
  clientId: number;
  vehicleId: number;
  tariffId: number;
  reservationId: number | null;
  clientName: string;
  clientPhone: string | null;
  clientEmail: string | null;
  clientAddress: string | null;
  clientCity: string | null;
  vehicleBrand: string | null;
  vehicleModel: string | null;
  registration: string | null;
  vehiclePhoto: string | null;
  vehicleMileage: number | null;
  fuel: string | null;
  tariffSnapshot: ContractTariff;
}

export interface CashAccount {
  id: number;
  name: string;
  type: "especes" | "banque" | "autre";
  openingBalance: string;
  balance: string;
  received: string;
  expenses: string;
  active: boolean;
  accountNumber: number;
  bank: string;
  branch: string;
}

export type PaymentType = "avance" | "complement" | "solde" | "autre";
export type PaymentDirection = "entree" | "sortie";
export type PaymentStatus = "non_regle" | "partiellement_regle" | "regle";

export interface TreasuryPayment {
  id: number;
  clientId: number;
  clientName: string;
  accountId: number | null;
  accountName: string | null;
  contractId: number | null;
  reservationId: number | null;
  direction: PaymentDirection;
  type: PaymentType | null;
  amount: string;
  date: string;
}

export interface Expense {
  id: number;
  label: string;
  description: string | null;
  familyId: number | null;
  familyName: string | null;
  amount: string;
  date: string;
  time: string | null;
  accountId: number | null;
  accountName: string | null;
  tierId: number | null;
  tierName: string | null;
  reference: string | null;
  createdAt: string | null;
}

export interface ExpenseFamily {
  id: number;
  name: string | null;
  expenseCount: number;
}

export interface ExpenseTier {
  id: number;
  name: string;
  address: string;
  phone: string | null;
  email: string | null;
  expenseCount: number;
}

export interface TreasurySummary {
  totals: { income: string; refunds: string; expenses: string; benefit: string };
  meta: DateRangeMeta;
  byAccount: Array<{ id: number; name: string; income: string; expenses: string; periodNet: string }>;
  byFamily: Array<{ id: number | null; name: string; amount: string }>;
}

export type ActivityAction =
  | "creation"
  | "modification"
  | "suppression"
  | "connexion"
  | "deconnexion"
  | "impression"
  | "export";

export interface ActivityRecord {
  id: number;
  userId: number | null;
  userName: string;
  action: ActivityAction;
  module: string;
  entityId: string | null;
  entityLabel: string;
  details: Record<string, unknown>;
  dateAction: string;
}

export interface ActivityOptions {
  users: Array<{ id: number; name: string }>;
  modules: string[];
  actions: ActivityAction[];
}

export interface ContractVehicle {
  id: number;
  brand: string | null;
  model: string | null;
  registration: string | null;
  photoUrl: string | null;
  mileage: number | null;
  fuel: string | null;
  status: string;
  tariffId: number | null;
}

export interface ApiErrorResponse {
  error?: {
    code?: string;
    message?: string;
    details?: { field: string; message: string }[];
  };
}

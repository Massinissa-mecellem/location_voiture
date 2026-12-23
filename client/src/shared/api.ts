import axios from "axios";
import type { AxiosError } from "axios";
import type {
  Client,
  Contract,
  ContractTariff,
  ContractVehicle,
  CashAccount,
  ActivityOptions,
  ActivityRecord,
  DateRangeListResponse,
  PaymentDirection,
  Expense,
  ExpenseFamily,
  ExpenseTier,
  ListResponse,
  PlanningVehicle,
  Reservation,
  TreasuryPayment,
  TreasurySummary,
  Vehicle,
} from "./types";

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL ?? "http://localhost:4000/api",
  timeout: 15_000,
  headers: { Accept: "application/json" },
  withCredentials: true,
});

type SessionExpiredAxiosError = AxiosError & { authSessionExpired?: boolean };
let authExpiredHandler: (() => void) | null = null;

export function setAuthExpiredHandler(handler: (() => void) | null) {
  authExpiredHandler = handler;
}

api.interceptors.response.use(undefined, (error: unknown) => {
  if (
    axios.isAxiosError(error)
    && error.response?.status === 401
    && !/\/auth\/(login|bootstrap|bootstrap-status|me|logout)(?:\?|$)/.test(error.config?.url ?? "")
  ) {
    (error as SessionExpiredAxiosError).authSessionExpired = true;
    authExpiredHandler?.();
  }
  return Promise.reject(error);
});

export interface AuthUser {
  id: number;
  name: string;
  role: "administrateur" | "gestionnaire";
}

export interface ManagedUser extends AuthUser { email: string; active: boolean }

export interface AgencySettings {
  id: number;
  name: string;
  address: string | null;
  location: string | null;
  phone: string | null;
  email: string | null;
  nif: string | null;
  nis: string | null;
  articleNumber: string | null;
  registerNumber: string | null;
  nin: string | null;
  updatedAt: string;
}

export type AgencySettingsInput = Omit<AgencySettings, "id" | "updatedAt">;

export const agencyApi = {
  get: async () => (await api.get<{ data: AgencySettings | null }>("/agence")).data.data,
  save: async (input: AgencySettingsInput) =>
    (await api.put<{ data: AgencySettings }>("/agence", input)).data.data,
};

export const authKeys = { me: ["auth", "me"] as const };

export const authApi = {
  me: async () => (await api.get<{ data: AuthUser | null }>("/auth/me")).data.data,
  bootstrapStatus: async () => (await api.get<{ data: { initialSetupRequired: boolean } }>("/auth/bootstrap-status")).data.data,
  login: async (input: { email: string; password: string }) =>
    (await api.post<{ data: AuthUser }>("/auth/login", input)).data.data,
  createUser: async (input: { name: string; email: string; password: string; role: AuthUser["role"] }) =>
    (await api.post<{ data: AuthUser }>("/auth/users", input)).data.data,
  users: async () => (await api.get<{ data: ManagedUser[] }>("/auth/users")).data.data,
  updateUser: async (id: number, input: Partial<Pick<ManagedUser, "name" | "email" | "role" | "active">>) =>
    (await api.patch<{ data: ManagedUser }>(`/auth/users/${id}`, input)).data.data,
  resetPassword: async (id: number, password: string) => api.post(`/auth/users/${id}/reset-password`, { password }),
  changePassword: async (input: { currentPassword: string; newPassword: string }) => api.post("/auth/password", input),
  bootstrap: async (input: { name: string; email: string; password: string }) =>
    (await api.post<{ data: AuthUser }>("/auth/bootstrap", input)).data.data,
  logout: async () => api.post("/auth/logout", undefined, { timeout: 2_500 }),
};

export const activityKeys = { all: ["journal-activite"] as const };

export interface ActivityFilters {
  from?: string;
  to?: string;
  userId?: number;
  module?: string;
  action?: string;
  q?: string;
}

export const activityApi = {
  list: async (params: ActivityFilters & { page?: number; limit?: number } = {}) =>
    (await api.get<DateRangeListResponse<ActivityRecord>>("/journal", { params })).data,
  options: async () => (await api.get<{ data: ActivityOptions }>("/journal/options")).data.data,
  exportPdf: async (params: ActivityFilters) => {
    try {
      return (await api.get<Blob>("/journal/export.pdf", { params, responseType: "blob" })).data;
    } catch (error) {
      if (axios.isAxiosError(error) && error.response?.data instanceof Blob) {
        try {
          const payload = JSON.parse(await error.response.data.text()) as { error?: { message?: string } };
          if (payload.error?.message) throw new Error(payload.error.message);
        } catch (parseError) {
          if (parseError instanceof Error && parseError.message !== "Unexpected end of JSON input") {
            throw parseError;
          }
        }
      }
      throw error;
    }
  },
};

export const clientsApi = {
  list: async (params: { q?: string; page?: number; limit?: number } = {}) =>
    (await api.get<ListResponse<Client>>("/clients", { params })).data,
  get: async (id: number) => (await api.get<{ data: Client }>(`/clients/${id}`)).data.data,
  create: async (input: ClientInput) =>
    (await api.post<{ data: Client }>("/clients", input)).data.data,
  update: async (id: number, input: Partial<ClientInput>) =>
    (await api.patch<{ data: Client }>(`/clients/${id}`, input)).data.data,
  remove: async (id: number) => api.delete(`/clients/${id}`),
};

export interface ClientInput {
  firstName: string;
  lastName: string;
  birthDate?: string | null;
  phone: string;
  email?: string | null;
  address?: string | null;
  city?: string | null;
  identityDocumentNumber?: string | null;
  drivingLicenseNumber?: string | null;
  drivingLicenseExpiry?: string | null;
}

export interface VehicleInput {
  brand: string;
  model: string;
  serialNumber: number;
  horsepower: number;
  fuel?: string | null;
  transmission?: string | null;
  tariffId?: number | null;
  registration: string;
  year?: number | null;
  color?: string | null;
  seats?: number | null;
  mileage?: number | null;
  dailyRate: number;
  status: Exclude<Vehicle["status"], "loue">;
}

export const vehiclesApi = {
  list: async (params: { q?: string; status?: string; page?: number; limit?: number } = {}) =>
    (await api.get<ListResponse<Vehicle>>("/vehicules", { params })).data,
  available: async (start: string, end: string, excludeId?: number) =>
    (await api.get<{ data: Vehicle[] }>("/vehicules/disponibilite", {
      params: { debut: start, fin: end, excludeId },
    })).data.data,
  create: async (input: VehicleInput, photo?: File) => {
    const body = new FormData();
    Object.entries(input).forEach(([key, value]) => {
      if (value !== undefined) body.append(key, value === null ? "" : String(value));
    });
    if (photo) body.append("photo", photo);
    return (await api.post<{ data: Vehicle }>("/vehicules", body)).data.data;
  },
  update: async (id: number, input: Partial<VehicleInput>, photo?: File) => {
    const body = new FormData();
    Object.entries(input).forEach(([key, value]) => {
      if (value !== undefined) body.append(key, value === null ? "" : String(value));
    });
    if (photo) body.append("photo", photo);
    return (await api.patch<{ data: Vehicle }>(`/vehicules/${id}`, body)).data.data;
  },
  remove: async (id: number) => api.delete(`/vehicules/${id}`),
};

export interface ReservationInput {
  clientId: number;
  vehicleId: number;
  startDateTime: string;
  endDateTime: string;
  dailyRate?: number;
  deposit?: number;
  caution?: number;
  accountId?: number | null;
  notes?: string | null;
  status?: Reservation["status"];
}

export const reservationsApi = {
  list: async (params: {
    q?: string;
    statut?: string;
    debut?: string;
    fin?: string;
    page?: number;
    limit?: number;
    sort?: string;
    order?: string;
  } = {}) => (await api.get<DateRangeListResponse<Reservation>>("/reservations", { params })).data,
  get: async (id: number) => (await api.get<{ data: Reservation }>(`/reservations/${id}`)).data.data,
  create: async (input: ReservationInput) =>
    (await api.post<{ data: Reservation }>("/reservations", input)).data.data,
  update: async (id: number, input: Partial<ReservationInput>) =>
    (await api.patch<{ data: Reservation }>(`/reservations/${id}`, input)).data.data,
  remove: async (id: number) => api.delete(`/reservations/${id}`),
  contract: async (id: number) =>
    (await api.get<{ data: ContractPreviewData }>(`/reservations/${id}/contrat`)).data.data,
  contractUrl: (id: number, download = false) =>
    `${api.defaults.baseURL}/reservations/${id}/contrat.pdf${download ? "?download=1" : ""}`,
};

export const planningApi = {
  get: async (from: string, to: string) =>
    (await api.get<{ data: PlanningVehicle[] }>("/planning", { params: { from, to } })).data.data,
};

export interface ContractInput {
  clientId: number;
  vehicleId: number;
  tariffId: number;
  dailyRate: number;
  includedDays: number | null;
  caution: number;
  accountId?: number | null;
  extraKmRate: number;
  stampAmount: number;
  vatRate: number;
  paymentMethod: string | null;
  reservationId?: number | null;
  startDateTime: string;
  endDateTime: string;
  departureMileage: number;
  allowedMileage: number;
  returnMileage?: number | null;
  nextServiceMileage?: number | null;
  status?: Contract["status"];
}

export const contractsApi = {
  list: async (params: {
    q?: string;
    debut?: string;
    fin?: string;
    page?: number;
    limit?: number;
    sort?: string;
    order?: string;
  } = {}) => (await api.get<DateRangeListResponse<Contract>>("/contrats", { params })).data,
  get: async (id: number) => (await api.get<{ data: Contract }>(`/contrats/${id}`)).data.data,
  create: async (input: ContractInput) =>
    (await api.post<{ data: Contract }>("/contrats", input)).data.data,
  update: async (id: number, input: ContractInput) =>
    (await api.patch<{ data: Contract }>(`/contrats/${id}`, input)).data.data,
  cancel: async (id: number) => api.patch(`/contrats/${id}/annulation`),
  removeDraft: async (id: number) => api.delete(`/contrats/${id}`),
  availableVehicles: async (start: string, end: string, reservationId?: number, contractId?: number) =>
    (await api.get<{ data: ContractVehicle[] }>("/contrats/vehicules-disponibles", {
      params: { debut: start, fin: end, reservationId, contractId },
    })).data.data,
  tariffsForVehicle: async (vehicleId: number) =>
    (await api.get<{ data: ContractTariff[] }>("/contrats/tarifications", {
      params: { vehicleId },
    })).data.data,
  pdfUrl: (id: number, download = false) =>
    `${api.defaults.baseURL}/contrats/${id}/pdf${download ? "?download=1" : ""}`,
};

export interface CashAccountInput {
  name: string;
  type: CashAccount["type"];
  openingBalance: number;
  accountNumber: number;
  bank: string;
  branch: string;
}

export interface TreasuryPaymentInput {
  clientId: number;
  amount: number;
  date: string;
  accountId: number;
  type: "avance" | "complement" | "solde" | "autre";
  reservationId?: number | null;
  contractId?: number | null;
}

export interface ExpenseInput {
  label: string;
  description?: string | null;
  familyId?: number | null;
  amount: number;
  date: string;
  time?: string | null;
  accountId?: number | null;
  tierId?: number | null;
  reference?: string | null;
}

export interface ExpenseTierInput {
  name: string;
  address: string;
  phone?: string | null;
  email?: string | null;
}

export const tresorerieApi = {
  accounts: async () => (await api.get<{ data: CashAccount[] }>("/tresorerie/comptes")).data.data,
  activePaymentAccounts: async () => (await api.get<{ data: Array<Pick<CashAccount, "id" | "name" | "active">> }>("/tresorerie/comptes/actifs-paiement")).data.data,
  createAccount: async (input: CashAccountInput) =>
    (await api.post<{ data: CashAccount }>("/tresorerie/comptes", input)).data.data,
  updateAccount: async (id: number, input: Partial<CashAccountInput> & { active?: boolean }) =>
    (await api.patch<{ data: CashAccount }>(`/tresorerie/comptes/${id}`, input)).data.data,
  removeAccount: async (id: number) => api.delete(`/tresorerie/comptes/${id}`),
  accountHistory: async (id: number, params: { from?: string; to?: string; page?: number; limit?: number } = {}) =>
    (await api.get<DateRangeListResponse<{
      id: number; date: string; kind: "versement" | "depense"; direction: PaymentDirection;
      label: string | null; amount: string; relatedName: string | null;
      contractId: number | null; reservationId: number | null;
    }>>(`/tresorerie/comptes/${id}/operations`, { params })).data,
  summary: async (params: { from?: string; to?: string; accountId?: number }) =>
    (await api.get<TreasurySummary & { accounts: CashAccount[] }>(
      "/tresorerie/resume", { params },
    )).data,
  listPayments: async (params: { from?: string; to?: string; clientId?: number; accountId?: number; page?: number; limit?: number } = {}) =>
    (await api.get<DateRangeListResponse<TreasuryPayment>>("/tresorerie/versements", { params })).data,
  createPayment: async (input: TreasuryPaymentInput) =>
    (await api.post<{ data: TreasuryPayment }>("/tresorerie/versements", input)).data.data,
  listExpenses: async (params: {
    from?: string; to?: string; familyId?: number; accountId?: number; tierId?: number;
    q?: string; sort?: string; order?: string; page?: number; limit?: number;
  } = {}) => (await api.get<DateRangeListResponse<Expense> & { totalAmount: string }>("/tresorerie/depenses", { params })).data,
  createExpense: async (input: ExpenseInput) =>
    (await api.post<{ data: Expense }>("/tresorerie/depenses", input)).data.data,
  updateExpense: async (id: number, input: Partial<ExpenseInput>) =>
    (await api.patch<{ data: Expense }>(`/tresorerie/depenses/${id}`, input)).data.data,
  removeExpense: async (id: number) => api.delete(`/tresorerie/depenses/${id}`),
  families: async () => (await api.get<{ data: ExpenseFamily[] }>("/tresorerie/familles")).data.data,
  createFamily: async (name: string) =>
    (await api.post<{ data: ExpenseFamily }>("/tresorerie/familles", { name })).data.data,
  updateFamily: async (id: number, name: string) =>
    (await api.patch<{ data: ExpenseFamily }>(`/tresorerie/familles/${id}`, { name })).data.data,
  removeFamily: async (id: number) => api.delete(`/tresorerie/familles/${id}`),
  tiers: async () => (await api.get<{ data: ExpenseTier[] }>("/tresorerie/tiers")).data.data,
  createTier: async (input: ExpenseTierInput) =>
    (await api.post<{ data: ExpenseTier }>("/tresorerie/tiers", input)).data.data,
  updateTier: async (id: number, input: ExpenseTierInput) =>
    (await api.patch<{ data: ExpenseTier }>(`/tresorerie/tiers/${id}`, input)).data.data,
  removeTier: async (id: number) => api.delete(`/tresorerie/tiers/${id}`),
};

export interface ContractPreviewData {
  contractNumber: string;
  agency: {
    name: string; address: string; phone: string; email: string;
    registerNumber: string | null; nin: string | null; nis: string | null; articleNumber: string | null;
  };
  location: string;
  generalConditions: string;
  reservation: Reservation;
}

export const queryKeys = {
  clients: ["clients"] as const,
  vehicles: ["vehicles"] as const,
  reservations: ["reservations"] as const,
  planning: ["planning"] as const,
  contracts: ["contracts"] as const,
  tresorerie: ["tresorerie"] as const,
};

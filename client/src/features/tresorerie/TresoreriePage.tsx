import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import {
  clientsApi,
  contractsApi,
  queryKeys,
  reservationsApi,
  tresorerieApi,
} from "../../shared/api";
import type {
  CashAccountInput,
  ExpenseInput,
  ExpenseTierInput,
  TreasuryPaymentInput,
} from "../../shared/api";
import type {
  CashAccount,
  Expense,
  ExpenseFamily,
  ExpenseTier,
  TreasuryPayment,
} from "../../shared/types";
import {
  Button,
  EmptyState,
  FormField,
  getErrorMessage,
  LoadingState,
  Modal,
  PageHeader,
  Pagination,
  reportError,
  SearchField,
} from "../../shared/components";
import { toast } from "sonner";
import { useDateRangeFilter } from "../../shared/useDateRangeFilter";
import { formatDa, formatDateFr } from "../../shared/formatters";

type Tab = "resume" | "comptes" | "versements" | "depenses";

function today(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Algiers",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  return `${parts.find((part) => part.type === "year")?.value}-${parts.find((part) => part.type === "month")?.value}-${parts.find((part) => part.type === "day")?.value}`;
}

function invalidateFinance(queryClient: ReturnType<typeof useQueryClient>) {
  return queryClient.invalidateQueries({ queryKey: queryKeys.tresorerie });
}

function AccountEditor({
  account,
  suggestedAccountNumber,
  onClose,
}: {
  account?: CashAccount;
  suggestedAccountNumber: number;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [values, setValues] = useState<CashAccountInput>({
    name: account?.name ?? "",
    type: account?.type ?? "especes",
    openingBalance: Number(account?.openingBalance ?? 0),
    accountNumber: account?.accountNumber ?? suggestedAccountNumber,
    bank: account?.bank ?? "Caisse",
    branch: account?.branch ?? "Agence",
  });
  const save = useMutation({
    mutationFn: () => account
      ? tresorerieApi.updateAccount(account.id, values)
      : tresorerieApi.createAccount(values),
    onSuccess: async () => {
      await invalidateFinance(queryClient);
      toast.success(account ? "Compte modifié." : "Compte créé.");
      onClose();
    },
    onError: reportError,
  });
  return (
    <Modal title={account ? "Modifier un compte" : "Nouveau compte"} onClose={onClose}>
      <form className="form-grid" onSubmit={(event) => { event.preventDefault(); save.mutate(); }}>
        <FormField label="Nom du compte">
          <input required maxLength={100} value={values.name} onChange={(event) => setValues({ ...values, name: event.target.value })} />
        </FormField>
        <FormField label="Type">
          <select value={values.type} onChange={(event) => setValues({ ...values, type: event.target.value as CashAccount["type"] })}>
            <option value="especes">Espèces</option><option value="banque">Banque</option><option value="autre">Autre</option>
          </select>
        </FormField>
        <FormField label="Solde initial (DA)">
          <input type="number" min="0" step="0.01" value={values.openingBalance} onChange={(event) => setValues({ ...values, openingBalance: Number(event.target.value) })} />
        </FormField>
        <FormField label="Numéro de compte">
          <input type="number" min="1" step="1" value={values.accountNumber} onChange={(event) => setValues({ ...values, accountNumber: Number(event.target.value) })} />
        </FormField>
        <FormField label="Banque">
          <input required maxLength={60} value={values.bank} onChange={(event) => setValues({ ...values, bank: event.target.value })} />
        </FormField>
        <FormField label="Agence / succursale">
          <input required maxLength={100} value={values.branch} onChange={(event) => setValues({ ...values, branch: event.target.value })} />
        </FormField>
        <div className="form-actions form-span">
          <Button type="button" variant="secondary" onClick={onClose}>Annuler</Button>
          <Button type="submit" busy={save.isPending} disabled={!values.name.trim() || !values.bank.trim() || !values.branch.trim()}>Enregistrer</Button>
        </div>
      </form>
    </Modal>
  );
}

function PaymentEditor({ accounts, onClose }: { accounts: CashAccount[]; onClose: () => void }) {
  const queryClient = useQueryClient();
  const clients = useQuery({ queryKey: [...queryKeys.clients, "payment-options"], queryFn: () => clientsApi.list({ limit: 100 }) });
  const reservations = useQuery({ queryKey: [...queryKeys.reservations, "payment-options"], queryFn: () => reservationsApi.list({ limit: 100 }) });
  const contracts = useQuery({ queryKey: [...queryKeys.contracts, "payment-options"], queryFn: () => contractsApi.list({ limit: 100 }) });
  const [values, setValues] = useState<TreasuryPaymentInput>({
    clientId: 0,
    amount: 0,
    date: today(),
    accountId: accounts.find((account) => account.active)?.id ?? 0,
    type: "complement",
    reservationId: null,
    contractId: null,
  });
  const save = useMutation({
    mutationFn: tresorerieApi.createPayment,
    onSuccess: async () => {
      await invalidateFinance(queryClient);
      await queryClient.invalidateQueries({ queryKey: queryKeys.reservations });
      await queryClient.invalidateQueries({ queryKey: queryKeys.contracts });
      toast.success("Versement enregistré.");
      onClose();
    },
    onError: reportError,
  });
  return (
    <Modal title="Enregistrer un versement" onClose={onClose}>
      <form className="form-grid" onSubmit={(event) => { event.preventDefault(); save.mutate(values); }}>
        <FormField label="Client">
          <select required value={values.clientId || ""} onChange={(event) => setValues({ ...values, clientId: Number(event.target.value) })}>
            <option value="">Choisir un client</option>
            {clients.data?.data.map((client) => <option key={client.id} value={client.id}>{client.firstName} {client.lastName}</option>)}
          </select>
        </FormField>
        <FormField label="Compte de trésorerie">
          <select required value={values.accountId || ""} onChange={(event) => setValues({ ...values, accountId: Number(event.target.value) })}>
            <option value="">Choisir un compte</option>
            {accounts.filter((account) => account.active).map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}
          </select>
        </FormField>
        <FormField label="Montant (DA)">
          <input type="number" required min="0.01" step="0.01" value={values.amount || ""} onChange={(event) => setValues({ ...values, amount: Number(event.target.value) })} />
        </FormField>
        <FormField label="Date">
          <input type="date" required value={values.date} onChange={(event) => setValues({ ...values, date: event.target.value })} />
        </FormField>
        <FormField label="Type de versement">
          <select value={values.type} onChange={(event) => setValues({ ...values, type: event.target.value as TreasuryPaymentInput["type"] })}>
            <option value="avance">Avance</option><option value="complement">Complément</option><option value="solde">Solde</option><option value="autre">Autre</option>
          </select>
        </FormField>
        <FormField label="Réservation concernée">
          <select value={values.reservationId ?? ""} onChange={(event) => setValues({
            ...values,
            reservationId: event.target.value ? Number(event.target.value) : null,
            contractId: null,
          })}>
            <option value="">Aucune réservation liée</option>
            {reservations.data?.data.map((item) => <option key={item.id} value={item.id}>{item.number} · {item.clientName}</option>)}
          </select>
        </FormField>
        <FormField label="Contrat concerné">
          <select value={values.contractId ?? ""} onChange={(event) => setValues({
            ...values,
            contractId: event.target.value ? Number(event.target.value) : null,
            reservationId: null,
          })}>
            <option value="">Aucun contrat lié</option>
            {contracts.data?.data.map((item) => <option key={item.id} value={item.id}>{item.contractNumber} · {item.clientName}</option>)}
          </select>
        </FormField>
        <div className="form-actions form-span">
          <Button type="button" variant="secondary" onClick={onClose}>Annuler</Button>
          <Button type="submit" busy={save.isPending} disabled={!values.clientId || !values.accountId || values.amount <= 0 || !values.date}>Enregistrer</Button>
        </div>
      </form>
    </Modal>
  );
}

function ExpenseEditor({
  expense,
  accounts,
  onClose,
}: {
  expense?: Expense;
  accounts: CashAccount[];
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const families = useQuery({ queryKey: [...queryKeys.tresorerie, "familles"], queryFn: tresorerieApi.families });
  const tiers = useQuery({ queryKey: [...queryKeys.tresorerie, "tiers"], queryFn: tresorerieApi.tiers });
  const [values, setValues] = useState<ExpenseInput>({
    label: expense?.label ?? "",
    description: expense?.description ?? "",
    familyId: expense?.familyId ?? null,
    amount: Number(expense?.amount ?? 0),
    date: expense?.date.slice(0, 10) ?? today(),
    time: expense?.time ?? "",
    accountId: expense?.accountId ?? accounts.find((account) => account.active)?.id ?? null,
    tierId: expense?.tierId ?? null,
    reference: expense?.reference ?? "",
  });
  const [newFamily, setNewFamily] = useState("");
  const [newTier, setNewTier] = useState("");
  const createFamily = useMutation({
    mutationFn: tresorerieApi.createFamily,
    onSuccess: async (family) => {
      await queryClient.invalidateQueries({ queryKey: [...queryKeys.tresorerie, "familles"] });
      setValues((current) => ({ ...current, familyId: family.id }));
      setNewFamily("");
    },
    onError: reportError,
  });
  const createTier = useMutation({
    mutationFn: (name: string) => tresorerieApi.createTier({ name, address: "À compléter" }),
    onSuccess: async (tier) => {
      await queryClient.invalidateQueries({ queryKey: [...queryKeys.tresorerie, "tiers"] });
      setValues((current) => ({ ...current, tierId: tier.id }));
      setNewTier("");
    },
    onError: reportError,
  });
  const save = useMutation({
    mutationFn: () => expense
      ? tresorerieApi.updateExpense(expense.id, values)
      : tresorerieApi.createExpense(values),
    onSuccess: async () => {
      await invalidateFinance(queryClient);
      toast.success(expense ? "Dépense modifiée." : "Dépense enregistrée.");
      onClose();
    },
    onError: reportError,
  });
  return (
    <Modal title={expense ? "Modifier une dépense" : "Nouvelle dépense"} onClose={onClose}>
      <form className="form-grid" onSubmit={(event) => { event.preventDefault(); save.mutate(); }}>
        <FormField label="Libellé">
          <input required maxLength={150} value={values.label} onChange={(event) => setValues({ ...values, label: event.target.value })} />
        </FormField>
        <FormField label="Montant (DA)">
          <input required type="number" min="0.01" step="0.01" value={values.amount || ""} onChange={(event) => setValues({ ...values, amount: Number(event.target.value) })} />
        </FormField>
        <FormField label="Famille">
          <select value={values.familyId ?? ""} onChange={(event) => setValues({ ...values, familyId: event.target.value ? Number(event.target.value) : null })}>
            <option value="">Sans famille</option>
            {families.data?.map((family) => <option key={family.id} value={family.id}>{family.name}</option>)}
          </select>
        </FormField>
        <div className="inline-create">
          <input aria-label="Nouvelle famille de dépense" placeholder="Créer une famille" value={newFamily} onChange={(event) => setNewFamily(event.target.value)} />
          <Button type="button" variant="secondary" disabled={!newFamily.trim() || createFamily.isPending} onClick={() => createFamily.mutate(newFamily.trim())}>Ajouter</Button>
        </div>
        <FormField label="Compte">
          <select value={values.accountId ?? ""} onChange={(event) => setValues({ ...values, accountId: event.target.value ? Number(event.target.value) : null })}>
            <option value="">Aucun compte</option>
            {accounts.filter((account) => account.active).map((account) => <option key={account.id} value={account.id}>{account.name} · solde {formatDa(account.balance)}</option>)}
          </select>
        </FormField>
        <FormField label="Tiers">
          <select value={values.tierId ?? ""} onChange={(event) => setValues({ ...values, tierId: event.target.value ? Number(event.target.value) : null })}>
            <option value="">Aucun tiers</option>
            {tiers.data?.map((tier) => <option key={tier.id} value={tier.id}>{tier.name}</option>)}
          </select>
        </FormField>
        <div className="inline-create">
          <input aria-label="Nouveau tiers" placeholder="Créer un tiers" value={newTier} onChange={(event) => setNewTier(event.target.value)} />
          <Button type="button" variant="secondary" disabled={!newTier.trim() || createTier.isPending} onClick={() => createTier.mutate(newTier.trim())}>Ajouter</Button>
        </div>
        <FormField label="Date">
          <input type="date" required value={values.date} onChange={(event) => setValues({ ...values, date: event.target.value })} />
        </FormField>
        <FormField label="Heure">
          <input type="time" value={values.time ?? ""} onChange={(event) => setValues({ ...values, time: event.target.value })} />
        </FormField>
        <FormField label="Référence">
          <input maxLength={100} value={values.reference ?? ""} onChange={(event) => setValues({ ...values, reference: event.target.value })} />
        </FormField>
        <FormField label="Description" className="form-span">
          <textarea rows={3} value={values.description ?? ""} onChange={(event) => setValues({ ...values, description: event.target.value })} />
        </FormField>
        {values.accountId && accounts.find((account) => account.id === values.accountId && account.active
          && Number(account.balance) < values.amount) && (
          <p className="treasury-form-note form-span">
            Attention : le montant dépasse le solde disponible du compte. L’enregistrement reste autorisé.
          </p>
        )}
        <div className="form-actions form-span">
          <Button type="button" variant="secondary" onClick={onClose}>Annuler</Button>
          <Button type="submit" busy={save.isPending} disabled={!values.label.trim() || values.amount <= 0 || !values.date}>Enregistrer</Button>
        </div>
      </form>
    </Modal>
  );
}

function PaymentStatus({ payment }: { payment: TreasuryPayment }) {
  return <>{payment.type ?? "Versement"} · {payment.direction === "entree" ? "Entrée" : "Remboursement"}</>;
}

function FamiliesAndTiers() {
  const queryClient = useQueryClient();
  const families = useQuery({ queryKey: [...queryKeys.tresorerie, "familles"], queryFn: tresorerieApi.families });
  const tiers = useQuery({ queryKey: [...queryKeys.tresorerie, "tiers"], queryFn: tresorerieApi.tiers });
  const [familyName, setFamilyName] = useState("");
  const [editingFamily, setEditingFamily] = useState<ExpenseFamily | null>(null);
  const [tierDraft, setTierDraft] = useState<ExpenseTierInput>({ name: "", address: "", phone: "", email: "" });
  const [editingTier, setEditingTier] = useState<ExpenseTier | null>(null);
  const [tierModal, setTierModal] = useState(false);
  const familySave = useMutation({
    mutationFn: () => editingFamily
      ? tresorerieApi.updateFamily(editingFamily.id, familyName)
      : tresorerieApi.createFamily(familyName),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: [...queryKeys.tresorerie, "familles"] });
      setFamilyName("");
      setEditingFamily(null);
      toast.success("Famille enregistrée.");
    },
    onError: reportError,
  });
  const tierSave = useMutation({
    mutationFn: () => editingTier
      ? tresorerieApi.updateTier(editingTier.id, tierDraft)
      : tresorerieApi.createTier(tierDraft),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: [...queryKeys.tresorerie, "tiers"] });
      setTierModal(false);
      setEditingTier(null);
      setTierDraft({ name: "", address: "", phone: "", email: "" });
      toast.success("Tiers enregistré.");
    },
    onError: reportError,
  });
  const familyDelete = useMutation({
    mutationFn: tresorerieApi.removeFamily,
    onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: [...queryKeys.tresorerie, "familles"] }); toast.success("Famille supprimée."); },
    onError: reportError,
  });
  const tierDelete = useMutation({
    mutationFn: tresorerieApi.removeTier,
    onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: [...queryKeys.tresorerie, "tiers"] }); toast.success("Tiers supprimé."); },
    onError: reportError,
  });
  return (
    <section className="treasury-managers">
      <div>
        <h3>Familles de dépense</h3>
        <form className="inline-create" onSubmit={(event) => { event.preventDefault(); familySave.mutate(); }}>
          <input required maxLength={60} aria-label="Nom de la famille" placeholder="Nom de la famille" value={familyName} onChange={(event) => setFamilyName(event.target.value)} />
          <Button type="submit" variant="secondary" disabled={!familyName.trim() || familySave.isPending}>{editingFamily ? "Modifier" : "Ajouter"}</Button>
          {editingFamily && <Button type="button" variant="secondary" onClick={() => { setEditingFamily(null); setFamilyName(""); }}>Annuler</Button>}
        </form>
        <ul className="treasury-manager-list">
          {families.data?.map((family) => (
            <li key={family.id}>
              <span>{family.name} <small>{family.expenseCount} dépense(s)</small></span>
              <span className="row-actions">
                <button type="button" className="icon-button" aria-label={`Modifier ${family.name}`} onClick={() => { setEditingFamily(family); setFamilyName(family.name ?? ""); }}><Pencil size={14} /></button>
                <button type="button" className="icon-button" aria-label={`Supprimer ${family.name}`} onClick={() => window.confirm(`Supprimer la famille « ${family.name} » ?`) && familyDelete.mutate(family.id)}><Trash2 size={14} /></button>
              </span>
            </li>
          ))}
        </ul>
      </div>
      <div>
        <div className="treasury-manager-heading"><h3>Tiers</h3><Button variant="secondary" onClick={() => { setEditingTier(null); setTierDraft({ name: "", address: "", phone: "", email: "" }); setTierModal(true); }}><Plus size={15} /> Nouveau tiers</Button></div>
        <ul className="treasury-manager-list">
          {tiers.data?.map((tier) => (
            <li key={tier.id}>
              <span>{tier.name} <small>{tier.expenseCount} dépense(s)</small></span>
              <span className="row-actions">
                <button type="button" className="icon-button" aria-label={`Modifier ${tier.name}`} onClick={() => { setEditingTier(tier); setTierDraft({ name: tier.name, address: tier.address, phone: tier.phone ?? "", email: tier.email ?? "" }); setTierModal(true); }}><Pencil size={14} /></button>
                <button type="button" className="icon-button" aria-label={`Supprimer ${tier.name}`} onClick={() => window.confirm(`Supprimer le tiers « ${tier.name} » ?`) && tierDelete.mutate(tier.id)}><Trash2 size={14} /></button>
              </span>
            </li>
          ))}
        </ul>
      </div>
      {tierModal && (
        <Modal title={editingTier ? "Modifier un tiers" : "Nouveau tiers"} onClose={() => setTierModal(false)}>
          <form className="form-grid" onSubmit={(event) => { event.preventDefault(); tierSave.mutate(); }}>
            <FormField label="Nom"><input required value={tierDraft.name} onChange={(event) => setTierDraft({ ...tierDraft, name: event.target.value })} /></FormField>
            <FormField label="Adresse"><input required value={tierDraft.address} onChange={(event) => setTierDraft({ ...tierDraft, address: event.target.value })} /></FormField>
            <FormField label="Téléphone"><input value={tierDraft.phone ?? ""} onChange={(event) => setTierDraft({ ...tierDraft, phone: event.target.value })} /></FormField>
            <FormField label="Courriel"><input type="email" value={tierDraft.email ?? ""} onChange={(event) => setTierDraft({ ...tierDraft, email: event.target.value })} /></FormField>
            <div className="form-actions form-span"><Button type="button" variant="secondary" onClick={() => setTierModal(false)}>Annuler</Button><Button type="submit" busy={tierSave.isPending} disabled={!tierDraft.name.trim() || !tierDraft.address.trim()}>Enregistrer</Button></div>
          </form>
        </Modal>
      )}
    </section>
  );
}

export function TresoreriePage() {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<Tab>("resume");
  const dateRange = useDateRangeFilter();
  const historyRange = useDateRangeFilter();
  const [showAccountForm, setShowAccountForm] = useState(false);
  const [editingAccount, setEditingAccount] = useState<CashAccount | undefined>();
  const [selectedAccount, setSelectedAccount] = useState<CashAccount | null>(null);
  const [paymentForm, setPaymentForm] = useState(false);
  const [expenseForm, setExpenseForm] = useState(false);
  const [editingExpense, setEditingExpense] = useState<Expense | undefined>();
  const [paymentPage, setPaymentPage] = useState(1);
  const [expensePage, setExpensePage] = useState(1);
  const [paymentClient, setPaymentClient] = useState("");
  const [paymentAccount, setPaymentAccount] = useState("");
  const [expenseSearch, setExpenseSearch] = useState("");
  const [expenseFamily, setExpenseFamily] = useState("");
  const [expenseAccount, setExpenseAccount] = useState("");
  const [expenseTier, setExpenseTier] = useState("");
  const [expenseSort, setExpenseSort] = useState("date");
  const [expenseOrder, setExpenseOrder] = useState<"asc" | "desc">("desc");
  const [historyPage, setHistoryPage] = useState(1);

  const accountsQuery = useQuery({ queryKey: [...queryKeys.tresorerie, "comptes"], queryFn: tresorerieApi.accounts });
  const accounts = accountsQuery.data ?? [];
  const nextAccountNumber = Math.max(0, ...accounts.map((account) => account.accountNumber)) + 1;
  const summaryQuery = useQuery({
    queryKey: [...queryKeys.tresorerie, "resume", dateRange.from, dateRange.to],
    queryFn: () => tresorerieApi.summary({ from: dateRange.from || undefined, to: dateRange.to || undefined }),
    enabled: !dateRange.error,
  });
  const families = useQuery({ queryKey: [...queryKeys.tresorerie, "familles"], queryFn: tresorerieApi.families });
  const tiers = useQuery({ queryKey: [...queryKeys.tresorerie, "tiers"], queryFn: tresorerieApi.tiers });
  const payments = useQuery({
    queryKey: [...queryKeys.tresorerie, "versements", dateRange.from, dateRange.to, paymentClient, paymentAccount, paymentPage],
    queryFn: () => tresorerieApi.listPayments({
      from: dateRange.from || undefined,
      to: dateRange.to || undefined,
      clientId: paymentClient ? Number(paymentClient) : undefined,
      accountId: paymentAccount ? Number(paymentAccount) : undefined,
      page: paymentPage,
      limit: 10,
    }),
    enabled: tab === "versements" && !dateRange.error,
  });
  const expenses = useQuery({
    queryKey: [...queryKeys.tresorerie, "depenses", dateRange.from, dateRange.to, expenseSearch, expenseFamily, expenseAccount, expenseTier, expenseSort, expenseOrder, expensePage],
    queryFn: () => tresorerieApi.listExpenses({
      from: dateRange.from || undefined,
      to: dateRange.to || undefined,
      q: expenseSearch || undefined,
      familyId: expenseFamily ? Number(expenseFamily) : undefined,
      accountId: expenseAccount ? Number(expenseAccount) : undefined,
      tierId: expenseTier ? Number(expenseTier) : undefined,
      sort: expenseSort,
      order: expenseOrder,
      page: expensePage,
      limit: 10,
    }),
    enabled: tab === "depenses" && !dateRange.error,
  });
  const history = useQuery({
    queryKey: [...queryKeys.tresorerie, "historique", selectedAccount?.id, historyRange.from, historyRange.to, historyPage],
    queryFn: () => tresorerieApi.accountHistory(selectedAccount!.id, {
      from: historyRange.from || undefined,
      to: historyRange.to || undefined,
      page: historyPage,
      limit: 10,
    }),
    enabled: Boolean(selectedAccount) && !historyRange.error,
  });
  useEffect(() => {
    const meta = tab === "versements"
      ? payments.data?.meta
      : tab === "depenses"
        ? expenses.data?.meta
        : summaryQuery.data?.meta;
    dateRange.updateMeta(meta);
  }, [
    dateRange.updateMeta,
    tab,
    payments.data?.meta.dateMin,
    payments.data?.meta.dateMax,
    expenses.data?.meta.dateMin,
    expenses.data?.meta.dateMax,
    summaryQuery.data?.meta.dateMin,
    summaryQuery.data?.meta.dateMax,
  ]);
  useEffect(() => {
    historyRange.updateMeta(history.data?.meta);
  }, [historyRange.updateMeta, history.data?.meta.dateMin, history.data?.meta.dateMax]);
  const accountDelete = useMutation({
    mutationFn: tresorerieApi.removeAccount,
    onSuccess: async () => { await invalidateFinance(queryClient); toast.success("Compte supprimé."); },
    onError: reportError,
  });
  const toggleAccount = useMutation({
    mutationFn: (account: CashAccount) => tresorerieApi.updateAccount(account.id, { active: !account.active }),
    onSuccess: async () => { await invalidateFinance(queryClient); toast.success("Statut du compte modifié."); },
    onError: reportError,
  });
  const clients = useQuery({
    queryKey: [...queryKeys.clients, "treasury-payment-filters"],
    queryFn: () => clientsApi.list({ limit: 100 }),
    enabled: tab === "versements",
  });
  const summary = summaryQuery.data;

  return (
    <div className="page-content treasury-page">
      <PageHeader
        title="Trésorerie et dépenses"
        description="Suivez les encaissements, les dépenses et le solde calculé de chaque compte."
        action={tab === "comptes"
          ? <Button onClick={() => { setEditingAccount(undefined); setShowAccountForm(true); }}><Plus size={16} /> Nouveau compte</Button>
          : tab === "versements"
            ? <Button onClick={() => setPaymentForm(true)}><Plus size={16} /> Enregistrer un versement</Button>
            : tab === "depenses"
              ? <Button onClick={() => { setEditingExpense(undefined); setExpenseForm(true); }}><Plus size={16} /> Nouvelle dépense</Button>
              : undefined}
      />
      <nav className="treasury-tabs" aria-label="Sections de trésorerie">
        {([
          ["resume", "Vue d’ensemble"],
          ["comptes", "Comptes"],
          ["versements", "Versements"],
          ["depenses", "Dépenses"],
        ] as const).map(([id, label]) => (
          <button type="button" key={id} className={tab === id ? "treasury-tab is-active" : "treasury-tab"} onClick={() => setTab(id)}>{label}</button>
        ))}
      </nav>
      <div className="toolbar treasury-filters">
        <label className="date-filter"><span>Du</span><input type="date" value={dateRange.from} onChange={(event) => { dateRange.changeFrom(event.target.value); setPaymentPage(1); setExpensePage(1); }} /></label>
        <label className="date-filter"><span>Au</span><input type="date" value={dateRange.to} onChange={(event) => { dateRange.changeTo(event.target.value); setPaymentPage(1); setExpensePage(1); }} /></label>
        <button type="button" className="date-range-reset" onClick={() => { dateRange.reset(); setPaymentPage(1); setExpensePage(1); }}>Réinitialiser</button>
      </div>
      {dateRange.error && <p className="field-error" role="alert">{dateRange.error}</p>}

      {tab === "resume" && (
        dateRange.error ? <div className="error-state">{dateRange.error}</div> : summaryQuery.isPending ? <LoadingState /> : summaryQuery.isError ? <EmptyState title={getErrorMessage(summaryQuery.error)} /> : (
          <>
            <section className="treasury-summary" aria-label="Résultat sur la période">
              <article><span>Total encaissé</span><strong>{formatDa(summary?.totals.income)}</strong></article>
              <article><span>Remboursements</span><strong>{formatDa(summary?.totals.refunds)}</strong></article>
              <article><span>Total dépensé</span><strong>{formatDa(summary?.totals.expenses)}</strong></article>
              <article><span>Bénéfice net</span><strong>{formatDa(summary?.totals.benefit)}</strong></article>
            </section>
            <div className="treasury-overview-grid">
              <section className="treasury-panel">
                <h2>Résultat par compte</h2>
                {summary?.byAccount.length ? <div className="table-scroll"><table className="data-table">
                  <thead><tr><th>Compte</th><th>Encaissé</th><th>Dépensé</th><th>Net période</th></tr></thead>
                  <tbody>{summary.byAccount.map((row) => <tr key={row.id}><td>{row.name}</td><td>{formatDa(row.income)}</td><td>{formatDa(row.expenses)}</td><td>{formatDa(row.periodNet)}</td></tr>)}</tbody>
                </table></div> : <p className="muted">Aucune opération sur cette période.</p>}
              </section>
              <section className="treasury-panel">
                <h2>Dépenses par famille</h2>
                {summary?.byFamily.length ? <div className="table-scroll"><table className="data-table">
                  <thead><tr><th>Famille</th><th>Montant</th></tr></thead>
                  <tbody>{summary.byFamily.map((row) => <tr key={row.id ?? "none"}><td>{row.name ?? "Sans famille"}</td><td>{formatDa(row.amount)}</td></tr>)}</tbody>
                </table></div> : <p className="muted">Aucune dépense sur cette période.</p>}
              </section>
            </div>
          </>
        )
      )}

      {tab === "comptes" && (
        <>
          {accountsQuery.isPending ? <LoadingState /> : accountsQuery.isError ? <EmptyState title={getErrorMessage(accountsQuery.error)} /> : accounts.length ? (
            <div className="table-scroll"><table className="data-table treasury-table">
              <thead><tr><th>Compte</th><th>Type</th><th>Solde initial</th><th>Total encaissé</th><th>Total dépensé</th><th>Solde calculé</th><th>État</th><th>Actions</th></tr></thead>
              <tbody>{accounts.map((account) => <tr key={account.id}>
                <td><button type="button" className="text-button" onClick={() => { setSelectedAccount(account); setHistoryPage(1); }}>{account.name}</button><small className="table-subtext">{account.bank} · {account.branch}</small></td>
                <td>{account.type === "especes" ? "Espèces" : account.type === "banque" ? "Banque" : "Autre"}</td>
                <td>{formatDa(account.openingBalance)}</td><td>{formatDa(account.received)}</td><td>{formatDa(account.expenses)}</td><td><strong>{formatDa(account.balance)}</strong></td>
                <td>{account.active ? "Actif" : "Désactivé"}</td>
                <td className="row-actions">
                  <button type="button" className="icon-button" aria-label={`Modifier ${account.name}`} onClick={() => { setEditingAccount(account); setShowAccountForm(true); }}><Pencil size={15} /></button>
                  <Button variant="secondary" onClick={() => toggleAccount.mutate(account)}>{account.active ? "Désactiver" : "Activer"}</Button>
                  <button type="button" className="icon-button" aria-label={`Supprimer ${account.name}`} onClick={() => window.confirm(`Supprimer le compte « ${account.name} » ?`) && accountDelete.mutate(account.id)}><Trash2 size={15} /></button>
                </td>
              </tr>)}</tbody>
            </table></div>
          ) : <EmptyState title="Aucun compte de trésorerie." action={<Button onClick={() => setShowAccountForm(true)}><Plus size={15} /> Créer un compte</Button>} />}
          {selectedAccount && (
            <section className="treasury-panel treasury-account-history">
              <div className="treasury-manager-heading"><h2>Historique — {selectedAccount.name}</h2><Button variant="secondary" onClick={() => setSelectedAccount(null)}>Fermer</Button></div>
              <div className="toolbar">
                <label className="date-filter"><span>Du</span><input type="date" value={historyRange.from} onChange={(event) => { historyRange.changeFrom(event.target.value); setHistoryPage(1); }} /></label>
                <label className="date-filter"><span>Au</span><input type="date" value={historyRange.to} onChange={(event) => { historyRange.changeTo(event.target.value); setHistoryPage(1); }} /></label>
                <button type="button" className="date-range-reset" onClick={() => { historyRange.reset(); setHistoryPage(1); }}>Réinitialiser</button>
              </div>
              {historyRange.error ? <p className="field-error" role="alert">{historyRange.error}</p> : history.isPending ? <LoadingState /> : history.isError ? <EmptyState title={getErrorMessage(history.error)} /> : history.data?.data.length ? <>
                <div className="table-scroll"><table className="data-table"><thead><tr><th>Date</th><th>Opération</th><th>Libellé / référence</th><th>Montant</th><th>Lien</th></tr></thead>
                  <tbody>{history.data.data.map((operation) => <tr key={`${operation.kind}-${operation.id}`}>
                    <td>{formatDateFr(operation.date)}</td><td>{operation.kind === "versement" ? "Versement" : "Dépense"}</td><td>{operation.label ?? "—"}</td>
                    <td>{operation.direction === "entree" ? "+" : "−"} {formatDa(operation.amount)}</td>
                    <td>{operation.contractId ? `Contrat #${operation.contractId}` : operation.reservationId ? `Réservation #${operation.reservationId}` : operation.relatedName ?? "—"}</td>
                  </tr>)}</tbody>
                </table></div>
                <Pagination page={historyPage} totalPages={history.data.pagination.totalPages} onChange={setHistoryPage} />
              </> : <EmptyState title="Aucune opération pour ce compte." />}
            </section>
          )}
        </>
      )}

      {tab === "versements" && (
        <>
          <div className="toolbar treasury-filters">
            <select className="toolbar-select" aria-label="Filtrer par client" value={paymentClient} onChange={(event) => { setPaymentClient(event.target.value); setPaymentPage(1); }}>
              <option value="">Tous les clients</option>{clients.data?.data.map((client) => <option key={client.id} value={client.id}>{client.firstName} {client.lastName}</option>)}
            </select>
            <select className="toolbar-select" aria-label="Filtrer par compte" value={paymentAccount} onChange={(event) => { setPaymentAccount(event.target.value); setPaymentPage(1); }}>
              <option value="">Tous les comptes</option>{accounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}
            </select>
          </div>
          {dateRange.error ? <div className="error-state">{dateRange.error}</div> : payments.isPending ? <LoadingState /> : payments.isError ? <EmptyState title={getErrorMessage(payments.error)} /> : payments.data?.data.length ? <>
            <div className="table-scroll"><table className="data-table treasury-table">
              <thead><tr><th>Date</th><th>Client</th><th>Type</th><th>Compte</th><th>Contrat / réservation</th><th>Montant</th></tr></thead>
              <tbody>{payments.data.data.map((payment) => <tr key={payment.id}>
                <td>{formatDateFr(payment.date)}</td><td>{payment.clientName}</td><td><PaymentStatus payment={payment} /></td>
                <td>{payment.accountName ?? "—"}</td><td>{payment.contractId ? `Contrat #${payment.contractId}` : payment.reservationId ? `Réservation #${payment.reservationId}` : "—"}</td>
                <td className={payment.direction === "entree" ? "treasury-amount-in" : "treasury-amount-out"}>{payment.direction === "entree" ? "+" : "−"} {formatDa(payment.amount)}</td>
              </tr>)}</tbody>
            </table></div>
            <Pagination page={paymentPage} totalPages={payments.data.pagination.totalPages} onChange={setPaymentPage} />
          </> : <EmptyState title="Aucun versement pour cette période." action={<Button onClick={() => setPaymentForm(true)}><Plus size={15} /> Enregistrer un versement</Button>} />}
        </>
      )}

      {tab === "depenses" && (
        <>
          <div className="toolbar treasury-filters">
            <select className="toolbar-select" aria-label="Filtrer par famille" value={expenseFamily} onChange={(event) => { setExpenseFamily(event.target.value); setExpensePage(1); }}>
              <option value="">Toutes les familles</option>{families.data?.map((family) => <option key={family.id} value={family.id}>{family.name}</option>)}
            </select>
            <select className="toolbar-select" aria-label="Filtrer par compte" value={expenseAccount} onChange={(event) => { setExpenseAccount(event.target.value); setExpensePage(1); }}>
              <option value="">Tous les comptes</option>{accounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}
            </select>
            <select className="toolbar-select" aria-label="Filtrer par tiers" value={expenseTier} onChange={(event) => { setExpenseTier(event.target.value); setExpensePage(1); }}>
              <option value="">Tous les tiers</option>{tiers.data?.map((tier) => <option key={tier.id} value={tier.id}>{tier.name}</option>)}
            </select>
            <select className="toolbar-select" aria-label="Trier les dépenses" value={`${expenseSort}:${expenseOrder}`} onChange={(event) => { const [sort, order] = event.target.value.split(":"); setExpenseSort(sort); setExpenseOrder(order as "asc" | "desc"); }}>
              <option value="date:desc">Date, plus récente</option><option value="date:asc">Date, plus ancienne</option>
              <option value="amount:desc">Montant, décroissant</option><option value="amount:asc">Montant, croissant</option>
              <option value="label:asc">Libellé, A à Z</option><option value="reference:asc">Référence, A à Z</option>
            </select>
            <SearchField value={expenseSearch} onChange={(value) => { setExpenseSearch(value); setExpensePage(1); }} placeholder="Libellé ou référence" />
          </div>
          {dateRange.error ? <div className="error-state">{dateRange.error}</div> : expenses.isPending ? <LoadingState /> : expenses.isError ? <EmptyState title={getErrorMessage(expenses.error)} /> : expenses.data?.data.length ? <>
            <div className="table-scroll"><table className="data-table treasury-table">
              <thead><tr><th>Date</th><th>Libellé</th><th>Famille</th><th>Tiers</th><th>Compte</th><th>Référence</th><th>Montant</th><th>Actions</th></tr></thead>
              <tbody>{expenses.data.data.map((expense) => <tr key={expense.id}>
                <td>{formatDateFr(expense.date)}{expense.time ? <small className="table-subtext">{expense.time.slice(0, 5)}</small> : null}</td>
                <td>{expense.label}{expense.description ? <small className="table-subtext">{expense.description}</small> : null}</td>
                <td>{expense.familyName ?? "—"}</td><td>{expense.tierName ?? "—"}</td><td>{expense.accountName ?? "—"}</td><td>{expense.reference ?? "—"}</td><td>{formatDa(expense.amount)}</td>
                <td className="row-actions">
                  <button type="button" className="icon-button" aria-label={`Modifier ${expense.label}`} onClick={() => { setEditingExpense(expense); setExpenseForm(true); }}><Pencil size={15} /></button>
                  <button type="button" className="icon-button" aria-label={`Supprimer ${expense.label}`} onClick={async () => {
                    if (!window.confirm(`Supprimer la dépense « ${expense.label} » ?`)) return;
                    try {
                      await tresorerieApi.removeExpense(expense.id);
                      await invalidateFinance(queryClient);
                      toast.success("Dépense supprimée.");
                    } catch (error) { reportError(error); }
                  }}><Trash2 size={15} /></button>
                </td>
              </tr>)}</tbody>
              <tfoot><tr><th colSpan={6}>Total des dépenses filtrées</th><th>{formatDa(expenses.data.totalAmount)}</th><th /></tr></tfoot>
            </table></div>
            <Pagination page={expensePage} totalPages={expenses.data.pagination.totalPages} onChange={setExpensePage} />
          </> : <EmptyState title="Aucune dépense pour ces filtres." action={<Button onClick={() => { setEditingExpense(undefined); setExpenseForm(true); }}><Plus size={15} /> Ajouter une dépense</Button>} />}
          <FamiliesAndTiers />
        </>
      )}

      {showAccountForm && <AccountEditor account={editingAccount} suggestedAccountNumber={nextAccountNumber} onClose={() => setShowAccountForm(false)} />}
      {paymentForm && <PaymentEditor accounts={accounts} onClose={() => setPaymentForm(false)} />}
      {expenseForm && <ExpenseEditor expense={editingExpense} accounts={accounts} onClose={() => setExpenseForm(false)} />}
    </div>
  );
}

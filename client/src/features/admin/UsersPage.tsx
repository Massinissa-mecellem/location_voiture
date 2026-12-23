import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { authApi } from "../../shared/api";
import { Button, FormField, PageHeader, reportError } from "../../shared/components";
import { toast } from "sonner";

export function UsersPage() {
  const client = useQueryClient();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<"administrateur" | "gestionnaire">("gestionnaire");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const users = useQuery({ queryKey: ["admin-users"], queryFn: authApi.users });
  const refresh = () => client.invalidateQueries({ queryKey: ["admin-users"] });
  const create = useMutation({ mutationFn: () => authApi.createUser({ name, email, password, role }), onSuccess: async () => { await refresh(); setName(""); setEmail(""); setPassword(""); toast.success("Utilisateur créé."); }, onError: reportError });
  const update = useMutation({ mutationFn: ({ id, active }: { id: number; active: boolean }) => authApi.updateUser(id, { active }), onSuccess: refresh, onError: reportError });
  const reset = useMutation({ mutationFn: ({ id, value }: { id: number; value: string }) => authApi.resetPassword(id, value), onSuccess: () => toast.success("Mot de passe réinitialisé. Les sessions ont été fermées."), onError: reportError });
  const change = useMutation({ mutationFn: () => authApi.changePassword({ currentPassword, newPassword }), onSuccess: () => { setCurrentPassword(""); setNewPassword(""); toast.success("Mot de passe modifié."); }, onError: reportError });
  return <div className="page-content">
    <PageHeader title="Administration des utilisateurs" description="Gérez les accès et les mots de passe des comptes FMCAR." />
    <section className="panel">
      <h2>Créer un utilisateur</h2>
      <form className="form-grid" onSubmit={(event) => { event.preventDefault(); create.mutate(); }}>
        <FormField label="Nom"><input required minLength={2} value={name} onChange={(e) => setName(e.target.value)} /></FormField>
        <FormField label="Courriel"><input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></FormField>
        <FormField label="Mot de passe initial"><input required minLength={12} type="password" value={password} onChange={(e) => setPassword(e.target.value)} /></FormField>
        <FormField label="Rôle"><select value={role} onChange={(e) => setRole(e.target.value as typeof role)}><option value="gestionnaire">Gestionnaire</option><option value="administrateur">Administrateur</option></select></FormField>
        <div className="form-actions form-span"><Button type="submit" busy={create.isPending}>Créer le compte</Button></div>
      </form>
    </section>
    <section className="panel"><h2>Comptes existants</h2>
      {users.isPending ? <p>Chargement…</p> : users.isError ? <p>Impossible de charger les comptes.</p> : <div className="table-scroll"><table><thead><tr><th>Nom</th><th>Courriel</th><th>Rôle</th><th>État</th><th>Actions</th></tr></thead><tbody>{users.data.map((user) => <tr key={user.id}><td>{user.name}</td><td>{user.email}</td><td>{user.role}</td><td>{user.active ? "Actif" : "Désactivé"}</td><td className="row-actions"><Button type="button" variant="secondary" onClick={() => { const nextName = window.prompt("Nom de l’utilisateur", user.name); if (nextName === null) return; const nextEmail = window.prompt("Courriel", user.email); if (nextEmail === null) return; const nextRole = window.prompt("Rôle : administrateur ou gestionnaire", user.role); if (nextRole !== "administrateur" && nextRole !== "gestionnaire") { toast.error("Rôle invalide."); return; } authApi.updateUser(user.id, { name: nextName, email: nextEmail, role: nextRole }).then(() => refresh()).catch(reportError); }}>Modifier</Button><Button type="button" variant="secondary" busy={update.isPending} onClick={() => update.mutate({ id: user.id, active: !user.active })}>{user.active ? "Désactiver" : "Activer"}</Button><Button type="button" variant="secondary" onClick={() => { const value = window.prompt("Nouveau mot de passe temporaire (12 caractères minimum)"); if (value && value.length >= 12) reset.mutate({ id: user.id, value }); else if (value) toast.error("Le mot de passe doit contenir au moins 12 caractères."); }}>Réinitialiser le mot de passe</Button></td></tr>)}</tbody></table></div>}
    </section>
    <section className="panel"><h2>Modifier mon mot de passe</h2><form className="form-grid" onSubmit={(event) => { event.preventDefault(); change.mutate(); }}><FormField label="Mot de passe actuel"><input required type="password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} /></FormField><FormField label="Nouveau mot de passe"><input required minLength={12} type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} /></FormField><div className="form-actions form-span"><Button type="submit" busy={change.isPending}>Modifier mon mot de passe</Button></div></form></section>
  </div>;
}

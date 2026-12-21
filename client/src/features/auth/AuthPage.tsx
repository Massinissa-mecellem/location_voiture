import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery } from "@tanstack/react-query";
import { KeyRound } from "lucide-react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { authApi } from "../../shared/api";
import { Button, FormField, getErrorMessage, LoadingState, reportError } from "../../shared/components";
import logo160 from "../../assets/logo-fmcar-160.png";
import logo320 from "../../assets/logo-fmcar-320.png";
import { toast } from "sonner";

const loginSchema = z.object({
  name: z.string(),
  email: z.string().trim().email("Saisissez une adresse courriel valide."),
  password: z.string().min(12, "Le mot de passe doit contenir au moins 12 caractères.").max(128),
});
const setupSchema = loginSchema.extend({
  name: z.string().trim().min(2, "Saisissez votre nom.").max(120),
});

type AuthForm = z.infer<typeof loginSchema>;

export function AuthPage({ onAuthenticated }: { onAuthenticated: () => void }) {
  const status = useQuery({ queryKey: ["auth", "bootstrap-status"], queryFn: authApi.bootstrapStatus });
  const setupRequired = status.data?.initialSetupRequired ?? false;
  const form = useForm<AuthForm>({
    resolver: zodResolver(setupRequired ? setupSchema : loginSchema),
    defaultValues: { name: "", email: "", password: "" },
  });
  const submit = useMutation({
    mutationFn: (values: AuthForm) => setupRequired
      ? authApi.bootstrap({ name: values.name ?? "", email: values.email, password: values.password })
      : authApi.login({ email: values.email, password: values.password }),
    onSuccess: () => {
      toast.success(setupRequired ? "Compte administrateur créé." : "Connexion réussie.");
      onAuthenticated();
    },
    onError: reportError,
  });

  if (status.isPending) return <LoadingState />;
  if (status.isError) {
    return <main className="auth-page"><p className="error-state">{getErrorMessage(status.error)}</p></main>;
  }

  return (
    <main className="auth-page">
      <section className="auth-card" aria-labelledby="auth-title">
        <div className="auth-brand">
          <img src={logo160} srcSet={`${logo160} 160w, ${logo320} 320w`} sizes="128px" alt="FMCAR" />
        </div>
        <div className="auth-icon"><KeyRound size={20} /></div>
        <h1 id="auth-title">{setupRequired ? "Créer le compte administrateur" : "Connexion"}</h1>
        <p>{setupRequired
          ? "Première utilisation : créez le compte qui administrera l’agence."
          : "Connectez-vous pour accéder à l’espace de gestion."}</p>
        <form className="form-grid" onSubmit={form.handleSubmit((values) => submit.mutate(values))}>
          {setupRequired && (
            <FormField label="Nom" error={form.formState.errors.name?.message} className="form-span">
              <input autoComplete="name" autoFocus {...form.register("name")} />
            </FormField>
          )}
          <FormField label="Adresse courriel" error={form.formState.errors.email?.message} className="form-span">
            <input type="email" autoComplete="username" autoFocus={!setupRequired} {...form.register("email")} />
          </FormField>
          <FormField label="Mot de passe" error={form.formState.errors.password?.message} className="form-span">
            <input type="password" autoComplete={setupRequired ? "new-password" : "current-password"} {...form.register("password")} />
          </FormField>
          <p className="auth-password-hint form-span">12 caractères minimum.</p>
          <Button type="submit" className="form-span" busy={submit.isPending}>
            {setupRequired ? "Créer le compte" : "Se connecter"}
          </Button>
        </form>
      </section>
    </main>
  );
}

"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { MailCheck, UserCheck } from "lucide-react";
import { Button, ButtonLink, Field, Input } from "@/components/ui";
import { supabaseBrowser } from "@/lib/supabase/browser";
import { errorMessage } from "@/lib/errors";

// Seuls les chemins internes sont acceptés comme destination après connexion
export function safeNext(value: string | null, fallback = "/espaces"): string {
  return value && value.startsWith("/") && !value.startsWith("//") ? value : fallback;
}

function FormError({ message }: { message: string | null }) {
  return message ? (
    <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-800">
      {message}
    </p>
  ) : null;
}

export function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNext(params.get("suite"));
  const [error, setError] = useState<string | null>(params.get("erreur") ? "Le lien est invalide ou a expiré." : null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setLoading(true);
    setError(null);
    const supabase = supabaseBrowser();
    const { error } = await supabase.auth.signInWithPassword({
      email: String(form.get("email")).trim(),
      password: String(form.get("password")),
    });
    if (error) {
      setLoading(false);
      setError(errorMessage(error));
      return;
    }
    void supabase.rpc("log_sign_in");
    router.replace(next);
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <h1 className="text-xl font-bold">Connexion</h1>
      <Field label="Email">
        <Input name="email" type="email" autoComplete="email" inputMode="email" required />
      </Field>
      <Field label="Mot de passe">
        <Input name="password" type="password" autoComplete="current-password" required />
      </Field>
      <FormError message={error} />
      <Button type="submit" size="lg" loading={loading}>
        Se connecter
      </Button>
      <div className="flex flex-col gap-2 text-center text-sm">
        <Link href="/mot-de-passe-oublie" className="text-brand-700 underline">
          Mot de passe oublié ?
        </Link>
        <p className="text-muted">
          Pas encore de compte ?{" "}
          <Link href={`/inscription${next !== "/espaces" ? `?suite=${encodeURIComponent(next)}` : ""}`} className="font-medium text-brand-700 underline">
            Créer un compte
          </Link>
        </p>
      </div>
    </form>
  );
}

export function SignupForm() {
  const params = useSearchParams();
  const next = safeNext(params.get("suite"), "/nouvelle-pharmacie");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [existing, setExisting] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const password = String(form.get("password"));
    if (password.length < 8) return setError("Le mot de passe doit contenir au moins 8 caractères.");
    if (password !== String(form.get("confirm"))) return setError("Les deux mots de passe ne correspondent pas.");
    const email = String(form.get("email")).trim();
    setLoading(true);
    setError(null);
    const { data, error } = await supabaseBrowser().auth.signUp({
      email,
      password,
      options: {
        data: { full_name: String(form.get("full_name")).trim(), phone: String(form.get("phone")).trim() },
        emailRedirectTo: `${window.location.origin}/auth/callback?suite=${encodeURIComponent(next)}`,
      },
    });
    setLoading(false);
    if (error) return setError(errorMessage(error));
    // Supabase renvoie un utilisateur sans identité quand l'adresse est déjà inscrite, sans envoyer d'email.
    if (data.user && data.user.identities?.length === 0) return setExisting(email);
    setSentTo(email);
  }

  if (existing) {
    const suite = params.get("suite") ? `?suite=${encodeURIComponent(next)}` : "";
    return (
      <div className="flex flex-col items-center gap-3 text-center">
        <UserCheck aria-hidden className="size-10 text-brand-600" />
        <h1 className="text-xl font-bold">Vous avez déjà un compte</h1>
        <p className="text-sm text-muted">
          L&apos;adresse <strong className="text-ink">{existing}</strong> est déjà inscrite. Connectez-vous avec votre mot de passe.
        </p>
        <div className="mt-2 flex w-full flex-col gap-2">
          <ButtonLink href={`/connexion${suite}`}>Se connecter</ButtonLink>
          <ButtonLink href="/mot-de-passe-oublie" variant="secondary">
            Mot de passe oublié
          </ButtonLink>
        </div>
        <button type="button" onClick={() => setExisting(null)} className="text-sm font-medium text-brand-700 underline">
          Utiliser une autre adresse
        </button>
      </div>
    );
  }

  if (sentTo) {
    return (
      <div className="flex flex-col items-center gap-3 text-center">
        <MailCheck aria-hidden className="size-10 text-brand-600" />
        <h1 className="text-xl font-bold">Vérifiez votre email</h1>
        <p className="text-sm text-muted">
          Un lien de confirmation a été envoyé à <strong className="text-ink">{sentTo}</strong>. Ouvrez-le sur cet appareil pour activer votre compte.
        </p>
        <p className="text-xs text-muted">Rien reçu après quelques minutes ? Regardez dans les courriers indésirables.</p>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <div>
        <h1 className="text-xl font-bold">Créer un compte</h1>
        <p className="text-sm text-muted">14 jours d&apos;essai gratuit, sans carte bancaire.</p>
      </div>
      <Field label="Nom complet">
        <Input name="full_name" autoComplete="name" required minLength={2} />
      </Field>
      <Field label="Téléphone" hint="Facultatif">
        <Input name="phone" type="tel" autoComplete="tel" inputMode="tel" />
      </Field>
      <Field label="Email">
        <Input name="email" type="email" autoComplete="email" inputMode="email" required />
      </Field>
      <Field label="Mot de passe" hint="8 caractères minimum">
        <Input name="password" type="password" autoComplete="new-password" required minLength={8} />
      </Field>
      <Field label="Confirmer le mot de passe">
        <Input name="confirm" type="password" autoComplete="new-password" required minLength={8} />
      </Field>
      <FormError message={error} />
      <Button type="submit" size="lg" loading={loading}>
        Créer mon compte
      </Button>
      <p className="text-center text-sm text-muted">
        Déjà inscrit ?{" "}
        <Link href={`/connexion${params.get("suite") ? `?suite=${encodeURIComponent(next)}` : ""}`} className="font-medium text-brand-700 underline">
          Se connecter
        </Link>
      </p>
    </form>
  );
}

export function ForgotPasswordForm() {
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const email = String(new FormData(e.currentTarget).get("email")).trim();
    setLoading(true);
    setError(null);
    const { error } = await supabaseBrowser().auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/auth/callback?suite=/reinitialiser-mot-de-passe`,
    });
    setLoading(false);
    if (error) return setError(errorMessage(error));
    setSent(true);
  }

  if (sent) {
    return (
      <div className="flex flex-col items-center gap-3 text-center">
        <MailCheck aria-hidden className="size-10 text-brand-600" />
        <h1 className="text-xl font-bold">Email envoyé</h1>
        <p className="text-sm text-muted">Si un compte existe pour cette adresse, vous recevrez un lien pour choisir un nouveau mot de passe.</p>
        <Link href="/connexion" className="text-sm text-brand-700 underline">
          Retour à la connexion
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <h1 className="text-xl font-bold">Mot de passe oublié</h1>
      <p className="text-sm text-muted">Indiquez votre email : nous vous enverrons un lien de réinitialisation.</p>
      <Field label="Email">
        <Input name="email" type="email" autoComplete="email" inputMode="email" required />
      </Field>
      <FormError message={error} />
      <Button type="submit" size="lg" loading={loading}>
        Envoyer le lien
      </Button>
      <Link href="/connexion" className="text-center text-sm text-brand-700 underline">
        Retour à la connexion
      </Link>
    </form>
  );
}

export function ResetPasswordForm() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const password = String(form.get("password"));
    if (password.length < 8) return setError("Le mot de passe doit contenir au moins 8 caractères.");
    if (password !== String(form.get("confirm"))) return setError("Les deux mots de passe ne correspondent pas.");
    setLoading(true);
    setError(null);
    const { error } = await supabaseBrowser().auth.updateUser({ password });
    setLoading(false);
    if (error) return setError(errorMessage(error));
    router.replace("/espaces");
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <h1 className="text-xl font-bold">Nouveau mot de passe</h1>
      <Field label="Nouveau mot de passe" hint="8 caractères minimum">
        <Input name="password" type="password" autoComplete="new-password" required minLength={8} />
      </Field>
      <Field label="Confirmer">
        <Input name="confirm" type="password" autoComplete="new-password" required minLength={8} />
      </Field>
      <FormError message={error} />
      <Button type="submit" size="lg" loading={loading}>
        Enregistrer
      </Button>
    </form>
  );
}

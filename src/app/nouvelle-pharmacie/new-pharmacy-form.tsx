"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, XCircle } from "lucide-react";
import { Button, Field, Input } from "@/components/ui";
import { supabaseBrowser } from "@/lib/supabase/browser";
import { useDebounced } from "@/lib/hooks/use-async";
import { errorMessage } from "@/lib/errors";

export function slugify(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}

export function NewPharmacyForm() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const [available, setAvailable] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const debouncedSlug = useDebounced(slug, 350);

  useEffect(() => {
    let cancelled = false;
    if (debouncedSlug.length < 3) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setAvailable(null);
      return;
    }
    supabaseBrowser()
      .rpc("is_slug_available", { p_slug: debouncedSlug })
      .then(({ data }) => {
        if (!cancelled) setAvailable(data ?? null);
      });
    return () => {
      cancelled = true;
    };
  }, [debouncedSlug]);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setLoading(true);
    setError(null);
    const { data, error } = await supabaseBrowser().rpc("create_pharmacy_workspace", {
      p_name: name.trim(),
      p_slug: slug,
      p_phone: String(form.get("phone") || "") || undefined,
      p_city: String(form.get("city") || "") || undefined,
      p_address: String(form.get("address") || "") || undefined,
      p_license_number: String(form.get("license") || "") || undefined,
    });
    if (error) {
      setLoading(false);
      if (/authentif|connect/i.test(error.message)) {
        router.replace("/connexion?suite=/nouvelle-pharmacie");
        return;
      }
      setError(errorMessage(error));
      return;
    }
    router.replace(`/${data}`);
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4 rounded-[1.75rem] bg-surface p-5 shadow-card ring-1 ring-black/[0.03] sm:p-7">
      <div>
        <h1 className="text-xl font-bold">Votre pharmacie</h1>
        <p className="text-sm text-muted">L&apos;essai gratuit de 14 jours commence dès la création. Vous pourrez tout modifier ensuite.</p>
      </div>
      <Field label="Nom de la pharmacie">
        <Input
          value={name}
          required
          minLength={2}
          maxLength={120}
          onChange={(e) => {
            setName(e.target.value);
            if (!slugTouched) setSlug(slugify(e.target.value));
          }}
        />
      </Field>
      <Field
        label="Adresse de votre espace"
        hint={
          <span className="flex items-center gap-1">
            pharmagest/<strong>{slug || "votre-pharmacie"}</strong>
            {available === true ? <CheckCircle2 aria-label="Disponible" className="size-3.5 text-brand-600" /> : null}
            {available === false ? (
              <>
                <XCircle aria-hidden className="size-3.5 text-red-600" /> <span className="text-red-700">déjà prise</span>
              </>
            ) : null}
          </span>
        }
      >
        <Input
          value={slug}
          required
          minLength={3}
          maxLength={40}
          pattern="[a-z0-9]+(-[a-z0-9]+)*"
          title="Lettres minuscules, chiffres et tirets"
          onChange={(e) => {
            setSlugTouched(true);
            setSlug(slugify(e.target.value));
          }}
        />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Téléphone">
          <Input name="phone" type="tel" inputMode="tel" />
        </Field>
        <Field label="Ville">
          <Input name="city" />
        </Field>
      </div>
      <Field label="Adresse">
        <Input name="address" />
      </Field>
      <Field label="Numéro d'autorisation" hint="Facultatif">
        <Input name="license" />
      </Field>
      {error ? (
        <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-800">
          {error}
        </p>
      ) : null}
      <Button type="submit" size="lg" loading={loading} disabled={available === false}>
        Créer la pharmacie
      </Button>
    </form>
  );
}

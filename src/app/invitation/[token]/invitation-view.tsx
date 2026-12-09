"use client";

import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { Button, ButtonLink, ErrorBox, Loading } from "@/components/ui";
import { supabaseBrowser } from "@/lib/supabase/browser";
import { useAsync, unwrap } from "@/lib/hooks/use-async";
import { errorMessage } from "@/lib/errors";

export function InvitationView() {
  const { token } = useParams<{ token: string }>();
  const router = useRouter();
  const [accepting, setAccepting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { data, error: loadError, loading } = useAsync(async () => {
    const supabase = supabaseBrowser();
    const [inv, claims] = await Promise.all([supabase.rpc("get_invitation", { p_token: token }), supabase.auth.getClaims()]);
    const rows = unwrap(inv);
    return { invitation: rows?.[0] ?? null, email: (claims.data?.claims?.email as string | undefined) ?? null };
  }, [token]);

  if (loading) return <Loading />;
  if (loadError) return <ErrorBox message={loadError} />;
  const inv = data?.invitation;
  const back = encodeURIComponent(`/invitation/${token}`);

  const box = (children: React.ReactNode) => <div className="flex flex-col gap-4 rounded-card bg-surface shadow-card ring-1 ring-black/[0.03] p-5 text-center">{children}</div>;

  if (!inv) return box(<p className="text-sm">Cette invitation n&apos;existe pas.</p>);
  if (inv.accepted) return box(<p className="text-sm">Cette invitation a déjà été acceptée.</p>);
  if (inv.expired) return box(<p className="text-sm">Cette invitation a expiré. Demandez-en une nouvelle à la pharmacie.</p>);

  return box(
    <>
      <h1 className="text-xl font-bold">Rejoindre {inv.pharmacy_name}</h1>
      <p className="text-sm text-muted">
        Vous êtes invité en tant que <strong className="text-ink">{inv.role_name}</strong>. L&apos;invitation est destinée à{" "}
        <strong className="text-ink">{inv.email}</strong>.
      </p>
      {error ? (
        <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-800">
          {error}
        </p>
      ) : null}
      {data?.email ? (
        <>
          <p className="text-xs text-muted">Connecté : {data.email}</p>
          <Button
            size="lg"
            loading={accepting}
            onClick={async () => {
              setAccepting(true);
              setError(null);
              const { data: slug, error } = await supabaseBrowser().rpc("accept_invitation", { p_token: token });
              if (error) {
                setAccepting(false);
                setError(errorMessage(error));
                return;
              }
              router.replace(`/${slug}`);
            }}
          >
            Accepter l&apos;invitation
          </Button>
        </>
      ) : (
        <>
          <ButtonLink href={`/inscription?suite=${back}`}>Créer mon compte</ButtonLink>
          <ButtonLink href={`/connexion?suite=${back}`} variant="secondary">
            J&apos;ai déjà un compte
          </ButtonLink>
        </>
      )}
    </>,
  );
}

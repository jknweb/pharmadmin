"use server";

import { Resend } from "resend";
import { createClient } from "@/lib/supabase/server";
import { serverEnv } from "@/lib/server-env";
import { publicEnv } from "@/lib/env";
import { errorMessage } from "@/lib/errors";

export type InviteResult = { ok: true; link: string; emailed: boolean; emailError?: string } | { ok: false; error: string };

// Crée l'invitation au nom de l'utilisateur connecté (droits vérifiés par la
// base), puis envoie l'email si Resend est configuré.
export async function inviteMember(input: {
  pharmacyId: string;
  email: string;
  roleCode: string;
  allBranches: boolean;
  branchIds: string[];
}): Promise<InviteResult> {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims) return { ok: false, error: "Votre session a expiré. Reconnectez-vous." };

  const email = input.email.trim().toLowerCase();
  const { data: token, error } = await supabase.rpc("invite_member", {
    p_pharmacy_id: input.pharmacyId,
    p_email: email,
    p_role_code: input.roleCode,
    p_all_branches: input.allBranches,
    p_branch_ids: input.allBranches ? undefined : input.branchIds,
  });
  if (error || !token) return { ok: false, error: errorMessage(error) };

  const link = `${publicEnv.NEXT_PUBLIC_APP_URL.replace(/\/$/, "")}/invitation/${token}`;
  if (!serverEnv.RESEND_API_KEY || !serverEnv.EMAIL_FROM) {
    return { ok: true, link, emailed: false, emailError: "Envoi d'emails non configuré : transmettez le lien vous-même." };
  }

  const { data: pharmacy } = await supabase.from("pharmacies").select("name").eq("id", input.pharmacyId).single();
  const name = pharmacy?.name ?? "une pharmacie";
  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] as string);
  try {
    const resend = new Resend(serverEnv.RESEND_API_KEY);
    const { error: sendError } = await resend.emails.send({
      from: serverEnv.EMAIL_FROM,
      to: email,
      subject: `Invitation à rejoindre ${name} sur PharmaGest`,
      text: `Bonjour,\n\nVous êtes invité à rejoindre ${name} sur PharmaGest.\nOuvrez ce lien pour accepter (valable 7 jours) :\n${link}\n\nSi vous n'attendiez pas cette invitation, ignorez cet email.`,
      html: `<p>Bonjour,</p><p>Vous êtes invité à rejoindre <strong>${esc(name)}</strong> sur PharmaGest.</p><p><a href="${esc(link)}">Accepter l'invitation</a> (lien valable 7 jours)</p><p>Si vous n'attendiez pas cette invitation, ignorez cet email.</p>`,
    });
    if (sendError) return { ok: true, link, emailed: false, emailError: "L'email n'a pas pu être envoyé : transmettez le lien vous-même." };
  } catch {
    return { ok: true, link, emailed: false, emailError: "L'email n'a pas pu être envoyé : transmettez le lien vous-même." };
  }
  return { ok: true, link, emailed: true };
}

import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";

// Retour des liens envoyés par email (confirmation, réinitialisation, invitation)
export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  const suite = url.searchParams.get("suite") ?? "/espaces";
  const next = suite.startsWith("/") && !suite.startsWith("//") ? suite : "/espaces";
  const code = url.searchParams.get("code");
  const tokenHash = url.searchParams.get("token_hash");
  const type = url.searchParams.get("type") as EmailOtpType | null;

  const supabase = await createClient();
  let ok = false;
  if (code) {
    ok = !(await supabase.auth.exchangeCodeForSession(code)).error;
  } else if (tokenHash && type) {
    ok = !(await supabase.auth.verifyOtp({ type, token_hash: tokenHash })).error;
  }

  const target = ok ? next : "/connexion?erreur=lien";
  return NextResponse.redirect(new URL(target, url.origin));
}

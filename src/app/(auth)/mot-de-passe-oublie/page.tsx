import type { Metadata } from "next";
import { Suspense } from "react";
import { ForgotPasswordForm } from "@/components/auth-forms";

export const metadata: Metadata = { title: "Mot de passe oublié" };

export default function Page() {
  return (
    <Suspense fallback={<div className="h-72" aria-busy="true" />}>
      <ForgotPasswordForm />
    </Suspense>
  );
}

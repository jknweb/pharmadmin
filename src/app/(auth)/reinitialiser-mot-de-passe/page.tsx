import type { Metadata } from "next";
import { Suspense } from "react";
import { ResetPasswordForm } from "@/components/auth-forms";

export const metadata: Metadata = { title: "Nouveau mot de passe" };

export default function Page() {
  return (
    <Suspense fallback={<div className="h-72" aria-busy="true" />}>
      <ResetPasswordForm />
    </Suspense>
  );
}

import type { Metadata } from "next";
import { Suspense } from "react";
import { LoginForm } from "@/components/auth-forms";

export const metadata: Metadata = { title: "Connexion" };

export default function Page() {
  return (
    <Suspense fallback={<div className="h-72" aria-busy="true" />}>
      <LoginForm />
    </Suspense>
  );
}

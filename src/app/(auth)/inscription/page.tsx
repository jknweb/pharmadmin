import type { Metadata } from "next";
import { Suspense } from "react";
import { SignupForm } from "@/components/auth-forms";

export const metadata: Metadata = { title: "Inscription" };

export default function Page() {
  return (
    <Suspense fallback={<div className="h-72" aria-busy="true" />}>
      <SignupForm />
    </Suspense>
  );
}

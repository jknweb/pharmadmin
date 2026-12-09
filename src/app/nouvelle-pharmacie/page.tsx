import type { Metadata } from "next";
import { SimplePage } from "@/components/simple-page";
import { NewPharmacyForm } from "./new-pharmacy-form";

export const metadata: Metadata = { title: "Nouvelle pharmacie" };

export default function Page() {
  return (
    <SimplePage>
      <NewPharmacyForm />
    </SimplePage>
  );
}

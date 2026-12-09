import type { Metadata } from "next";
import { BillingView } from "./billing-view";

export const metadata: Metadata = { title: "Abonnement" };

export default function Page() {
  return <BillingView />;
}

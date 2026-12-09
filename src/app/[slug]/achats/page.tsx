import type { Metadata } from "next";
import { PurchasesView } from "./purchases-view";

export const metadata: Metadata = { title: "Achats" };

export default function Page() {
  return <PurchasesView />;
}

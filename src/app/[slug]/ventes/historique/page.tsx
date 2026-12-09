import type { Metadata } from "next";
import { SalesHistory } from "./sales-history";

export const metadata: Metadata = { title: "Historique des ventes" };

export default function Page() {
  return <SalesHistory />;
}

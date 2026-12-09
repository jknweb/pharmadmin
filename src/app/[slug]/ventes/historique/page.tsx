import type { Metadata } from "next";
import { SalesHistory } from "./sales-history";

export const metadata: Metadata = { title: "Ventes passées" };

export default function Page() {
  return <SalesHistory />;
}

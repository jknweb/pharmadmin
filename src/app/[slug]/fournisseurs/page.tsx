import type { Metadata } from "next";
import { SuppliersView } from "./suppliers-view";

export const metadata: Metadata = { title: "Fournisseurs" };

export default function Page() {
  return <SuppliersView />;
}

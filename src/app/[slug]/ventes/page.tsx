import type { Metadata } from "next";
import { PointOfSale } from "./pos";

export const metadata: Metadata = { title: "Vente" };

export default function Page() {
  return <PointOfSale />;
}

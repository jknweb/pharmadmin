import type { Metadata } from "next";
import { ExpiryView } from "./expiry-view";

export const metadata: Metadata = { title: "Péremptions" };

export default function Page() {
  return <ExpiryView />;
}

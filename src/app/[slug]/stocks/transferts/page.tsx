import type { Metadata } from "next";
import { TransfersView } from "./transfers-view";

export const metadata: Metadata = { title: "Transferts" };

export default function Page() {
  return <TransfersView />;
}

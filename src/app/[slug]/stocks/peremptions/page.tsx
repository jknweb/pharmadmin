import type { Metadata } from "next";
import { ExpiryView } from "./expiry-view";

export const metadata: Metadata = { title: "Expiration" };

export default function Page() {
  return <ExpiryView />;
}

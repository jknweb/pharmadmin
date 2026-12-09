import type { Metadata } from "next";
import { CustomersView } from "./customers-view";

export const metadata: Metadata = { title: "Clients" };

export default function Page() {
  return <CustomersView />;
}

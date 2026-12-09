import type { Metadata } from "next";
import { SimplePage } from "@/components/simple-page";
import { AdminView } from "./admin-view";

export const metadata: Metadata = { title: "Administration" };

export default function Page() {
  return (
    <SimplePage wide>
      <AdminView />
    </SimplePage>
  );
}

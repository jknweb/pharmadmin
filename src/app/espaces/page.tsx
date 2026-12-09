import type { Metadata } from "next";
import { SimplePage } from "@/components/simple-page";
import { WorkspaceList } from "./workspace-list";

export const metadata: Metadata = { title: "Mes pharmacies" };

export default function Page() {
  return (
    <SimplePage>
      <WorkspaceList />
    </SimplePage>
  );
}

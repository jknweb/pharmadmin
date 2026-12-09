import type { Metadata } from "next";
import { Suspense } from "react";
import { SimplePage } from "@/components/simple-page";
import { Loading } from "@/components/ui";
import { InvitationView } from "./invitation-view";

export const metadata: Metadata = { title: "Invitation" };

export default function Page() {
  return (
    <SimplePage>
      <Suspense fallback={<Loading />}>
        <InvitationView />
      </Suspense>
    </SimplePage>
  );
}

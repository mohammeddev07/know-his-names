import type { Metadata } from "next";
import { Suspense } from "react";
import { SessionLoading } from "@/components/learning/session-states";
import { ReciteView } from "@/components/practice/recite-view";

export const metadata: Metadata = {
  title: "Recite",
  robots: { index: false },
};

export default function RecitePage() {
  return (
    <Suspense fallback={<SessionLoading />}>
      <ReciteView />
    </Suspense>
  );
}

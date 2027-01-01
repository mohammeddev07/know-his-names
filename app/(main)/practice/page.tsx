import type { Metadata } from "next";
import { PracticeView } from "@/components/practice/practice-view";
import { absoluteUrl } from "@/lib/site";

export const metadata: Metadata = {
  title: "Practice",
  description:
    "Memorise the 99 Names of Allah in order: recite them by heart, and put them in order, eleven at a time.",
  alternates: { canonical: absoluteUrl("/practice") },
};

export default function PracticePage() {
  return <PracticeView />;
}

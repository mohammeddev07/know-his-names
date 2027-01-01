import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { rangeOf } from "@/components/practice/practice-utils";
import { SetView } from "@/components/practice/set-view";
import { parseSetNumber } from "@/lib/learning/sets";
import { SET_NUMBERS } from "@/lib/learning/types";
import { absoluteUrl } from "@/lib/site";

export const dynamicParams = false;

export function generateStaticParams() {
  return SET_NUMBERS.map((set) => ({ set: String(set) }));
}

export async function generateMetadata({
  params,
}: PageProps<"/practice/[set]">): Promise<Metadata> {
  const set = parseSetNumber((await params).set);
  if (!set) return {};
  return {
    title: `Practise Names ${rangeOf(set)}`,
    description: `Set ${set} of 9: practise Names ${rangeOf(set)} of the 99 Names of Allah in order.`,
    alternates: { canonical: absoluteUrl(`/practice/${set}`) },
  };
}

export default async function PracticeSetPage({
  params,
}: PageProps<"/practice/[set]">) {
  const set = parseSetNumber((await params).set);
  if (!set) notFound();
  return <SetView key={set} set={set} />;
}

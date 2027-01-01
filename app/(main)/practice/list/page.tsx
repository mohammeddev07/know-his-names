import type { Metadata } from "next";
import { MyList } from "@/components/practice/my-list";

export const metadata: Metadata = {
  title: "My list",
  robots: { index: false },
};

export default function MyListPage() {
  return <MyList />;
}

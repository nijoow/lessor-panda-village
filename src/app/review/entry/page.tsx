import { notFound } from "next/navigation";
import VillageGame from "@/components/VillageGame";

export default function EntryReview() {
  if (process.env.NODE_ENV !== "development") notFound();
  return <VillageGame remiEntry />;
}

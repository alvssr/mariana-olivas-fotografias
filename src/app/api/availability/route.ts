import { connection } from "next/server";
import { monthlyAvailability } from "@/presentation/http/handlers";

export async function GET(request: Request) {
  await connection();
  return monthlyAvailability(request);
}

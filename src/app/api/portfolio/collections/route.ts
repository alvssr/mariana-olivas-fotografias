import { connection } from "next/server";
import { portfolioCollections as handler } from "@/presentation/http/handlers";

export async function GET(request: Request) {
  await connection();
  return handler(request);
}

import { connection } from "next/server";
import { publicSiteContent as getHandler } from "@/presentation/http/handlers";

export async function GET(request: Request) {
  await connection();
  return getHandler(request);
}

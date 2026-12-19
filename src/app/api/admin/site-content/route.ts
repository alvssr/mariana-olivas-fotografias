import { connection } from "next/server";
import {
  adminSiteContent as getHandler,
  updateSiteContent as updateHandler,
} from "@/presentation/http/handlers";

export async function GET(request: Request) {
  await connection();
  return getHandler(request);
}

export async function PATCH(request: Request) {
  return updateHandler(request);
}

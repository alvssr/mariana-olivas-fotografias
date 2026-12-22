import { revalidatePath } from "next/cache";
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
  const response = await updateHandler(request);
  if (response.ok) {
    revalidatePath("/");
    revalidatePath("/galeria-privada");
  }
  return response;
}

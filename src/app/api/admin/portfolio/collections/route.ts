import { connection } from "next/server";
import {
  adminPortfolioCollections as listHandler,
  createPortfolioCollection as createHandler,
} from "@/presentation/http/handlers";

export async function GET(request: Request) {
  await connection();
  return listHandler(request);
}

export async function POST(request: Request) {
  return createHandler(request);
}

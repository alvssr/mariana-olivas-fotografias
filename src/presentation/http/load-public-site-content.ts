import { connection } from "next/server";
import { cache } from "react";
import {
  defaultSiteContent,
  GetPublicSiteContentUseCase,
} from "@/application/use-cases/site-content";
import { getContainer } from "@/infrastructure/composition/container";

export const loadPublicSiteContent = cache(async () => {
  try {
    await connection();
    return await new GetPublicSiteContentUseCase(getContainer()).execute();
  } catch {
    return defaultSiteContent();
  }
});

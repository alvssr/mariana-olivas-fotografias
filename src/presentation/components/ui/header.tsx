import { Suspense } from "react";
import { DEFAULT_SITE_CONTENT } from "@/application/use-cases/site-content/site-content-defaults";
import { loadPublicSiteContent } from "@/presentation/http/load-public-site-content";
import { HeaderNavigation } from "./header-navigation";

async function StudioName() {
  const { studio } = await loadPublicSiteContent();
  return studio.name;
}

export function Header() {
  return (
    <HeaderNavigation
      studioName={
        <Suspense fallback={DEFAULT_SITE_CONTENT.studio.name}>
          <StudioName />
        </Suspense>
      }
    />
  );
}

import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AdminShell } from "@/presentation/components/admin/admin-shell";
import { GalleryManager } from "@/presentation/components/admin/gallery-manager";
import { ButtonLink } from "@/presentation/components/ui/button";
import { ADMIN_SESSION_COOKIE } from "@/presentation/http/admin-session";

export const metadata: Metadata = {
  title: "Gestão de Galerias",
  robots: { index: false, follow: false },
};

export default function AdminGalleriesPage() {
  return (
    <Suspense fallback={null}>
      <AuthenticatedGalleryManager />
    </Suspense>
  );
}

async function AuthenticatedGalleryManager() {
  const cookieStore = await cookies();
  const token = cookieStore.get(ADMIN_SESSION_COOKIE)?.value;
  if (!token) redirect("/admin/login");

  return (
    <AdminShell
      title="Gestão de Galerias & Upload"
      subtitle="Crie galerias, configure o upsell e envie fotos em lote."
      actions={
        <ButtonLink
          href="/admin/crm"
          variant="secondary"
          size="sm"
          className="min-h-11"
        >
          Ver CRM
        </ButtonLink>
      }
    >
      <GalleryManager />
    </AdminShell>
  );
}

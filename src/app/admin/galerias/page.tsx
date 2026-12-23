import type { Metadata } from "next";
import { Suspense } from "react";
import { AdminShell } from "@/presentation/components/admin/shell/admin-shell";
import { GalleryManager } from "@/presentation/components/admin/gallery/gallery-manager";
import { requireAdminSession } from "@/presentation/http/admin-page-auth";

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
  await requireAdminSession();

  return (
    <AdminShell
      title="Gestão de Galerias & Upload"
      subtitle="Crie galerias, configure o upsell e envie fotos em lote."
    >
      <GalleryManager />
    </AdminShell>
  );
}

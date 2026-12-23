import type { Metadata } from "next";
import { Suspense } from "react";
import { AdminShell } from "@/presentation/components/admin/shell/admin-shell";
import { SiteContentManager } from "@/presentation/components/admin/content/site-content-manager";
import { requireAdminSession } from "@/presentation/http/admin-page-auth";

export const metadata: Metadata = {
  title: "Sobre e Hero",
  robots: { index: false, follow: false },
};

export default function AdminSiteContentPage() {
  return (
    <Suspense fallback={null}>
      <AuthenticatedSiteContent />
    </Suspense>
  );
}

async function AuthenticatedSiteContent() {
  await requireAdminSession();

  return (
    <AdminShell
      title="Sobre e Hero"
      subtitle="Edite a imagem e os textos do topo e da seção Sobre da vitrine pública."
    >
      <SiteContentManager />
    </AdminShell>
  );
}

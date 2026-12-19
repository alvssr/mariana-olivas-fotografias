import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AdminShell } from "@/presentation/components/admin/admin-shell";
import { SiteContentManager } from "@/presentation/components/admin/site-content-manager";
import { ADMIN_SESSION_COOKIE } from "@/presentation/http/admin-session";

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
  const cookieStore = await cookies();
  const token = cookieStore.get(ADMIN_SESSION_COOKIE)?.value;
  if (!token) redirect("/admin/login");

  return (
    <AdminShell
      title="Sobre e Hero"
      subtitle="Edite a imagem e os textos do topo e da seção Sobre da vitrine pública."
    >
      <SiteContentManager />
    </AdminShell>
  );
}

import type { Metadata } from "next";
import { Suspense } from "react";
import { GetAdminSiteContentUseCase } from "@/application/use-cases/site-content";
import { getContainer } from "@/infrastructure/composition/container";
import { AdminProfileForm } from "@/presentation/components/admin/auth/admin-profile-form";
import { AdminShell } from "@/presentation/components/admin/shell/admin-shell";
import { requireAdminSession } from "@/presentation/http/admin-page-auth";

export const metadata: Metadata = {
  title: "Perfil do estúdio",
  robots: { index: false, follow: false },
};

export default function AdminProfilePage() {
  return <Suspense fallback={null}><AuthenticatedProfile /></Suspense>;
}

async function AuthenticatedProfile() {
  await requireAdminSession();
  const { studio } = await new GetAdminSiteContentUseCase(getContainer()).execute();
  return (
    <AdminShell title="Perfil" subtitle="Gerencie o contato público do estúdio e a senha de acesso ao painel.">
      <AdminProfileForm studio={studio} />
    </AdminShell>
  );
}

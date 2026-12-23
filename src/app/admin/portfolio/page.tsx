import type { Metadata } from "next";
import { Suspense } from "react";
import { AdminShell } from "@/presentation/components/admin/shell/admin-shell";
import { PortfolioManager } from "@/presentation/components/admin/content/portfolio-manager";
import { requireAdminSession } from "@/presentation/http/admin-page-auth";

export const metadata: Metadata = {
  title: "Portfólio",
  robots: { index: false, follow: false },
};

export default function AdminPortfolioPage() {
  return (
    <Suspense fallback={null}>
      <AuthenticatedPortfolio />
    </Suspense>
  );
}

async function AuthenticatedPortfolio() {
  await requireAdminSession();

  return (
    <AdminShell
      title="Portfólio"
      subtitle="Gerencie os ensaios exibidos na vitrine pública por categoria."
    >
      <PortfolioManager />
    </AdminShell>
  );
}

import type { Metadata } from "next";
import { Suspense } from "react";
import type { FinancialDashboard } from "@/application/dtos/admin";
import { GetFinancialDashboardUseCase } from "@/application/use-cases";
import { getContainer } from "@/infrastructure/composition/container";
import { AdminLogoutButton } from "@/presentation/components/admin/auth/admin-logout-button";
import { FinancialDashboardView } from "@/presentation/components/admin/financial/financial-dashboard";
import { DashboardRefreshButton } from "@/presentation/components/admin/financial/dashboard-refresh-button";
import { Alert } from "@/presentation/components/ui/alert";
import { Card } from "@/presentation/components/ui/card";
import { requireAdminSession } from "@/presentation/http/admin-page-auth";

export const metadata: Metadata = {
  title: "Dashboard financeiro",
  robots: { index: false, follow: false },
};

async function loadDashboard(): Promise<FinancialDashboard | null> {
  try {
    const result = await new GetFinancialDashboardUseCase(getContainer()).execute({
      format: "json",
    });
    return result.format === "json" ? result.dashboard : null;
  } catch {
    return null;
  }
}

export default function AdminDashboardPage() {
  return (
    <Suspense fallback={null}>
      <AuthenticatedDashboard />
    </Suspense>
  );
}

async function AuthenticatedDashboard() {
  await requireAdminSession();
  const dashboard = await loadDashboard();

  if (!dashboard) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-5">
        <Card className="flex w-full max-w-lg flex-col gap-4 p-6">
          <Alert tone="error" title="Não foi possível carregar o dashboard">
            Tente novamente em instantes. Se o problema persistir, verifique a
            configuração do servidor.
          </Alert>
          <DashboardRefreshButton />
          <AdminLogoutButton />
        </Card>
      </div>
    );
  }

  return <FinancialDashboardView dashboard={dashboard} />;
}

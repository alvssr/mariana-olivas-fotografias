import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import type { FinancialDashboard } from "@/application/dtos/admin";
import { AdminLogoutButton } from "@/presentation/components/admin/admin-logout-button";
import { FinancialDashboardView } from "@/presentation/components/admin/financial-dashboard";
import { Alert } from "@/presentation/components/ui/alert";
import { Card } from "@/presentation/components/ui/card";
import { ADMIN_SESSION_COOKIE } from "@/presentation/http/admin-session";

export const metadata: Metadata = {
  title: "Dashboard financeiro",
  robots: { index: false, follow: false },
};

async function loadDashboard(token: string): Promise<FinancialDashboard | null> {
  const headerStore = await headers();
  const host = headerStore.get("host");
  if (!host) return null;

  const forwardedProto = headerStore.get("x-forwarded-proto");
  const protocol =
    forwardedProto ??
    (process.env.NODE_ENV === "production" ? "https" : "http");

  const response = await fetch(`${protocol}://${host}/api/admin/dashboard`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
  });

  if (response.status === 401) return null;
  if (!response.ok) throw new Error(`dashboard:${response.status}`);
  return (await response.json()) as FinancialDashboard;
}

export default function AdminDashboardPage() {
  return (
    <Suspense fallback={null}>
      <AuthenticatedDashboard />
    </Suspense>
  );
}

async function AuthenticatedDashboard() {
  const cookieStore = await cookies();
  const token = cookieStore.get(ADMIN_SESSION_COOKIE)?.value;
  if (!token) redirect("/admin/login");

  let dashboard: FinancialDashboard | null = null;
  let failed = false;
  try {
    dashboard = await loadDashboard(token);
  } catch {
    failed = true;
  }

  if (!dashboard) {
    if (!failed) redirect("/admin/login");
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-5">
        <Card className="flex w-full max-w-lg flex-col gap-4 p-6">
          <Alert tone="error" title="Não foi possível carregar o dashboard">
            Tente novamente em instantes. Se o problema persistir, verifique a
            configuração do servidor.
          </Alert>
          <AdminLogoutButton />
        </Card>
      </div>
    );
  }

  return <FinancialDashboardView dashboard={dashboard} />;
}

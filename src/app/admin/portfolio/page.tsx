import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AdminShell } from "@/presentation/components/admin/admin-shell";
import { PortfolioManager } from "@/presentation/components/admin/portfolio-manager";
import { ADMIN_SESSION_COOKIE } from "@/presentation/http/admin-session";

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
  const cookieStore = await cookies();
  const token = cookieStore.get(ADMIN_SESSION_COOKIE)?.value;
  if (!token) redirect("/admin/login");

  return (
    <AdminShell
      title="Portfólio"
      subtitle="Gerencie os ensaios exibidos na vitrine pública por categoria."
    >
      <PortfolioManager />
    </AdminShell>
  );
}

import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AdminShell } from "@/presentation/components/admin/admin-shell";
import { CrmKanban } from "@/presentation/components/admin/crm-kanban";
import { ButtonLink } from "@/presentation/components/ui/button";
import { ADMIN_SESSION_COOKIE } from "@/presentation/http/admin-session";

export const metadata: Metadata = {
  title: "CRM de Orçamentos",
  robots: { index: false, follow: false },
};

export default function AdminCrmPage() {
  return (
    <Suspense fallback={null}>
      <AuthenticatedCrm />
    </Suspense>
  );
}

async function AuthenticatedCrm() {
  const cookieStore = await cookies();
  const token = cookieStore.get(ADMIN_SESSION_COOKIE)?.value;
  if (!token) redirect("/admin/login");

  return (
    <AdminShell
      title="CRM de Orçamentos"
      subtitle="Movimente os leads pelo funil de captação e propostas."
      actions={
        <>
          <ButtonLink
            href="/admin/galerias"
            variant="secondary"
            size="sm"
            className="min-h-11"
          >
            Upload de Galeria
          </ButtonLink>
          <ButtonLink href="/orcamento" size="sm" className="min-h-11">
            Novo Lead
          </ButtonLink>
        </>
      }
    >
      <CrmKanban />
    </AdminShell>
  );
}

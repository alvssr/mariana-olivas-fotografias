import type { Metadata } from "next";
import { Suspense } from "react";
import { AdminShell } from "@/presentation/components/admin/shell/admin-shell";
import { CrmKanban } from "@/presentation/components/admin/crm/crm-kanban";
import { ButtonLink } from "@/presentation/components/ui/button";
import { requireAdminSession } from "@/presentation/http/admin-page-auth";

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
  await requireAdminSession();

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

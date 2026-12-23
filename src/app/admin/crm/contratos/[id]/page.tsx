import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { idSchema } from "@/application/dtos/common";
import { NotFoundError } from "@/application/errors/application-error";
import { ProposalContractUseCase } from "@/application/use-cases/proposals/proposal-contract.use-case";
import { BusinessRuleError } from "@/domain/errors/domain-error";
import { getContainer } from "@/infrastructure/composition/container";
import { ProposalContractEditor } from "@/presentation/components/admin/crm/proposal-contract-editor";
import { requireAdminSession } from "@/presentation/http/admin-page-auth";

export const metadata: Metadata = {
  title: "Contrato de prestação de serviços",
  robots: { index: false, follow: false },
};

export default function ContractPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={null}>
      <AuthenticatedContract params={params} />
    </Suspense>
  );
}

async function AuthenticatedContract({ params }: { params: Promise<{ id: string }> }) {
  await requireAdminSession();
  const { id } = await params;
  const parsed = idSchema.safeParse(id);
  if (!parsed.success) notFound();
  const contract = await new ProposalContractUseCase(getContainer()).get(parsed.data).catch((error: unknown) => {
    if (error instanceof NotFoundError || error instanceof BusinessRuleError) notFound();
    throw error;
  });
  return <ProposalContractEditor key={id} contract={contract} />;
}

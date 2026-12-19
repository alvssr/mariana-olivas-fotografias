import { redirect } from "next/navigation";
import { Suspense } from "react";

type LegacyProposalProps = { params: Promise<{ id: string }> };

async function RedirectToProposal({ params }: LegacyProposalProps) {
  const { id } = await params;
  return redirect(`/proposta?codigo=${encodeURIComponent(id)}`);
}

/**
 * Compatibilidade com links antigos enviados pelo estúdio. A jornada pública
 * agora começa em /proposta e consulta o código na própria rota.
 */
export default function LegacyPropostaPage({ params }: LegacyProposalProps) {
  return (
    <Suspense fallback={<p role="status" className="p-5 font-body text-body-md text-on-surface-muted">Abrindo proposta…</p>}>
      <RedirectToProposal params={params} />
    </Suspense>
  );
}

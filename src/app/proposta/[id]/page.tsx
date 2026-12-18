import { redirect } from "next/navigation";

/**
 * Compatibilidade com links antigos enviados pelo estúdio. A jornada pública
 * agora começa em /proposta e consulta o código na própria rota.
 */
export default async function LegacyPropostaPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  redirect(`/proposta?codigo=${encodeURIComponent(id)}`);
}

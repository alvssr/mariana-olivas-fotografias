"use client";

import { useState, type FormEvent } from "react";
import { CONTRACT_CLAUSES_LIMIT } from "@/application/dtos/proposals";
import type { ProposalContract } from "@/application/use-cases/proposals/proposal-contract.use-case";
import { Alert } from "../../ui/alert";
import { Button, ButtonLink } from "../../ui/button";
import { Textarea } from "../../ui/textarea";
import { formatCents, formatEventDate } from "./proposal-format";
import { buildProposalWhatsAppUrl } from "./proposal-sharing";

export function ProposalContractEditor({ contract }: { contract: ProposalContract }) {
  const [savedClauses, setSavedClauses] = useState(contract.clauses);
  const [clauses, setClauses] = useState(contract.clauses);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<"saved" | "error" | null>(null);
  const dirty = clauses !== savedClauses;
  const delivery = contract.finalDeliveryBusinessDays != null
    ? `${contract.finalDeliveryBusinessDays} dias úteis`
    : contract.deadlineDays > 0 ? `${contract.deadlineDays} dias` : null;
  const fields = [
    ["Protocolo", contract.protocol],
    ["Proposta", contract.publicCode],
    ["Contratante", contract.clientName],
    ["Contratada", "Mariana Olivas Fotografias"],
    ["Tipo de evento", contract.eventType],
    ["Data do evento", `${formatEventDate(contract.eventDate)}${contract.eventTime ? ` às ${contract.eventTime}` : ""}`],
    ["Local", contract.location],
    ["Pacote", contract.packageTitle],
    ["Itens do pacote", contract.packageItems.join("\n")],
    ["Observações do pacote", contract.scopeNotes],
    ["Fora do escopo", contract.excludedScope],
    ["Prévia", contract.previewBusinessDays != null ? `${contract.previewBusinessDays} dias úteis` : null],
    ["Entrega final", delivery],
    ["Álbum vinculado", contract.albumTitle],
    ["Valor total", formatCents(contract.totalCents)],
    ["Sinal previsto", formatCents(contract.depositCents)],
    ["Saldo após o sinal", formatCents(contract.balanceCents)],
    ["Condição de pagamento", contract.paymentCondition],
    ["Pagamento e parcelamento", contract.paymentTerms],
    ["Condições do saldo", contract.balanceTerms],
  ];

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!dirty || saving || !clauses.trim()) return;
    setSaving(true);
    setNotice(null);
    try {
      const response = await fetch(`/api/admin/proposals/${encodeURIComponent(contract.proposalId)}/contract`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clauses }),
      });
      if (!response.ok) throw new Error("Contract save failed");
      const saved: { clauses: string } = await response.json();
      setSavedClauses(saved.clauses);
      setClauses(saved.clauses);
      setNotice("saved");
    } catch {
      setNotice("error");
    } finally {
      setSaving(false);
    }
  }

  // shortcut: the browser saves the print layout as PDF; add server export if a print-independent file download is needed.
  function printContract() {
    window.print();
  }

  return (
    <main className="mx-auto max-w-3xl space-y-5 p-5 md:p-8 print:max-w-none print:space-y-0 print:bg-white print:p-0 print:text-black">
      <div className="print:hidden">
        <ButtonLink href="/admin/crm" variant="ghost" size="sm" className="min-h-11">
          Voltar ao CRM
        </ButtonLink>
      </div>
      <article className="space-y-5 rounded-sm border border-border bg-surface p-5 md:p-8 print:border-0 print:bg-white print:p-0">
        <h1 className="font-title text-title-lg">Contrato de prestação de serviços fotográficos</h1>
        <dl className="grid gap-x-5 gap-y-3 border-y border-border py-4 text-body-sm sm:grid-cols-2 print:grid-cols-2">
          {fields.map(([label, value]) => value ? (
            <div key={label} className="min-w-0 break-inside-avoid">
              <dt className="font-semibold">{label}</dt>
              <dd className="whitespace-pre-wrap break-words tabular-nums">{value}</dd>
            </div>
          ) : null)}
        </dl>
        <form onSubmit={save} className="space-y-4 print:hidden">
          <Textarea
            name="clauses"
            label="Cláusulas do contrato"
            rows={12}
            maxLength={CONTRACT_CLAUSES_LIMIT}
            required
            disabled={saving}
            value={clauses}
            onChange={(event) => {
              setClauses(event.target.value);
              setNotice(null);
            }}
          />
          {notice === "error" ? <Alert tone="error">Não foi possível salvar as cláusulas. Tente novamente.</Alert> : null}
          {notice === "saved" ? <p role="status">Cláusulas salvas.</p> : null}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={!dirty || !clauses.trim()} loading={saving}>
              Salvar cláusulas
            </Button>
            <Button variant="secondary" onClick={printContract} disabled={dirty || saving}>
              Gerar / Baixar PDF
            </Button>
            {contract.clientPhone ? (
              <ButtonLink
                href={buildProposalWhatsAppUrl(
                  contract.clientPhone,
                  `Olá, ${contract.clientName}! Segue o contrato da proposta ${contract.publicCode} da Mariana Olivas Fotografias. Fico à disposição para combinarmos os próximos passos.`,
                )}
                target="_blank"
                rel="noopener noreferrer"
                variant="secondary"
              >
                Compartilhar via WhatsApp
              </ButtonLink>
            ) : null}
          </div>
          <p className="text-body-sm text-on-surface-muted">
            {dirty ? "Salve as alterações antes de gerar o PDF. " : ""}
            Selecione “Salvar como PDF” na janela de impressão, assine no Gov.br
            {contract.clientPhone ? " e anexe o PDF assinado à conversa no WhatsApp." : "."}
          </p>
        </form>
        <section className="hidden space-y-2 print:block">
          <h2 className="break-after-avoid font-title text-title-md">Cláusulas do contrato</h2>
          <p className="whitespace-pre-wrap break-words text-body-sm">{savedClauses}</p>
          <div className="break-inside-avoid space-y-3 pt-6 text-body-sm">
            <p>Assinatura da contratada: Mariana Olivas Fotografias</p>
            <p>Assinatura do(a) contratante: {contract.clientName}</p>
          </div>
        </section>
      </article>
    </main>
  );
}

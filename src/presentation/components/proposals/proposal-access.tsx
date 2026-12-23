"use client";

import { useState } from "react";
import type { GetProposalOutput } from "@/application/dtos/proposals";
import { ButtonLink } from "../ui/button";
import { ProposalLookup } from "./proposal-lookup";
import { ProposalView } from "./proposal-view";

interface ProposalAccessProps {
  initialCode?: string;
}

/** Unifica consulta por código/PIN e a proposta aberta sem expor o PIN na URL. */
export function ProposalAccess({ initialCode }: ProposalAccessProps) {
  const [access, setAccess] = useState<{
    proposal: GetProposalOutput;
    pin: string;
  } | null>(null);

  if (access) {
    return (
      <ProposalView
        proposalId={access.proposal.id}
        initialPin={access.pin}
        initialProposal={access.proposal}
      />
    );
  }

  return (
    <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
      <div className="lg:col-span-7">
        <ProposalLookup
          initialCode={initialCode}
          onUnlocked={(proposal, pin) => setAccess({ proposal, pin })}
        />
      </div>
      <div className="flex flex-col items-start gap-3 lg:col-span-5">
        <h2 className="font-headline text-headline-sm text-on-surface">
          Solicitar proposta
        </h2>
        <p className="font-body text-body-md text-on-surface-muted">
          Conte sobre seu ensaio ou evento para receber uma proposta
          personalizada.
        </p>
        <ButtonLink href="/orcamento" className="self-start">
          Solicitar proposta
        </ButtonLink>
      </div>
    </div>
  );
}

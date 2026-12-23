"use client";

/**
 * Estado e orquestração do CRM Kanban.
 *
 * Responsabilidades: carga inicial/atualização, filtros de busca, cópia de
 * protocolo/código/PIN, PIN em memória durante o modal, transições de status
 * e abertura automática do modal de proposta ao mover para `Proposta Enviada`.
 *
 * Invariante: mover para `PROPOSAL_SENT` só atualiza o card localmente depois
 * da resposta confirmada do envio; abrir/fechar o modal não altera a coluna.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { AdminQuoteRequest, CrmPrivateAlbum } from "@/application/dtos/admin";
import type {
  AdminProposal,
  CrmProposalMetrics,
  ListAdminProposalsOutput,
} from "@/application/dtos/proposals";
import { getPreviousQuoteStatus, QuoteRequestStatus } from "@/domain/enums/quote-request-status";
import { readApiErrorMessage } from "@/presentation/http/admin-client";
import {
  fetchCrmResponses,
  parseProposalsResponse,
  parseQuoteStatusUpdate,
  parseQuotesResponse,
  requestQuoteStatusUpdate,
} from "./crm-kanban-api";
import {
  countActiveLeads,
  groupQuotesByStatus,
  matchesLeadQuery,
  normalizeLeadQuery,
} from "./crm-kanban-helpers";
import { shouldOpenProposalModalOnMove } from "./proposal-prep";
import type { ProposalAccess } from "./use-proposal-prep-modal";
import {
  parseSentProposal,
  sendProposalRequest,
} from "./proposals-admin-api";

const LOGIN_PATH = "/admin/login";
const COPY_FEEDBACK_MS = 2_000;

const ERR_LOAD_QUOTES =
  "Não foi possível carregar as solicitações de orçamento.";
const ERR_LOAD_PROPOSAL_METRICS =
  "Não foi possível carregar as métricas de propostas.";
const ERR_LOAD_CRM = "Falha ao carregar o CRM.";
const ERR_MOVE_QUOTE = "Não foi possível movimentar a solicitação.";
const ERR_MOVE_CONNECTION =
  "Falha de conexão ao movimentar a solicitação.";
const ERR_REGENERATE_PIN =
  "Não foi possível gerar um novo PIN da proposta.";
const ERR_REGENERATE_PIN_CONNECTION =
  "Falha ao gerar um novo PIN da proposta.";

export interface UseCrmKanbanResult {
  quotes: AdminQuoteRequest[];
  privateAlbums: CrmPrivateAlbum[];
  loading: boolean;
  error: string | null;
  searchQuery: string;
  displayQuery: string;
  filteredQuotes: AdminQuoteRequest[];
  grouped: Map<QuoteRequestStatus, AdminQuoteRequest[]>;
  activeCount: number;
  metrics: CrmProposalMetrics | null;
  busyId: string | null;
  copiedKey: string | null;
  proposalPins: Record<string, string>;
  hiddenPins: Record<string, boolean>;
  regeneratingPinId: string | null;
  proposalModalQuote: AdminQuoteRequest | null;
  modalProposal: AdminProposal | null;
  proposalsById: Map<string, AdminProposal>;
  setSearchQuery: (value: string) => void;
  clearSearch: () => void;
  refresh: () => void;
  copyText: (key: string, value: string) => Promise<void>;
  handleProposalAccess: (access: ProposalAccess) => void;
  setPinVisibility: (proposalId: string, hidden: boolean) => void;
  regeneratePin: (proposal: AdminProposal) => Promise<void>;
  openProposalModal: (
    quote: AdminQuoteRequest,
    moveTarget?: QuoteRequestStatus | null,
  ) => void;
  closeProposalModal: () => void;
  handleProposalSaved: () => Promise<void>;
  handleProposalSent: () => Promise<void>;
  moveQuote: (
    quote: AdminQuoteRequest,
    status: QuoteRequestStatus,
  ) => Promise<void>;
}

/** Hook central do Kanban: estado, filtros, transições e modal automático. */
export function useCrmKanban(): UseCrmKanbanResult {
  const router = useRouter();
  const [quotes, setQuotes] = useState<AdminQuoteRequest[]>([]);
  const [privateAlbums, setPrivateAlbums] = useState<CrmPrivateAlbum[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [proposalData, setProposalData] =
    useState<ListAdminProposalsOutput | null>(null);
  const [proposalModalQuote, setProposalModalQuote] =
    useState<AdminQuoteRequest | null>(null);
  const [pendingMoveStatus, setPendingMoveStatus] =
    useState<QuoteRequestStatus | null>(null);
  const [searchQuery, setSearchQueryState] = useState("");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [proposalPins, setProposalPins] = useState<Record<string, string>>({});
  const [hiddenPins, setHiddenPins] = useState<Record<string, boolean>>({});
  const [regeneratingPinId, setRegeneratingPinId] = useState<string | null>(
    null,
  );
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    },
    [],
  );

  const loadQuotes = useCallback(
    (signal?: AbortSignal) =>
      fetchCrmResponses(signal)
        .then(async ([response, proposalsResponse]) => {
          if (signal?.aborted) return;
          if (response.status === 401 || proposalsResponse.status === 401) {
            router.replace(LOGIN_PATH);
            router.refresh();
            return;
          }
          if (!response.ok) {
            setError(await readApiErrorMessage(response, ERR_LOAD_QUOTES));
            return;
          }
          const payload = await parseQuotesResponse(response);
          if (signal?.aborted) return;
          setQuotes(payload.items);
          setPrivateAlbums(payload.privateAlbums);
          if (!proposalsResponse.ok) {
            setProposalData(null);
            setError(
              await readApiErrorMessage(
                proposalsResponse,
                ERR_LOAD_PROPOSAL_METRICS,
              ),
            );
            return;
          }
          const proposals = await parseProposalsResponse(proposalsResponse);
          if (!signal?.aborted) setProposalData(proposals);
        })
        .catch(() => {
          if (signal?.aborted) return;
          setProposalData(null);
          setError(ERR_LOAD_CRM);
        })
        .finally(() => {
          if (!signal?.aborted) setLoading(false);
        }),
    [router],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadQuotes(controller.signal);
    return () => controller.abort();
  }, [loadQuotes]);

  const proposalsById = useMemo(
    () =>
      new Map(
        proposalData?.items.map((proposal) => [proposal.id, proposal]) ?? [],
      ),
    [proposalData],
  );

  const displayQuery = normalizeLeadQuery(searchQuery);

  const filteredQuotes = useMemo(
    () => quotes.filter((quote) => matchesLeadQuery(quote, searchQuery)),
    [quotes, searchQuery],
  );

  const grouped = useMemo(
    () => groupQuotesByStatus(filteredQuotes),
    [filteredQuotes],
  );

  const activeCount = useMemo(() => countActiveLeads(quotes), [quotes]);

  const setSearchQuery = useCallback((value: string) => {
    setSearchQueryState(value);
  }, []);

  const clearSearch = useCallback(() => {
    setSearchQueryState("");
  }, []);

  const refresh = useCallback(() => {
    setLoading(true);
    setError(null);
    void loadQuotes();
  }, [loadQuotes]);

  const copyText = useCallback(async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => {
        setCopiedKey((current) => (current === key ? null : current));
      }, COPY_FEEDBACK_MS);
    } catch {
      setCopiedKey(null);
    }
  }, []);

  const handleProposalAccess = useCallback((access: ProposalAccess) => {
    setProposalPins((current) => ({
      ...current,
      [access.proposalId]: access.pin,
    }));
    setHiddenPins((current) => ({
      ...current,
      [access.proposalId]: false,
    }));
  }, []);

  const setPinVisibility = useCallback(
    (proposalId: string, hidden: boolean) => {
      setHiddenPins((current) => ({ ...current, [proposalId]: hidden }));
    },
    [],
  );

  const regeneratePin = useCallback(
    async (proposal: AdminProposal) => {
      if (regeneratingPinId) return;
      setRegeneratingPinId(proposal.id);
      setError(null);
      try {
        const response = await sendProposalRequest(proposal.id, true);
        if (response.status === 401) {
          router.replace(LOGIN_PATH);
          return;
        }
        if (!response.ok) {
          setError(await readApiErrorMessage(response, ERR_REGENERATE_PIN));
          return;
        }
        const issued = await parseSentProposal(response);
        if (!issued.pin) {
          setError(ERR_REGENERATE_PIN);
          return;
        }
        handleProposalAccess({
          proposalId: proposal.id,
          publicCode: proposal.publicCode,
          pin: issued.pin,
        });
      } catch {
        setError(ERR_REGENERATE_PIN_CONNECTION);
      } finally {
        setRegeneratingPinId(null);
      }
    },
    [handleProposalAccess, regeneratingPinId, router],
  );

  const openProposalModal = useCallback(
    (
      quote: AdminQuoteRequest,
      moveTarget: QuoteRequestStatus | null = null,
    ) => {
      setPendingMoveStatus(moveTarget);
      setProposalModalQuote(quote);
    },
    [],
  );

  const closeProposalModal = useCallback(() => {
    // Fechar/cancelar o modal nunca deve alterar a coluna original do lead.
    setProposalModalQuote(null);
    setPendingMoveStatus(null);
    setProposalPins({});
    setHiddenPins({});
  }, []);

  const handleProposalSaved = useCallback(async () => {
    await loadQuotes();
  }, [loadQuotes]);

  const handleProposalSent = useCallback(async () => {
    const sentQuoteId = proposalModalQuote?.id;
    const targetStatus = pendingMoveStatus ?? QuoteRequestStatus.PROPOSAL_SENT;
    setPendingMoveStatus(null);
    if (sentQuoteId) {
      // Transição local somente depois da resposta de sucesso do envio real.
      setQuotes((current) =>
        current.map((quote) =>
          quote.id === sentQuoteId
            ? { ...quote, status: targetStatus }
            : quote,
        ),
      );
    }
    await loadQuotes();
  }, [loadQuotes, pendingMoveStatus, proposalModalQuote]);

  const moveQuote = useCallback(
    async (quote: AdminQuoteRequest, status: QuoteRequestStatus) => {
      const proposal = proposalsById.get(quote.linkedProposalId ?? "");
      const isPreviousStep = getPreviousQuoteStatus(quote.status, proposal?.status) === status;
      if (
        !isPreviousStep &&
        shouldOpenProposalModalOnMove(
          status,
          proposal ? proposal.status : null,
        )
      ) {
        openProposalModal(quote, status);
        return;
      }
      const id = quote.id;
      setBusyId(id);
      setError(null);
      try {
        const response = await requestQuoteStatusUpdate(
          id, status, isPreviousStep ? quote.status : undefined,
        );
        if (response.status === 401) {
          router.replace(LOGIN_PATH);
          return;
        }
        if (!response.ok) {
          setError(await readApiErrorMessage(response, ERR_MOVE_QUOTE));
          return;
        }
        const updated = await parseQuoteStatusUpdate(response);
        setQuotes((current) =>
          current.map((item) =>
            item.id === updated.id
              ? { ...item, status: updated.status }
              : item,
          ),
        );
      } catch {
        setError(ERR_MOVE_CONNECTION);
      } finally {
        setBusyId(null);
      }
    },
    [openProposalModal, proposalsById, router],
  );

  const modalProposal: AdminProposal | null = proposalModalQuote
    ? proposalsById.get(proposalModalQuote.linkedProposalId ?? "") ?? null
    : null;

  return {
    quotes,
    privateAlbums,
    loading,
    error,
    searchQuery,
    displayQuery,
    filteredQuotes,
    grouped,
    activeCount,
    metrics: proposalData?.metrics ?? null,
    busyId,
    copiedKey,
    proposalPins,
    hiddenPins,
    regeneratingPinId,
    proposalModalQuote,
    modalProposal,
    proposalsById,
    setSearchQuery,
    clearSearch,
    refresh,
    copyText,
    handleProposalAccess,
    setPinVisibility,
    regeneratePin,
    openProposalModal,
    closeProposalModal,
    handleProposalSaved,
    handleProposalSent,
    moveQuote,
  };
}

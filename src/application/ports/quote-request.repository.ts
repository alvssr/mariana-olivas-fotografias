import type { QuoteRequest } from "@/domain/entities/quote-request";

/**
 * Contrato de persistência de solicitações de orçamento (Port — Clean
 * Architecture, Martin 2017). Implementado pela infraestrutura.
 */
export interface QuoteRequestRepository {
  findById(id: string, lock?: "for-update"): Promise<QuoteRequest | null>;
  findByEmail(email: string): Promise<QuoteRequest[]>;
  listAll(): Promise<QuoteRequest[]>;
  save(quoteRequest: QuoteRequest): Promise<void>;
  saveGalleryLink(quoteRequest: QuoteRequest): Promise<void>;
}

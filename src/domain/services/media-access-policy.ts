import { GalleryStatus } from "../enums/gallery-status";
import { GalleryType } from "../enums/gallery-type";
import { OrderStatus } from "../enums/order-status";
import { AccessDeniedError } from "../errors/domain-error";

export interface MediaAccessRequest {
  galleryType: GalleryType;
  galleryStatus: GalleryStatus;
  hasValidPin: boolean;
  includedInPackage: boolean;
  /** Para álbuns públicos, o vínculo é verificado no pedido do token apresentado. */
  photoBelongsToOrder: boolean;
  orderStatus?: OrderStatus | null;
  /** Disputa/chargeback ativo suspende novas emissões de originais. */
  orderDisputed?: boolean;
  /** O caso de uso já verificou a janela e o vínculo de uma entrega após o fechamento. */
  paidDeliveryOnly?: boolean;
}

export interface MediaAccessDecision {
  allowed: boolean;
  reason: string;
}

/**
 * Política de acesso aos originais. Nega por padrão e exige, cumulativamente,
 * galeria liberada + direito do pacote ou vínculo com pedido pago + PIN válido em galeria
 * privada. Implementa least privilege / complete mediation e mitiga IDOR
 * (Saltzer & Schroeder, 1975; OWASP API1).
 */
export class MediaAccessPolicy {
  static evaluate(request: MediaAccessRequest): MediaAccessDecision {
    if (request.galleryStatus !== GalleryStatus.DELIVERED && !request.paidDeliveryOnly) {
      return {
        allowed: false,
        reason: "Galeria ainda não foi liberada para entrega.",
      };
    }

    if (request.galleryType === GalleryType.PRIVATE && !request.hasValidPin) {
      return { allowed: false, reason: "PIN da galeria inválido." };
    }

    if (request.orderDisputed) {
      return {
        allowed: false,
        reason: "Pagamento em disputa; download de originais suspenso.",
      };
    }

    const orderIsPaid =
      request.orderStatus === OrderStatus.PAID ||
      request.orderStatus === OrderStatus.DELIVERED;

    if (request.galleryType === GalleryType.PRIVATE && request.includedInPackage && !request.paidDeliveryOnly) {
      return { allowed: true, reason: "Foto inclusa no pacote." };
    }

    if (request.photoBelongsToOrder && orderIsPaid) {
      return { allowed: true, reason: "Foto pertencente a pedido pago." };
    }

    return {
      allowed: false,
      reason: "Foto original não foi adquirida.",
    };
  }

  static canAccess(request: MediaAccessRequest): boolean {
    return MediaAccessPolicy.evaluate(request).allowed;
  }

  static assertCanAccess(request: MediaAccessRequest): void {
    const decision = MediaAccessPolicy.evaluate(request);
    if (!decision.allowed) {
      throw new AccessDeniedError(decision.reason);
    }
  }
}

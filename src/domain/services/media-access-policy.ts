import { GalleryStatus } from "../enums/gallery-status";
import { GalleryType } from "../enums/gallery-type";
import { OrderStatus } from "../enums/order-status";
import { AccessDeniedError } from "../errors/domain-error";

export interface MediaAccessRequest {
  galleryType: GalleryType;
  galleryStatus: GalleryStatus;
  hasValidPin: boolean;
  photoIsPaid: boolean;
  photoBelongsToOrder: boolean;
  orderStatus?: OrderStatus | null;
}

export interface MediaAccessDecision {
  allowed: boolean;
  reason: string;
}

/**
 * Política de acesso aos originais. Nega por padrão e exige, cumulativamente,
 * galeria liberada + vínculo pago (ou foto paga) + PIN válido em galeria
 * privada. Implementa least privilege / complete mediation e mitiga IDOR
 * (Saltzer & Schroeder, 1975; OWASP API1).
 */
export class MediaAccessPolicy {
  static evaluate(request: MediaAccessRequest): MediaAccessDecision {
    if (request.galleryStatus !== GalleryStatus.DELIVERED) {
      return {
        allowed: false,
        reason: "Galeria ainda não foi liberada para entrega.",
      };
    }

    if (request.galleryType === GalleryType.PRIVATE && !request.hasValidPin) {
      return { allowed: false, reason: "PIN da galeria inválido." };
    }

    const orderIsPaid =
      request.orderStatus === OrderStatus.PAID ||
      request.orderStatus === OrderStatus.DELIVERED;

    if (request.photoIsPaid) {
      return { allowed: true, reason: "Foto adquirida." };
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

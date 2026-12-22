/** Envia a recuperação somente ao endereço já associado ao pedido. */
export type SendOrderRecoveryMail = (input: {
  email: string;
  downloadToken: string;
  orderId: string;
  resend: boolean;
  delivery?: boolean;
}) => Promise<void>;

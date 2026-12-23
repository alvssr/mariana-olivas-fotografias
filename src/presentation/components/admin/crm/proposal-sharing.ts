/**
 * Funções puras de compartilhamento da proposta comercial.
 * Centralizam link público, mensagem pronta e URL do WhatsApp, sem UI.
 */

const WHATSAPP_BASE_URL = "https://wa.me/";
const BRAZIL_COUNTRY_CODE = "55";

/** Monta o caminho interno de acompanhamento pelo código público. */
export function buildProposalPublicPath(publicCode: string): string {
  return `/proposta?codigo=${encodeURIComponent(publicCode)}`;
}

/** Monta a URL absoluta de acompanhamento da proposta. */
export function buildProposalPublicUrl(
  publicCode: string,
  origin: string,
): string {
  return `${origin.replace(/\/+$/, "")}${buildProposalPublicPath(publicCode)}`;
}

/** Monta a mensagem pronta com nome, código, link e PIN para envio manual. */
export function buildProposalShareMessage(input: {
  clientName: string;
  publicCode: string;
  link: string;
  pin: string;
}): string {
  return [
    `Olá, ${input.clientName}! Sua proposta comercial da Mariana Olivas Fotografias está pronta.`,
    "",
    `Código da proposta: ${input.publicCode}`,
    `Link de acompanhamento: ${input.link}`,
    `PIN de acesso: ${input.pin}`,
    "",
    "Acesse o link, informe o PIN e poderá aprovar, solicitar ajustes ou recusar a proposta.",
  ].join("\n");
}

/**
 * Builds the WhatsApp URL with the Brazilian country code and, when present,
 * the encoded prefilled message. Without a message it returns the plain link.
 */
export function buildProposalWhatsAppUrl(
  phone: string,
  message?: string,
): string {
  const digits = phone.replace(/\D/g, "");
  const withCountry =
    digits.length >= 12 && digits.startsWith(BRAZIL_COUNTRY_CODE)
      ? digits
      : `${BRAZIL_COUNTRY_CODE}${digits}`;
  const query = message ? `?text=${encodeURIComponent(message)}` : "";
  return `${WHATSAPP_BASE_URL}${withCountry}${query}`;
}

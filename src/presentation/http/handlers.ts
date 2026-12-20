/**
 * Ponto de entrada HTTP compatível com as rotas Next.js (App Router). Cada
 * domínio vive em seu próprio módulo; este arquivo mantém os re-exports
 * públicos para preservar os contratos das rotas e dos testes existentes.
 */
export {
  listQuotes,
  monthlyAvailability,
  quote,
  status,
} from "./quotes-handlers";

export {
  accept,
  adminProposals,
  counterProposal,
  declineProposal,
  proposal,
  proposalDetails,
  sendProposal,
  updateProposal,
} from "./proposals-handlers";

export {
  adminGalleries,
  adminGalleryMedia,
  anonymize,
  checkout,
  createGallery,
  deleteAdminGallery,
  deleteAdminGalleryMedia,
  derivatives,
  download,
  galleryDetails,
  photos,
  publicGalleries,
  purchase,
  unlock,
  updateGallery,
  updateGalleryStatus,
  uploads,
} from "./galleries-handlers";

export {
  adminPortfolio,
  adminPortfolioCollections,
  adminSiteContent,
  adminTestimonials,
  contentUploads,
  createPortfolioCollection,
  createPortfolioItem,
  createTestimonial,
  deletePortfolioCollection,
  deletePortfolioItem,
  deleteTestimonial,
  portfolio,
  portfolioCollections,
  publicSiteContent,
  publicTestimonials,
  updatePortfolioCollection,
  updatePortfolioItem,
  updateSiteContent,
  updateTestimonial,
} from "./site-content-handlers";

export { dashboard } from "./admin-dashboard-handlers";
export { webhook } from "./payments-handlers";

import type { Metadata } from "next";
import { Suspense } from "react";
import { AdminShell } from "@/presentation/components/admin/shell/admin-shell";
import { TestimonialManager } from "@/presentation/components/admin/content/testimonial-manager";
import { requireAdminSession } from "@/presentation/http/admin-page-auth";

export const metadata: Metadata = {
  title: "Depoimentos",
  robots: { index: false, follow: false },
};

export default function AdminTestimonialsPage() {
  return (
    <Suspense fallback={null}>
      <AuthenticatedTestimonials />
    </Suspense>
  );
}

async function AuthenticatedTestimonials() {
  await requireAdminSession();

  return (
    <AdminShell
      title="Depoimentos"
      subtitle="Cure os relatos de clientes exibidos com consentimento."
    >
      <TestimonialManager />
    </AdminShell>
  );
}

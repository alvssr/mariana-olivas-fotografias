import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AdminShell } from "@/presentation/components/admin/admin-shell";
import { TestimonialManager } from "@/presentation/components/admin/testimonial-manager";
import { ADMIN_SESSION_COOKIE } from "@/presentation/http/admin-session";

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
  const cookieStore = await cookies();
  const token = cookieStore.get(ADMIN_SESSION_COOKIE)?.value;
  if (!token) redirect("/admin/login");

  return (
    <AdminShell
      title="Depoimentos"
      subtitle="Cure os relatos de clientes exibidos com consentimento."
    >
      <TestimonialManager />
    </AdminShell>
  );
}

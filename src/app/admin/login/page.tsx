import type { Metadata } from "next";
import Link from "next/link";
import { AdminLoginForm } from "@/presentation/components/admin/auth/admin-login-form";

export const metadata: Metadata = {
  title: "Acesso administrativo",
  robots: { index: false, follow: false },
};

export default function AdminLoginPage() {
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <header className="border-b border-border bg-surface">
        <div className="mx-auto flex h-20 max-w-[1320px] items-center px-5 md:px-8 lg:px-12">
          <Link
            href="/"
            className="rounded-xs font-headline text-title-lg tracking-tight text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            Mariana Olivas Fotografias
          </Link>
        </div>
      </header>

      <main className="flex flex-1 items-center justify-center px-5 py-section-sm">
        <AdminLoginForm />
      </main>
    </div>
  );
}

import "@fortawesome/fontawesome-svg-core/styles.css";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Cormorant_Garamond, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";

const cormorant = Cormorant_Garamond({
  variable: "--font-cormorant",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  display: "swap",
});

const jakarta = Plus_Jakarta_Sans({
  variable: "--font-jakarta",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "Mariana Olivas Fotografias",
    template: "%s · Mariana Olivas Fotografias",
  },
  description:
    "Estúdio de fotografia editorial em São Paulo — casamentos intimistas, gestantes, famílias e retratos autorais. Portfólio, orçamento personalizado e galerias privadas.",
  openGraph: {
    title: "Mariana Olivas Fotografias",
    description:
      "Fotografia autoral para histórias que merecem permanecer em silêncio e luz.",
    locale: "pt_BR",
    type: "website",
  },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="pt-BR"
      className={`${cormorant.variable} ${jakarta.variable}`}
    >
      <body className="min-h-screen bg-background font-sans text-text-primary antialiased">
        {children}
      </body>
    </html>
  );
}

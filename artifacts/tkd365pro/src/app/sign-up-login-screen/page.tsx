import React, { Suspense } from "react";
import { Link } from "wouter";
import LoginForm from "./components/LoginForm";
import BrandPanel from "./components/BrandPanel";

export default function SignUpLoginPage() {
  return (
    <>
      {/* Skip to main content link for keyboard users */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:top-4 focus:left-4 focus:z-50 focus:px-4 focus:py-2 focus:bg-navy-900 focus:text-white focus:rounded-lg focus:text-sm focus:font-600 focus:shadow-lg"
      >
        Aller au contenu principal
      </a>
      <div className="min-h-screen flex flex-col lg:flex-row">
        <BrandPanel />
        <main id="main-content" className="flex-1 flex flex-col">
          <Suspense
            fallback={
              <div className="flex-1 flex items-center justify-center">
                <div className="w-8 h-8 border-2 border-primary-500 border-t-transparent rounded-full animate-spin" />
              </div>
            }
          >
            <LoginForm />
          </Suspense>
          <div className="px-4 py-4 text-center border-t border-slate-200">
            <Link href="/verify-documents" className="block text-sm font-semibold text-navy-900 underline mb-2">Portail public de vérification des documents</Link>
            <Link href="/verify-license" className="text-sm font-semibold text-navy-900 underline">Vérifier une licence sportive — accès libre</Link>
          </div>
        </main>
      </div>
    </>
  );
}


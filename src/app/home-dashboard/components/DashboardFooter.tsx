import React from 'react';
import AppLogo from '@/components/ui/AppLogo';
import Link from 'next/link';

export default function DashboardFooter() {
  return (
    <footer className="mt-12 border-t border-navy-200/60 bg-white">
      <div className="max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-8">
        <div className="flex flex-col md:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <AppLogo src="/assets/images/TKD365_Pro_logo-1782897140650.png" size={32} />
            <div>
              <span className="font-800 text-sm text-gradient-og">TKD365 pro</span>
              <p className="text-xs text-navy-400">Espace ré&servé: Fédération Ivoirienne de Taekwondo — Plateforme Officielle</p>
            </div>
          </div>
          <div className="flex items-center gap-6 text-xs text-navy-400">
            <Link href="#" className="hover:text-primary-600 transition-colors">Mentions légales</Link>
            <Link href="#" className="hover:text-primary-600 transition-colors">Confidentialité</Link>
            <Link href="#" className="hover:text-primary-600 transition-colors">Contact FITKD</Link>
            <Link href="/sign-up-login-screen" className="text-primary-600 font-600 hover:text-primary-700 transition-colors">Connexion</Link>
          </div>
          <p className="text-xs text-navy-300">© 2026 CSA sarl. Tous droits réservés.</p>
        </div>
      </div>
    </footer>
  );
}
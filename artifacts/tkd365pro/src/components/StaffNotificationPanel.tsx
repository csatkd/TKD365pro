'use client';
import React, { useState, useEffect, useRef, useCallback } from 'react';
import Link from '@/lib/next-compat/link';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { ClipboardList, FileText, XCircle, Bell, RefreshCw, ChevronRight, Clock } from 'lucide-react';
import Icon from '@/components/ui/AppIcon';


// ─── Types ────────────────────────────────────────────────────────────────────

interface StaffNotifCounts {
  newDocuments: number;
  pendingRegistrations: number;
  rejectionResponses: number;
}

interface StaffNotifItem {
  id: string;
  category: 'document' | 'pending' | 'rejection';
  label: string;
  sub: string;
  href: string;
  created_at: string;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'à l\'instant';
  if (mins < 60) return `il y a ${mins} min`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `il y a ${hrs}h`;
  return `il y a ${Math.floor(hrs / 24)} j`;
}

const CATEGORY_META = {
  document: {
    label: 'Documents uploadés',
    icon: FileText,
    color: 'text-blue-600',
    bg: 'bg-blue-50',
    badgeBg: 'bg-blue-500',
    border: 'border-blue-200',
    dot: 'bg-blue-500',
    href: '/staff-registration-review',
  },
  pending: {
    label: 'Inscriptions en attente',
    icon: ClipboardList,
    color: 'text-amber-600',
    bg: 'bg-amber-50',
    badgeBg: 'bg-amber-500',
    border: 'border-amber-200',
    dot: 'bg-amber-500',
    href: '/staff-registration-review',
  },
  rejection: {
    label: 'Réponses de rejet',
    icon: XCircle,
    color: 'text-red-600',
    bg: 'bg-red-50',
    badgeBg: 'bg-red-500',
    border: 'border-red-200',
    dot: 'bg-red-500',
    href: '/staff-registration-review',
  },
} as const;

// ─── Component ────────────────────────────────────────────────────────────────

export default function StaffNotificationPanel() {
  const { user, role } = useAuth();
  const [open, setOpen] = useState(false);
  const [counts, setCounts] = useState<StaffNotifCounts>({ newDocuments: 0, pendingRegistrations: 0, rejectionResponses: 0 });
  const [items, setItems] = useState<StaffNotifItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [pulse, setPulse] = useState(false);
  const [mounted, setMounted] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);

  const isStaff = role === 'federation' || role === 'ligue' || role === 'club';

  const fetchData = useCallback(async () => {
    if (!user || !isStaff) return;
    setLoading(true);
    try {
      const supabase = createClient();

      // Fetch athlete_competition_entries for staff review
      const { data: entries } = await supabase
        .from('athlete_competition_entries')
        .select('id, admin_approval_status, licence_url, medical_cert_url, payment_proof_url, rejection_reason, submitted_at, created_at')
        .order('created_at', { ascending: false })
        .limit(50);

      if (!entries) { setLoading(false); return; }

      const newDocs: StaffNotifItem[] = [];
      const pending: StaffNotifItem[] = [];
      const rejections: StaffNotifItem[] = [];

      entries.forEach((e: {
        id: string;
        admin_approval_status: string | null;
        licence_url: string | null;
        medical_cert_url: string | null;
        payment_proof_url: string | null;
        rejection_reason: string | null;
        submitted_at: string | null;
        created_at: string;
      }) => {
        const hasDoc = e.licence_url || e.medical_cert_url || e.payment_proof_url;
        const status = e.admin_approval_status || 'pending';
        const ts = e.submitted_at || e.created_at;

        if (hasDoc && status === 'pending') {
          newDocs.push({
            id: e.id,
            category: 'document',
            label: 'Nouveau document uploadé',
            sub: 'Licence / Certificat médical / Paiement',
            href: '/staff-registration-review',
            created_at: ts,
          });
        }

        if (status === 'pending') {
          pending.push({
            id: `p-${e.id}`,
            category: 'pending',
            label: 'Inscription en attente de validation',
            sub: 'Vérification éligibilité requise',
            href: '/staff-registration-review',
            created_at: ts,
          });
        }

        if (status === 'rejected' && e.rejection_reason) {
          rejections.push({
            id: `r-${e.id}`,
            category: 'rejection',
            label: 'Rejet — action requise',
            sub: e.rejection_reason.slice(0, 60) + (e.rejection_reason.length > 60 ? '…' : ''),
            href: '/staff-registration-review',
            created_at: ts,
          });
        }
      });

      setCounts({
        newDocuments: newDocs.length,
        pendingRegistrations: pending.length,
        rejectionResponses: rejections.length,
      });

      // Merge and sort by date, keep top 8
      const merged = [...newDocs, ...pending, ...rejections]
        .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
        .slice(0, 8);
      setItems(merged);
    } finally {
      setLoading(false);
    }
  }, [user, isStaff]);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!user || !isStaff) return;
    fetchData();

    const supabase = createClient();
    const channel = supabase
      .channel('staff-notif-panel')
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'athlete_competition_entries',
      }, () => {
        setPulse(true);
        setTimeout(() => setPulse(false), 2500);
        fetchData();
      })
      .subscribe();

    return () => { supabase.removeChannel(channel); };
  }, [user, isStaff, fetchData]);

  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  if (!mounted || !isStaff) return null;

  const totalBadge = counts.newDocuments + counts.pendingRegistrations + counts.rejectionResponses;

  return (
    <div className="relative" ref={panelRef}>
      {/* Trigger button */}
      <button
        onClick={() => setOpen(!open)}
        className={`relative flex h-10 items-center gap-2 px-2.5 rounded-xl text-sm font-500 transition-all duration-150 border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2 ${
          open
            ? 'bg-primary-50 text-primary-700 border-primary-200' :'text-navy-600 hover:text-primary-700 hover:bg-primary-50 border-transparent hover:border-primary-200'
        }`}
        aria-label="Panneau de notifications staff"
        aria-expanded={open}
      >
        <ClipboardList size={15} className={pulse ? 'text-primary-600 animate-pulse' : ''} />
        <span className="hidden sm:inline text-xs font-600">Revue</span>
        {totalBadge > 0 && (
          <span className="min-w-[18px] h-[18px] px-1 bg-primary-600 rounded-full text-white text-[10px] font-700 flex items-center justify-center leading-none">
            {totalBadge > 99 ? '99+' : totalBadge}
          </span>
        )}
        {pulse && (
          <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-green-400 animate-ping" />
        )}
      </button>

      {/* Panel dropdown */}
      {open && (
        <div className="absolute right-0 top-full mt-2 w-[340px] max-w-[calc(100vw-1.5rem)] bg-white rounded-2xl border border-navy-200 shadow-xl z-50 overflow-hidden animate-fade-in">
          {/* Header */}
          <div className="px-4 py-3 border-b border-navy-100 bg-gradient-to-r from-primary-50 to-white flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Bell size={14} className="text-primary-600" />
              <p className="text-sm font-700 text-navy-800">Notifications Staff</p>
              {pulse && (
                <span className="flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-green-100 text-green-700 text-[10px] font-600 border border-green-200">
                  <span className="w-1.5 h-1.5 rounded-full bg-green-500 inline-block animate-pulse" />
                  Live
                </span>
              )}
            </div>
            <button
              onClick={fetchData}
              disabled={loading}
              className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400 hover:text-navy-600 transition-colors"
              title="Actualiser"
            >
              <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
            </button>
          </div>

          {/* Category badges summary */}
          <div className="grid grid-cols-3 divide-x divide-navy-100 border-b border-navy-100">
            {(Object.entries(CATEGORY_META) as [keyof typeof CATEGORY_META, typeof CATEGORY_META[keyof typeof CATEGORY_META]][]).map(([key, meta]) => {
              const count = key === 'document' ? counts.newDocuments : key === 'pending' ? counts.pendingRegistrations : counts.rejectionResponses;
              const Icon = meta.icon;
              return (
                <Link
                  key={key}
                  href={meta.href}
                  onClick={() => setOpen(false)}
                  className={`flex flex-col items-center gap-1 py-3 px-2 hover:${meta.bg} transition-colors group`}
                >
                  <div className={`w-8 h-8 rounded-xl ${meta.bg} flex items-center justify-center border ${meta.border}`}>
                    <Icon size={14} className={meta.color} />
                  </div>
                  <span className={`text-lg font-800 leading-none ${count > 0 ? meta.color : 'text-navy-300'}`}>
                    {count}
                  </span>
                  <span className="text-[10px] text-navy-500 text-center leading-tight font-500 line-clamp-2">
                    {meta.label}
                  </span>
                </Link>
              );
            })}
          </div>

          {/* Items list */}
          {items.length === 0 ? (
            <div className="px-4 py-8 text-center">
              <ClipboardList size={28} className="text-navy-200 mx-auto mb-2" />
              <p className="text-sm font-600 text-navy-400">Aucune action requise</p>
              <p className="text-xs text-navy-300 mt-1">Toutes les inscriptions sont traitées</p>
            </div>
          ) : (
            <div className="divide-y divide-navy-50 max-h-[260px] overflow-y-auto">
              {items.map((item) => {
                const meta = CATEGORY_META[item.category];
                const Icon = meta.icon;
                return (
                  <Link
                    key={item.id}
                    href={item.href}
                    onClick={() => setOpen(false)}
                    className="flex items-start gap-3 px-4 py-3 hover:bg-navy-50 transition-colors group"
                  >
                    <div className={`w-7 h-7 rounded-lg ${meta.bg} flex items-center justify-center shrink-0 mt-0.5 border ${meta.border}`}>
                      <Icon size={12} className={meta.color} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-600 text-navy-700 truncate">{item.label}</p>
                      <p className="text-[11px] text-navy-500 mt-0.5 truncate">{item.sub}</p>
                      <div className="flex items-center gap-1 mt-1">
                        <Clock size={10} className="text-navy-300 shrink-0" />
                        <p className="text-[10px] text-navy-400" suppressHydrationWarning>{timeAgo(item.created_at)}</p>
                      </div>
                    </div>
                    <ChevronRight size={13} className="text-navy-300 group-hover:text-navy-500 shrink-0 mt-1 transition-colors" />
                  </Link>
                );
              })}
            </div>
          )}

          {/* Footer */}
          <div className="px-4 py-2.5 border-t border-navy-100 bg-navy-50/40">
            <Link
              href="/staff-registration-review"
              onClick={() => setOpen(false)}
              className="flex items-center justify-center gap-1.5 text-xs font-600 text-indigo-600 hover:text-indigo-700 transition-colors py-1"
            >
              Ouvrir le tableau de bord de revue
              <ChevronRight size={12} />
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}

'use client';
import React, { useState, useEffect, useRef, useCallback } from 'react';
import { X, Search, Trophy, Users, Building2, GitBranch, ArrowRight, Loader2 } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import Link from '@/lib/next-compat/link';
import Icon from '@/components/ui/AppIcon';


// ─── Types ────────────────────────────────────────────────────────────────────

interface SearchResult {
  id: string;
  label: string;
  sublabel?: string;
  href: string;
  category: 'competition' | 'athlete' | 'club' | 'bracket';
}

interface GlobalSearchModalProps {
  isOpen: boolean;
  onClose: () => void;
}

// ─── Category config ──────────────────────────────────────────────────────────

const CATEGORY_META: Record<SearchResult['category'], { label: string; icon: React.ElementType; color: string; bg: string }> = {
  competition: { label: 'Compétition', icon: Trophy, color: 'text-amber-600', bg: 'bg-amber-50' },
  athlete:     { label: 'Athlète',     icon: Users,    color: 'text-blue-600',  bg: 'bg-blue-50'  },
  club:        { label: 'Club',        icon: Building2, color: 'text-green-600', bg: 'bg-green-50' },
  bracket:     { label: 'Tableau',     icon: GitBranch, color: 'text-purple-600', bg: 'bg-purple-50' },
};

// ─── Component ────────────────────────────────────────────────────────────────

export default function GlobalSearchModal({ isOpen, onClose }: GlobalSearchModalProps) {
  const supabase = createClient();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Focus input when modal opens
  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setResults([]);
      setSearched(false);
      setTimeout(() => inputRef.current?.focus(), 80);
    }
  }, [isOpen]);

  // Close on Escape
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    if (isOpen) document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [isOpen, onClose]);

  const runSearch = useCallback(async (q: string) => {
    const trimmed = q.trim();
    if (!trimmed) {
      setResults([]);
      setSearched(false);
      setLoading(false);
      return;
    }

    setLoading(true);
    setSearched(true);

    const pattern = `%${trimmed}%`;

    const [compRes, athleteRes, clubRes, bracketRes] = await Promise.all([
      supabase
        .from('competitions')
        .select('id, name, location, status')
        .ilike('name', pattern)
        .limit(6),
      supabase
        .from('athletes')
        .select('id, name, club, belt, license_no')
        .ilike('name', pattern)
        .limit(6),
      supabase
        .from('clubs')
        .select('id, name, city, status')
        .ilike('name', pattern)
        .limit(6),
      supabase
        .from('bracket_approval_requests')
        .select('id, competition_name, category, status:approval_status')
        .ilike('competition_name', pattern)
        .limit(6),
    ]);

    const mapped: SearchResult[] = [];

    (compRes.data ?? []).forEach((c: { id: string; name: string; location?: string; status?: string }) => {
      mapped.push({
        id: `comp-${c.id}`,
        label: c.name,
        sublabel: [c.location, c.status].filter(Boolean).join(' · '),
        href: '/competitions',
        category: 'competition',
      });
    });

    (athleteRes.data ?? []).forEach((a: { id: string; name: string; club?: string; belt?: string; license_no?: string }) => {
      mapped.push({
        id: `ath-${a.id}`,
        label: a.name,
        sublabel: [a.club, a.belt, a.license_no].filter(Boolean).join(' · '),
        href: '/athlete-database',
        category: 'athlete',
      });
    });

    (clubRes.data ?? []).forEach((cl: { id: string; name: string; city?: string; status?: string }) => {
      mapped.push({
        id: `club-${cl.id}`,
        label: cl.name,
        sublabel: [cl.city, cl.status].filter(Boolean).join(' · '),
        href: '/clubs-directory',
        category: 'club',
      });
    });

    (bracketRes.data ?? []).forEach((b: { id: string; competition_name?: string; category?: string; status?: string }) => {
      mapped.push({
        id: `brk-${b.id}`,
        label: b.competition_name ?? `Tableau ${b.id.slice(0, 8)}`,
        sublabel: [b.category, b.status].filter(Boolean).join(' · '),
        href: '/bracket-approval-gate',
        category: 'bracket',
      });
    });

    setResults(mapped);
    setLoading(false);
  }, [supabase]);

  // Debounced search on query change
  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (!query.trim()) {
      setResults([]);
      setSearched(false);
      setLoading(false);
      return;
    }
    setLoading(true);
    debounceRef.current = setTimeout(() => runSearch(query), 320);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [query, runSearch]);

  if (!isOpen) return null;

  // Group results by category
  const grouped = results.reduce<Record<SearchResult['category'], SearchResult[]>>(
    (acc, r) => { acc[r.category].push(r); return acc; },
    { competition: [], athlete: [], club: [], bracket: [] }
  );

  const hasResults = results.length > 0;
  const categories = (['competition', 'athlete', 'club', 'bracket'] as const).filter(
    (cat) => grouped[cat].length > 0
  );

  return (
    <div
      className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[60] flex items-start justify-center pt-[10vh] px-4"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl overflow-hidden animate-fade-in">
        {/* Search input */}
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-navy-100">
          <Search size={18} className="text-navy-400 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Rechercher compétitions, athlètes, clubs, tableaux..."
            className="flex-1 text-sm text-navy-800 placeholder-navy-400 bg-transparent outline-none"
          />
          {loading && <Loader2 size={16} className="text-primary-500 animate-spin shrink-0" />}
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400 hover:text-navy-600 transition-colors shrink-0"
          >
            <X size={16} />
          </button>
        </div>

        {/* Results */}
        <div className="max-h-[60vh] overflow-y-auto">
          {!searched && !loading && (
            <div className="px-5 py-8 text-center">
              <div className="flex justify-center gap-4 mb-4">
                {(['competition', 'athlete', 'club', 'bracket'] as const).map((cat) => {
                  const meta = CATEGORY_META[cat];
                  const Icon = meta.icon;
                  return (
                    <div key={cat} className={`flex flex-col items-center gap-1.5 px-3 py-2.5 rounded-xl ${meta.bg}`}>
                      <Icon size={18} className={meta.color} />
                      <span className={`text-xs font-600 ${meta.color}`}>{meta.label}</span>
                    </div>
                  );
                })}
              </div>
              <p className="text-sm text-navy-400">Tapez pour rechercher dans toute la plateforme</p>
            </div>
          )}

          {searched && !loading && !hasResults && (
            <div className="px-5 py-10 text-center">
              <Search size={32} className="text-navy-200 mx-auto mb-3" />
              <p className="text-sm font-600 text-navy-600">Aucun résultat pour &ldquo;{query}&rdquo;</p>
              <p className="text-xs text-navy-400 mt-1">Essayez un autre terme de recherche</p>
            </div>
          )}

          {hasResults && (
            <div className="py-2">
              {categories.map((cat) => {
                const meta = CATEGORY_META[cat];
                const Icon = meta.icon;
                const items = grouped[cat];
                return (
                  <div key={cat} className="mb-1">
                    <div className="flex items-center gap-2 px-4 py-2">
                      <Icon size={12} className={meta.color} />
                      <span className="text-[10px] font-700 uppercase tracking-widest text-navy-400">{meta.label}s</span>
                      <span className="text-[10px] text-navy-300 font-500">({items.length})</span>
                    </div>
                    {items.map((result) => (
                      <Link
                        key={result.id}
                        href={result.href}
                        onClick={onClose}
                        className="flex items-center gap-3 px-4 py-2.5 hover:bg-navy-50 transition-colors group"
                      >
                        <div className={`w-7 h-7 rounded-lg ${meta.bg} flex items-center justify-center shrink-0`}>
                          <Icon size={13} className={meta.color} />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-600 text-navy-800 truncate group-hover:text-primary-600 transition-colors">
                            {result.label}
                          </p>
                          {result.sublabel && (
                            <p className="text-xs text-navy-400 truncate mt-0.5">{result.sublabel}</p>
                          )}
                        </div>
                        <ArrowRight size={13} className="text-navy-300 group-hover:text-primary-500 transition-colors shrink-0" />
                      </Link>
                    ))}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer hint */}
        <div className="px-4 py-2.5 border-t border-navy-100 flex items-center justify-between">
          <span className="text-xs text-navy-400">
            {hasResults ? `${results.length} résultat${results.length > 1 ? 's' : ''}` : 'Recherche globale TKD365 pro'}
          </span>
          <span className="text-xs text-navy-300">Esc pour fermer</span>
        </div>
      </div>
    </div>
  );
}

'use client';

import { useCallback, useEffect, useMemo, useState, useRef } from 'react';
import TopBar from '@/components/TopBar';
import { useAuth } from '@/contexts/AuthContext';
import type { FederationRole } from '@/contexts/AuthContext';
import { useClubGuard } from '@/hooks/useClubGuard';
import { createClient } from '@/lib/supabase/client';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import {
  AlertCircle, ArrowLeft, CheckCircle2, KeyRound, Loader2, Palette,
  Printer, QrCode, RefreshCw, Save, ShieldCheck, UserRound, XCircle,
} from 'lucide-react';
import {
  printClubMemberBadge,
  type ClubMemberBadgeDesign,
  type ClubMemberBadgeRecipient,
} from '@/lib/clubMemberBadgeDocuments';

type MemberStatus = 'actif' | 'inactif' | 'suspendu' | 'en_attente';
type ClubMember = {
  id: string;
  full_name: string;
  member_status: MemberStatus;
  belt_grade: string | null;
  license_no: string | null;
  joined_at: string | null;
};
type ClubProfile = { id: string; name: string; logo_url: string | null };
type MemberAccessBadge = {
  id: string;
  member_id: string;
  club_id: string;
  qr_token: string;
  is_active: boolean;
  issued_at: string;
  revoked_at: string | null;
};

const CLUB_ONLY_ROLES: FederationRole[] = ['club'];
const DEFAULT_DESIGN: ClubMemberBadgeDesign = {
  background_color: '#FFFFFF',
  accent_color: '#1e3a5f',
  header_text: 'CARTE DE MEMBRE',
  footer_text: 'Membre du club',
};
const MEMBER_STATUS: Record<MemberStatus, { label: string; className: string }> = {
  actif: { label: 'Actif', className: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  inactif: { label: 'Inactif', className: 'bg-slate-100 text-slate-600 border-slate-200' },
  suspendu: { label: 'Suspendu', className: 'bg-rose-50 text-rose-700 border-rose-200' },
  en_attente: { label: 'En attente', className: 'bg-amber-50 text-amber-700 border-amber-200' },
};

function formatDate(value: string | null | undefined): string {
  return value
    ? new Date(`${value.slice(0, 10)}T00:00:00`).toLocaleDateString('fr-FR', {
        day: '2-digit',
        month: 'long',
        year: 'numeric',
      })
    : '—';
}

export default function ClubAccessBadgesPage() {
  const { user, profile, loading: authLoading } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useClubGuard(CLUB_ONLY_ROLES);
  const supabase = createClient();
  const { toasts, removeToast, success, error: toastError } = useToast();
  const [club, setClub] = useState<ClubProfile | null>(null);
  const [clubId, setClubId] = useState<string | null>(null);
  const [members, setMembers] = useState<ClubMember[]>([]);
  const [badges, setBadges] = useState<MemberAccessBadge[]>([]);
  const [design, setDesign] = useState<ClubMemberBadgeDesign>(DEFAULT_DESIGN);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [savingDesign, setSavingDesign] = useState(false);
  const [busyMemberId, setBusyMemberId] = useState<string | null>(null);
  const [pageError, setPageError] = useState('');

  const scope = isAuthorized && user?.id && profile?.isActive && profile.role === 'club' && !profile.isIndependentOrganizer && profile.clubId
    ? `${user.id}:${profile.clubId}` : '';
  const liveScope = useRef('');
  liveScope.current = scope;
  const loadGeneration = useRef(0);
  const [loadedScope, setLoadedScope] = useState('');
  const loadData = useCallback(async () => {
    const generation = ++loadGeneration.current;
    setLoading(true); setPageError(''); setLoadedScope('');
    setClub(null); setClubId(null); setMembers([]); setBadges([]); setDesign(DEFAULT_DESIGN);
    try {
      const resolvedClubId = profile?.clubId;
      if (!scope || !resolvedClubId) throw new Error('Un rattachement club actif et vérifié est requis.');
      const [clubResult, membersResult, badgesResult, designResult] = await Promise.all([
        supabase.from('clubs').select('id,name,logo_url').eq('id', resolvedClubId).maybeSingle(),
        supabase.from('club_members')
          .select('id,full_name,member_status,belt_grade,license_no,joined_at')
          .eq('club_id', resolvedClubId)
          .order('full_name'),
        supabase.from('club_member_access_badges')
          .select('id,member_id,club_id,qr_token,is_active,issued_at,revoked_at')
          .eq('club_id', resolvedClubId),
        supabase.from('club_member_badge_designs')
          .select('background_color,accent_color,header_text,footer_text')
          .eq('club_id', resolvedClubId)
          .maybeSingle(),
      ]);
      const queryError = clubResult.error || membersResult.error || badgesResult.error || designResult.error;
      if (queryError) throw queryError;
      if (!clubResult.data) throw new Error('Le club de ce compte est introuvable.');
      if (generation !== loadGeneration.current || liveScope.current !== scope) return;
      setClubId(resolvedClubId); setLoadedScope(scope);
      setClub(clubResult.data as ClubProfile);
      setMembers((membersResult.data || []) as ClubMember[]);
      setBadges((badgesResult.data || []) as MemberAccessBadge[]);
      setDesign(designResult.data ? { ...DEFAULT_DESIGN, ...designResult.data } : DEFAULT_DESIGN);
    } catch (cause) {
      if (generation !== loadGeneration.current || liveScope.current !== scope) return;
      const message = cause instanceof Error ? cause.message : 'Le chargement des badges a échoué.';
      setPageError(message.includes('club_member_access_badges') || message.includes('club_member_badge_designs')
        ? 'Le module de badges club attend le correctif SQL Supabase. Les badges d’événement ne sont pas utilisés ici.'
        : message);
    } finally {
      if (generation === loadGeneration.current && liveScope.current === scope) setLoading(false);
    }
  }, [scope, profile?.clubId, supabase]);

  useEffect(() => {
    if (!authLoading) void loadData();
    return () => { loadGeneration.current++; };
  }, [authLoading, loadData]);

  const badgesByMember = useMemo(
    () => new Map(badges.map((badge) => [badge.member_id, badge])),
    [badges],
  );
  const filteredMembers = useMemo(() => {
    const normalized = search.trim().toLocaleLowerCase('fr');
    return members.filter((member) => (
      !normalized
      || member.full_name.toLocaleLowerCase('fr').includes(normalized)
      || (member.license_no || '').toLocaleLowerCase('fr').includes(normalized)
    ));
  }, [members, search]);

  const saveDesign = async () => {
    if (!clubId || !user || !scope || loadedScope !== scope || !navigator.onLine) return;
    setSavingDesign(true);
    const { error } = await supabase.from('club_member_badge_designs').upsert({
      club_id: clubId,
      ...design,
      updated_by: user.id,
    }, { onConflict: 'club_id' });
    setSavingDesign(false);
    if (error) toastError(error.message);
    else success('Le design du badge de votre club a été enregistré.');
  };

  const issueOrRenewBadge = async (member: ClubMember) => {
    if (!clubId || !user || !scope || loadedScope !== scope || !navigator.onLine) return;
    if (member.member_status !== 'actif') {
      toastError('Seuls les membres actifs peuvent recevoir un badge d’accès.');
      return;
    }
    if (!globalThis.crypto?.randomUUID) {
      toastError('Ce navigateur ne permet pas de créer un QR sécurisé.');
      return;
    }
    setBusyMemberId(member.id);
    try {
      const existing = badgesByMember.get(member.id);
      const now = new Date().toISOString();
      const payload = {
        qr_token: globalThis.crypto.randomUUID(),
        is_active: true,
        issued_at: now,
        revoked_at: null,
        created_by: user.id,
        updated_at: now,
      };
      const result = existing
        ? await supabase.from('club_member_access_badges')
            .update(payload)
            .eq('id', existing.id).eq('club_id', clubId)
            .select('id,member_id,club_id,qr_token,is_active,issued_at,revoked_at')
            .single()
        : await supabase.from('club_member_access_badges')
            .insert({ ...payload, member_id: member.id, club_id: clubId })
            .select('id,member_id,club_id,qr_token,is_active,issued_at,revoked_at')
            .single();
      if (result.error) throw result.error;
      if (liveScope.current !== scope) return;
      setBadges((previous) => [
        ...previous.filter((badge) => badge.member_id !== member.id),
        result.data as MemberAccessBadge,
      ]);
      success(existing ? 'Le QR du badge a été renouvelé.' : 'Le badge d’accès a été émis.');
    } catch (cause) {
      toastError(cause instanceof Error ? cause.message : 'Impossible d’émettre ce badge.');
    } finally {
      setBusyMemberId(null);
    }
  };

  const revokeBadge = async (badge: MemberAccessBadge) => {
    if (!scope || loadedScope !== scope || !clubId || badge.club_id !== clubId || !navigator.onLine) return;
    if (!window.confirm('Révoquer ce badge ? Son QR ne permettra plus l’accès.')) return;
    setBusyMemberId(badge.member_id);
    const { data, error } = await supabase.from('club_member_access_badges')
      .update({ is_active: false, revoked_at: new Date().toISOString() })
      .eq('id', badge.id).eq('club_id', clubId)
      .select('id,member_id,club_id,qr_token,is_active,issued_at,revoked_at')
      .single();
    setBusyMemberId(null);
    if (liveScope.current !== scope) return;
    if (error) toastError(error.message);
    else {
      setBadges((previous) => previous.map((item) => item.id === badge.id ? data as MemberAccessBadge : item));
      success('Badge révoqué.');
    }
  };

  const printBadge = (member: ClubMember, badge: MemberAccessBadge) => {
    if (!club || !badge.is_active || !scope || loadedScope !== scope || badge.club_id !== club.id) return;
    const opened = printClubMemberBadge(design, {
      full_name: member.full_name,
      role: 'Membre du club',
      club_name: club.name,
      club_logo_url: club.logo_url,
      member_status: member.member_status,
      license_no: member.license_no,
      belt_grade: member.belt_grade,
      joined_at: member.joined_at,
      qr_token: badge.qr_token,
    } satisfies ClubMemberBadgeRecipient);
    if (!opened) toastError('La fenêtre d’impression a été bloquée. Autorisez les fenêtres pour ce site et réessayez.');
  };

  const activeCount = badges.filter((badge) => badge.is_active).length;

  if (authLoading || guardLoading || loading) {
    return (
      <div className="min-h-screen bg-slate-50">
        <TopBar />
        <div className="flex min-h-[50vh] items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>
      </div>
    );
  }
  if (!isAuthorized) return null;
  if (!scope || (loadedScope !== scope && !pageError)) return <div className="min-h-screen bg-slate-50"><TopBar /><p className="p-6 text-sm text-slate-600">Un rattachement club actif et vérifié est requis.</p></div>;

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />
      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
        <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <a href="/club-members-management" className="mb-3 inline-flex items-center gap-1.5 text-sm font-semibold text-slate-500 hover:text-primary">
              <ArrowLeft size={15} /> Gestion des membres
            </a>
            <h1 className="flex items-center gap-2 text-2xl font-extrabold text-slate-900">
              <ShieldCheck className="text-primary" /> Badges d’accès du club
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              {club?.name || 'Votre club'} · Format A6 recto verso · {activeCount} badge{activeCount !== 1 ? 's' : ''} actif{activeCount !== 1 ? 's' : ''}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <a href="/club-access-scan" className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-50">
              <QrCode size={17} /> Scanner un badge
            </a>
            <button type="button" onClick={() => void loadData()} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50" aria-label="Actualiser les badges">
              <RefreshCw size={16} /> Actualiser
            </button>
          </div>
        </header>

        {pageError ? (
          <div role="alert" className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-amber-950">
            <AlertCircle className="mt-0.5 shrink-0" size={18} />
            <div><p className="font-bold">Gestion des badges indisponible</p><p className="mt-1 text-sm">{pageError}</p></div>
          </div>
        ) : (
          <>
            <section className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(320px,0.8fr)]">
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="mb-4 flex items-start gap-3">
                  <div className="rounded-xl bg-primary-50 p-2.5 text-primary"><Palette size={19} /></div>
                  <div>
                    <h2 className="font-bold text-slate-900">Design du badge club</h2>
                    <p className="mt-1 text-xs leading-relaxed text-slate-500">Votre club garde le logo de son profil. Personnalisez ses couleurs et son texte; le format A6 reste identique pour tous les clubs.</p>
                  </div>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <label className="text-xs font-semibold text-slate-700">
                    Couleur de fond
                    <div className="mt-1.5 flex gap-2">
                      <input type="color" value={design.background_color} onChange={(event) => setDesign((current) => ({ ...current, background_color: event.target.value }))} className="h-10 w-12 cursor-pointer rounded border border-slate-200 bg-white p-1" />
                      <input value={design.background_color} onChange={(event) => setDesign((current) => ({ ...current, background_color: event.target.value }))} maxLength={7} className="min-w-0 flex-1 rounded-lg border border-slate-200 px-3 font-mono text-sm" />
                    </div>
                  </label>
                  <label className="text-xs font-semibold text-slate-700">
                    Couleur principale
                    <div className="mt-1.5 flex gap-2">
                      <input type="color" value={design.accent_color} onChange={(event) => setDesign((current) => ({ ...current, accent_color: event.target.value }))} className="h-10 w-12 cursor-pointer rounded border border-slate-200 bg-white p-1" />
                      <input value={design.accent_color} onChange={(event) => setDesign((current) => ({ ...current, accent_color: event.target.value }))} maxLength={7} className="min-w-0 flex-1 rounded-lg border border-slate-200 px-3 font-mono text-sm" />
                    </div>
                  </label>
                  <label className="text-xs font-semibold text-slate-700 sm:col-span-2">
                    Titre du badge
                    <input value={design.header_text} onChange={(event) => setDesign((current) => ({ ...current, header_text: event.target.value }))} maxLength={80} className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm" />
                  </label>
                  <label className="text-xs font-semibold text-slate-700 sm:col-span-2">
                    Texte de bas de carte
                    <input value={design.footer_text} onChange={(event) => setDesign((current) => ({ ...current, footer_text: event.target.value }))} maxLength={160} className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm" />
                  </label>
                </div>
                <div className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50 p-3">
                  <div className="flex min-w-0 items-center gap-3">
                    {club?.logo_url
                      ? <img src={club.logo_url} alt={`Logo ${club.name}`} className="h-10 w-10 rounded-full border border-slate-200 bg-white object-contain p-1" />
                      : <div className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-200 text-xs font-black text-slate-600">{(club?.name || 'TKD').slice(0, 3).toUpperCase()}</div>}
                    <div className="min-w-0"><p className="truncate text-sm font-bold text-slate-800">{club?.name}</p><p className="text-xs text-slate-500">Logo lié au profil du club</p></div>
                  </div>
                  <a href="/club-manager" className="shrink-0 text-xs font-bold text-primary hover:underline">Modifier le logo</a>
                </div>
                <div className="mt-4 flex justify-end">
                  <button type="button" onClick={() => void saveDesign()} disabled={savingDesign} className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-white hover:bg-primary-600 disabled:opacity-60">
                    {savingDesign ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />} Enregistrer le design
                  </button>
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="mb-3 flex items-center gap-2 text-slate-800"><QrCode size={18} className="text-primary" /><h2 className="font-bold">Contrôle d’accès</h2></div>
                <p className="text-sm leading-relaxed text-slate-600">Le QR du verso vérifie le badge et le statut du membre au moment du scan. Les adhésions en attente, inactives ou suspendues sont refusées; un badge révoqué ne peut pas être réutilisé.</p>
                <div className="mt-4 flex items-start gap-2 rounded-xl border border-emerald-100 bg-emerald-50 p-3 text-xs leading-relaxed text-emerald-900">
                  <CheckCircle2 size={16} className="mt-0.5 shrink-0" /> Les badges club et leurs scans sont stockés séparément des accréditations d’événement.
                </div>
                <div className="mt-4 rounded-xl border border-slate-100 bg-slate-50 p-4">
                  <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Aperçu du format</p>
                  <div className="mx-auto mt-3 grid max-w-xs grid-cols-2 gap-3">
                    {['RECTO', 'VERSO'].map((face) => (
                      <div key={face} className="flex aspect-[105/148] flex-col items-center justify-center rounded-xl border-2 p-2 text-center" style={{ background: design.background_color, borderColor: design.accent_color }}>
                        {face === 'VERSO' ? <QrCode size={25} style={{ color: design.accent_color }} /> : <UserRound size={25} style={{ color: design.accent_color }} />}
                        <span className="mt-2 text-[10px] font-black tracking-widest" style={{ color: design.accent_color }}>{face}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </section>

            <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              <div className="flex flex-col justify-between gap-3 border-b border-slate-100 p-5 sm:flex-row sm:items-center">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">Membres et badges</h2>
                  <p className="mt-1 text-xs text-slate-500">Émettez, imprimez ou révoquez les badges des membres de votre club.</p>
                </div>
                <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Rechercher un membre…" className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm sm:max-w-xs" />
              </div>
              {filteredMembers.length === 0 ? (
                <div className="p-10 text-center text-sm text-slate-500">Aucun membre ne correspond à cette recherche.</div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[760px] text-left text-sm">
                    <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                      <tr><th className="px-5 py-3">Membre</th><th className="px-5 py-3">Adhésion</th><th className="px-5 py-3">Badge</th><th className="px-5 py-3 text-right">Actions</th></tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredMembers.map((member) => {
                        const badge = badgesByMember.get(member.id);
                        const status = MEMBER_STATUS[member.member_status] || MEMBER_STATUS.inactif;
                        const activeBadge = Boolean(badge?.is_active && member.member_status === 'actif');
                        return (
                          <tr key={member.id} className="hover:bg-slate-50/80">
                            <td className="px-5 py-3">
                              <p className="font-bold text-slate-800">{member.full_name}</p>
                              <p className="mt-0.5 text-xs text-slate-500">{member.license_no ? `Licence ${member.license_no}` : member.belt_grade || 'Membre'}</p>
                            </td>
                            <td className="px-5 py-3"><span className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold ${status.className}`}>{status.label}</span></td>
                            <td className="px-5 py-3">
                              {activeBadge
                                ? <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700"><CheckCircle2 size={15} /> Actif · A6</span>
                                : badge
                                  ? <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-500"><XCircle size={15} /> Révoqué</span>
                                  : <span className="text-xs text-slate-400">Non émis</span>}
                              {badge?.issued_at && <p className="mt-1 text-[10px] text-slate-400">Émis le {formatDate(badge.issued_at)}</p>}
                            </td>
                            <td className="px-5 py-3">
                              <div className="flex justify-end gap-2">
                                {activeBadge && badge && (
                                  <button type="button" onClick={() => printBadge(member, badge)} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50">
                                    <Printer size={14} /> Imprimer
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => void issueOrRenewBadge(member)}
                                  disabled={busyMemberId === member.id || member.member_status !== 'actif'}
                                  title={member.member_status !== 'actif' ? 'Seuls les membres actifs peuvent obtenir un badge.' : undefined}
                                  className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-xs font-bold text-white hover:bg-primary-600 disabled:cursor-not-allowed disabled:opacity-45"
                                >
                                  {busyMemberId === member.id ? <Loader2 size={14} className="animate-spin" /> : badge ? <KeyRound size={14} /> : <QrCode size={14} />}
                                  {badge ? 'Renouveler le QR' : 'Émettre le badge'}
                                </button>
                                {activeBadge && badge && (
                                  <button
                                    type="button"
                                    onClick={() => void revokeBadge(badge)}
                                    disabled={busyMemberId === member.id}
                                    className="rounded-lg border border-rose-200 px-3 py-2 text-xs font-bold text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                                  >
                                    Révoquer
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </>
        )}
      </main>
    </div>
  );
}

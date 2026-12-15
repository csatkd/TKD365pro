'use client';
import React, { useState } from 'react';
import TopBar from '@/components/TopBar';
import { Users, Phone, Mail, MapPin, Plus, Pencil, Shield, Search, CheckCircle2, Clock, AlertCircle, X, LayoutGrid, List, ChevronDown, Filter, Eye, BadgeCheck, Briefcase, GraduationCap, Gavel } from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

type RoleKey = 'Fédération' | 'Ligue' | 'Club' | 'Coach' | 'Arbitre' | 'Maître';
type MemberRole = 'Staff Fédéral' | 'Coach' | 'Arbitre';
type MemberStatus = 'actif' | 'inactif' | 'suspendu';
type CertLevel = 'National' | 'International' | 'Régional' | 'Club';

interface Certification {
  label: string;
  level: CertLevel;
  year: number;
  expiry?: string;
}

interface Member {
  id: string;
  name: string;
  role: MemberRole;
  title: string;
  affiliation: string;
  ligue?: string;
  club?: string;
  federation: string;
  pays: string;
  status: MemberStatus;
  disciplines: string[];
  certifications: Certification[];
  phone: string;
  email: string;
  city: string;
  belt?: string;
  joinedYear: number;
  avatar: string;
}

// ─── Role Config ──────────────────────────────────────────────────────────────

const roleConfig: Record<RoleKey, { color: string; bg: string; border: string; accent: string }> = {
  'Fédération': { color: 'text-primary-700', bg: 'bg-primary-50', border: 'border-primary-200', accent: 'bg-primary-600' },
  'Ligue':      { color: 'text-blue-700',    bg: 'bg-blue-50',    border: 'border-blue-200',    accent: 'bg-blue-600' },
  'Club':       { color: 'text-green-700',   bg: 'bg-green-50',   border: 'border-green-200',   accent: 'bg-green-600' },
  'Coach':      { color: 'text-purple-700',  bg: 'bg-purple-50',  border: 'border-purple-200',  accent: 'bg-purple-600' },
  'Arbitre':    { color: 'text-amber-700',   bg: 'bg-amber-50',   border: 'border-amber-200',   accent: 'bg-amber-600' },
  'Maître':     { color: 'text-red-700',     bg: 'bg-red-50',     border: 'border-red-200',     accent: 'bg-red-600' },
};

const memberRoleConfig: Record<MemberRole, { color: string; bg: string; border: string; icon: React.ElementType; label: string }> = {
  'Staff Fédéral': { color: 'text-primary-700', bg: 'bg-primary-50', border: 'border-primary-200', icon: Briefcase, label: 'Staff Fédéral' },
  'Coach':         { color: 'text-purple-700',  bg: 'bg-purple-50',  border: 'border-purple-200',  icon: GraduationCap, label: 'Coach' },
  'Arbitre':       { color: 'text-amber-700',   bg: 'bg-amber-50',   border: 'border-amber-200',   icon: Gavel, label: 'Arbitre' },
};

const statusConfig: Record<MemberStatus, { label: string; color: string; bg: string; icon: React.ElementType }> = {
  actif:    { label: 'Actif',    color: 'text-green-700', bg: 'bg-green-50 border border-green-200',  icon: CheckCircle2 },
  inactif:  { label: 'Inactif',  color: 'text-navy-500',  bg: 'bg-navy-50 border border-navy-200',    icon: Clock },
  suspendu: { label: 'Suspendu', color: 'text-red-700',   bg: 'bg-red-50 border border-red-200',      icon: AlertCircle },
};

const certLevelConfig: Record<CertLevel, { color: string; bg: string }> = {
  'International': { color: 'text-primary-700', bg: 'bg-primary-50 border border-primary-200' },
  'National':      { color: 'text-blue-700',    bg: 'bg-blue-50 border border-blue-200' },
  'Régional':      { color: 'text-green-700',   bg: 'bg-green-50 border border-green-200' },
  'Club':          { color: 'text-navy-600',    bg: 'bg-navy-50 border border-navy-200' },
};

const disciplineColors: Record<string, string> = {
  'Kyorugi':  'bg-red-50 text-red-700 border border-red-200',
  'Poomsae':  'bg-blue-50 text-blue-700 border border-blue-200',
  'Casse':    'bg-amber-50 text-amber-700 border border-amber-200',
};

// ─── Mock Data ────────────────────────────────────────────────────────────────

const MEMBERS: Member[] = [];

// ─── Permissions ──────────────────────────────────────────────────────────────

const rolePermissions: Record<RoleKey, { canCreate: boolean; canEdit: boolean; canCertify: boolean; canManage: boolean }> = {
  'Fédération': { canCreate: true,  canEdit: true,  canCertify: true,  canManage: true },
  'Ligue':      { canCreate: true,  canEdit: true,  canCertify: false, canManage: true },
  'Club':       { canCreate: false, canEdit: false, canCertify: false, canManage: false },
  'Coach':      { canCreate: false, canEdit: false, canCertify: false, canManage: false },
  'Arbitre':    { canCreate: false, canEdit: false, canCertify: false, canManage: false },
  'Maître':     { canCreate: false, canEdit: true,  canCertify: true,  canManage: false },
};

// ─── Avatar Colors ────────────────────────────────────────────────────────────

const avatarColors = [
  'bg-primary-100 text-primary-700',
  'bg-blue-100 text-blue-700',
  'bg-purple-100 text-purple-700',
  'bg-amber-100 text-amber-700',
  'bg-green-100 text-green-700',
  'bg-red-100 text-red-700',
];

// ─── Main Component ───────────────────────────────────────────────────────────

export default function MembersPage() {
  const [currentRole, setCurrentRole] = useState<RoleKey>('Fédération');
  const [activeTab, setActiveTab] = useState<'all' | MemberRole>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | MemberStatus>('all');
  const [disciplineFilter, setDisciplineFilter] = useState<'all' | string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [selectedMember, setSelectedMember] = useState<Member | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);

  const perms = rolePermissions[currentRole];

  const filtered = MEMBERS.filter((m) => {
    if (activeTab !== 'all' && m.role !== activeTab) return false;
    if (statusFilter !== 'all' && m.status !== statusFilter) return false;
    if (disciplineFilter !== 'all' && !m.disciplines.includes(disciplineFilter)) return false;
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      return (
        m.name.toLowerCase().includes(q) ||
        m.title.toLowerCase().includes(q) ||
        m.affiliation.toLowerCase().includes(q) ||
        m.email.toLowerCase().includes(q) ||
        m.city.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const counts = {
    all: MEMBERS.length,
    'Staff Fédéral': MEMBERS.filter((m) => m.role === 'Staff Fédéral').length,
    'Coach': MEMBERS.filter((m) => m.role === 'Coach').length,
    'Arbitre': MEMBERS.filter((m) => m.role === 'Arbitre').length,
  };

  const tabs: { key: 'all' | MemberRole; label: string; icon: React.ElementType }[] = [
    { key: 'all',          label: 'Tous',          icon: Users },
    { key: 'Staff Fédéral', label: 'Staff Fédéral', icon: Briefcase },
    { key: 'Coach',        label: 'Coaches',        icon: GraduationCap },
    { key: 'Arbitre',      label: 'Arbitres',       icon: Gavel },
  ];

  return (
    <div className="min-h-screen bg-navy-25" style={{ background: 'linear-gradient(135deg, #f8fafc 0%, #f1f5f9 100%)' }}>
      <TopBar />

      <main className="max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-8">

        {/* ── Header ── */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
          <div>
            <h1 className="text-2xl font-800 text-navy-900 tracking-tight">Membres</h1>
            <p className="text-sm text-navy-500 mt-0.5">Staff fédéral, coaches et arbitres — affiliations, certifications et rôles</p>
          </div>
          <div className="flex items-center gap-3">
            {/* Role switcher */}
            <div className="relative">
              <select
                value={currentRole}
                onChange={(e) => setCurrentRole(e.target.value as RoleKey)}
                className={`appearance-none pl-3 pr-8 py-2 rounded-lg text-sm font-600 border cursor-pointer focus:outline-none ${roleConfig[currentRole].bg} ${roleConfig[currentRole].color} ${roleConfig[currentRole].border}`}
              >
                {(Object.keys(roleConfig) as RoleKey[]).map((r) => (
                  <option key={r} value={r}>{r}</option>
                ))}
              </select>
              <ChevronDown size={14} className={`absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none ${roleConfig[currentRole].color}`} />
            </div>
            {perms.canCreate && (
              <button
                onClick={() => setShowCreateModal(true)}
                className="flex items-center gap-2 px-4 py-2 rounded-lg gradient-orange text-white text-sm font-600 hover:opacity-90 transition-all active:scale-95"
              >
                <Plus size={15} />
                Ajouter membre
              </button>
            )}
          </div>
        </div>

        {/* ── KPI Bar ── */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-6">
          {[
            { label: 'Total membres', value: MEMBERS.length, icon: Users, color: 'text-primary-600', bg: 'bg-primary-50' },
            { label: 'Staff Fédéral', value: counts['Staff Fédéral'], icon: Briefcase, color: 'text-blue-600', bg: 'bg-blue-50' },
            { label: 'Coaches', value: counts['Coach'], icon: GraduationCap, color: 'text-purple-600', bg: 'bg-purple-50' },
            { label: 'Arbitres', value: counts['Arbitre'], icon: Gavel, color: 'text-amber-600', bg: 'bg-amber-50' },
          ].map((kpi, i) => (
            <div key={`kpi-${i}`} className="bg-white rounded-xl border border-navy-100 p-4 flex items-center gap-3 card-shadow-sm">
              <div className={`w-10 h-10 rounded-lg ${kpi.bg} flex items-center justify-center shrink-0`}>
                <kpi.icon size={18} className={kpi.color} />
              </div>
              <div>
                <p className="text-xl font-800 text-navy-900">{kpi.value}</p>
                <p className="text-xs text-navy-500">{kpi.label}</p>
              </div>
            </div>
          ))}
        </div>

        {/* ── Tabs ── */}
        <div className="flex items-center gap-1 mb-5 bg-white rounded-xl border border-navy-100 p-1 w-fit card-shadow-sm">
          {tabs.map((tab) => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-600 transition-all duration-150 ${
                activeTab === tab.key
                  ? 'bg-primary-600 text-white shadow-sm'
                  : 'text-navy-500 hover:text-navy-700 hover:bg-navy-50'
              }`}
            >
              <tab.icon size={14} />
              {tab.label}
              <span className={`text-xs px-1.5 py-0.5 rounded-full font-700 ${
                activeTab === tab.key ? 'bg-white/20 text-white' : 'bg-navy-100 text-navy-600'
              }`}>
                {counts[tab.key]}
              </span>
            </button>
          ))}
        </div>

        {/* ── Filters ── */}
        <div className="flex flex-col sm:flex-row gap-3 mb-6">
          <div className="relative flex-1 max-w-sm">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
            <input
              type="text"
              placeholder="Rechercher un membre..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-4 py-2.5 rounded-lg border border-navy-200 text-sm text-navy-700 placeholder-navy-400 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white"
            />
          </div>
          <div className="flex items-center gap-2">
            <Filter size={15} className="text-navy-400 shrink-0" />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | MemberStatus)}
              className="px-3 py-2.5 rounded-lg border border-navy-200 text-sm text-navy-700 bg-white focus:outline-none focus:ring-2 focus:ring-primary-300"
            >
              <option value="all">Tous statuts</option>
              <option value="actif">Actif</option>
              <option value="inactif">Inactif</option>
              <option value="suspendu">Suspendu</option>
            </select>
            <select
              value={disciplineFilter}
              onChange={(e) => setDisciplineFilter(e.target.value)}
              className="px-3 py-2.5 rounded-lg border border-navy-200 text-sm text-navy-700 bg-white focus:outline-none focus:ring-2 focus:ring-primary-300"
            >
              <option value="all">Toutes disciplines</option>
              <option value="Kyorugi">Kyorugi</option>
              <option value="Poomsae">Poomsae</option>
              <option value="Casse">Casse</option>
            </select>
            <div className="flex items-center gap-1 bg-white border border-navy-200 rounded-lg p-1">
              <button
                onClick={() => setViewMode('grid')}
                className={`p-1.5 rounded-md transition-all ${viewMode === 'grid' ? 'bg-primary-600 text-white' : 'text-navy-400 hover:text-navy-600'}`}
              >
                <LayoutGrid size={15} />
              </button>
              <button
                onClick={() => setViewMode('list')}
                className={`p-1.5 rounded-md transition-all ${viewMode === 'list' ? 'bg-primary-600 text-white' : 'text-navy-400 hover:text-navy-600'}`}
              >
                <List size={15} />
              </button>
            </div>
          </div>
        </div>

        {/* ── Results count ── */}
        <p className="text-xs text-navy-400 mb-4">{filtered.length} membre{filtered.length !== 1 ? 's' : ''} trouvé{filtered.length !== 1 ? 's' : ''}</p>

        {/* ── Grid View ── */}
        {viewMode === 'grid' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {filtered.map((member, idx) => {
              const roleConf = memberRoleConfig[member.role];
              const statusConf = statusConfig[member.status];
              const StatusIcon = statusConf.icon;
              const RoleIcon = roleConf.icon;
              const avatarColor = avatarColors[idx % avatarColors.length];

              return (
                <div
                  key={member.id}
                  className="bg-white rounded-xl border border-navy-100 card-shadow-sm hover:card-shadow-md transition-all duration-200 overflow-hidden group"
                >
                  {/* Card top accent */}
                  <div className={`h-1 w-full ${roleConf.bg} border-b ${roleConf.border}`} style={{ background: member.role === 'Staff Fédéral' ? 'linear-gradient(90deg, #e85d04, #f48c06)' : member.role === 'Coach' ? '#7c3aed' : '#d97706' }} />

                  <div className="p-4">
                    {/* Avatar + status */}
                    <div className="flex items-start justify-between mb-3">
                      <div className={`w-12 h-12 rounded-xl flex items-center justify-center text-base font-800 ${avatarColor}`}>
                        {member.avatar}
                      </div>
                      <span className={`flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-600 ${statusConf.bg} ${statusConf.color}`}>
                        <StatusIcon size={11} />
                        {statusConf.label}
                      </span>
                    </div>

                    {/* Name + title */}
                    <h3 className="font-700 text-navy-900 text-sm leading-tight">{member.name}</h3>
                    <p className="text-xs text-navy-500 mt-0.5 mb-2">{member.title}</p>

                    {/* Role badge */}
                    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-600 border ${roleConf.bg} ${roleConf.color} ${roleConf.border} mb-3`}>
                      <RoleIcon size={11} />
                      {roleConf.label}
                    </span>

                    {/* Affiliation chain */}
                    <div className="flex items-center gap-1 text-xs text-navy-500 mb-3 flex-wrap">
                      <span className="text-navy-400">{member.pays}</span>
                      <ChevronDown size={10} className="rotate-[-90deg] text-navy-300" />
                      <span className="text-navy-400">{member.federation}</span>
                      {member.ligue && (
                        <>
                          <ChevronDown size={10} className="rotate-[-90deg] text-navy-300" />
                          <span className="text-navy-500 font-500">{member.ligue}</span>
                        </>
                      )}
                      {member.club && (
                        <>
                          <ChevronDown size={10} className="rotate-[-90deg] text-navy-300" />
                          <span className="text-navy-600 font-600">{member.club}</span>
                        </>
                      )}
                    </div>

                    {/* Disciplines */}
                    <div className="flex flex-wrap gap-1 mb-3">
                      {member.disciplines.map((d) => (
                        <span key={d} className={`px-2 py-0.5 rounded-full text-xs font-600 ${disciplineColors[d] ?? 'bg-navy-50 text-navy-600 border border-navy-200'}`}>{d}</span>
                      ))}
                    </div>

                    {/* Certifications */}
                    <div className="space-y-1 mb-3">
                      {member.certifications.slice(0, 2).map((cert, ci) => {
                        const certConf = certLevelConfig[cert.level];
                        return (
                          <div key={`cert-${ci}`} className={`flex items-center gap-1.5 px-2 py-1 rounded-lg text-xs ${certConf.bg}`}>
                            <BadgeCheck size={11} className={certConf.color} />
                            <span className={`font-500 ${certConf.color} truncate`}>{cert.label}</span>
                            <span className={`ml-auto shrink-0 font-600 ${certConf.color}`}>{cert.level}</span>
                          </div>
                        );
                      })}
                    </div>

                    {/* Contact */}
                    <div className="space-y-1 mb-4">
                      <div className="flex items-center gap-1.5 text-xs text-navy-500">
                        <Mail size={11} className="text-navy-400 shrink-0" />
                        <span className="truncate">{member.email}</span>
                      </div>
                      <div className="flex items-center gap-1.5 text-xs text-navy-500">
                        <MapPin size={11} className="text-navy-400 shrink-0" />
                        <span>{member.city}</span>
                        {member.belt && <span className="ml-auto text-xs font-600 text-primary-600">{member.belt}</span>}
                      </div>
                    </div>

                    {/* Actions */}
                    <div className="flex items-center gap-2 pt-3 border-t border-navy-50">
                      <button
                        onClick={() => setSelectedMember(member)}
                        className="flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-xs font-600 text-navy-600 bg-navy-50 hover:bg-navy-100 transition-all"
                      >
                        <Eye size={12} />
                        Voir
                      </button>
                      {perms.canEdit && (
                        <button className="flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-xs font-600 text-blue-600 bg-blue-50 hover:bg-blue-100 transition-all">
                          <Pencil size={12} />
                          Modifier
                        </button>
                      )}
                      {perms.canCertify && (
                        <button className="flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-xs font-600 text-green-600 bg-green-50 hover:bg-green-100 transition-all">
                          <BadgeCheck size={12} />
                          Certifier
                        </button>
                      )}
                      {perms.canManage && (
                        <button className="flex items-center justify-center p-1.5 rounded-lg text-xs font-600 text-primary-600 bg-primary-50 hover:bg-primary-100 transition-all">
                          <Shield size={12} />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* ── List View ── */}
        {viewMode === 'list' && (
          <div className="bg-white rounded-xl border border-navy-100 card-shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-navy-100 bg-navy-25">
                    <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Membre</th>
                    <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Rôle</th>
                    <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Affiliation</th>
                    <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Disciplines</th>
                    <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Certifications</th>
                    <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Contact</th>
                    <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Statut</th>
                    <th className="text-right px-4 py-3 text-xs font-700 text-navy-500 uppercase tracking-wide">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((member, idx) => {
                    const roleConf = memberRoleConfig[member.role];
                    const statusConf = statusConfig[member.status];
                    const StatusIcon = statusConf.icon;
                    const RoleIcon = roleConf.icon;
                    const avatarColor = avatarColors[idx % avatarColors.length];

                    return (
                      <tr key={member.id} className="border-b border-navy-50 last:border-0 hover:bg-navy-25 transition-colors">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            <div className={`w-9 h-9 rounded-lg flex items-center justify-center text-xs font-800 shrink-0 ${avatarColor}`}>
                              {member.avatar}
                            </div>
                            <div>
                              <p className="text-sm font-700 text-navy-900">{member.name}</p>
                              <p className="text-xs text-navy-500">{member.title}</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-600 border ${roleConf.bg} ${roleConf.color} ${roleConf.border}`}>
                            <RoleIcon size={10} />
                            {roleConf.label}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-1 text-xs text-navy-500 flex-wrap max-w-[180px]">
                            <span>{member.federation}</span>
                            {member.ligue && (
                              <>
                                <ChevronDown size={9} className="rotate-[-90deg] text-navy-300" />
                                <span className="font-500">{member.ligue.replace('Ligue de ', '')}</span>
                              </>
                            )}
                            {member.club && (
                              <>
                                <ChevronDown size={9} className="rotate-[-90deg] text-navy-300" />
                                <span className="font-600 text-navy-700 truncate max-w-[80px]">{member.club.replace('Club ', '')}</span>
                              </>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap gap-1">
                            {member.disciplines.map((d) => (
                              <span key={d} className={`px-1.5 py-0.5 rounded-full text-xs font-600 ${disciplineColors[d] ?? 'bg-navy-50 text-navy-600 border border-navy-200'}`}>{d}</span>
                            ))}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="space-y-0.5">
                            {member.certifications.slice(0, 2).map((cert, ci) => {
                              const certConf = certLevelConfig[cert.level];
                              return (
                                <div key={`lc-${ci}`} className="flex items-center gap-1 text-xs">
                                  <BadgeCheck size={10} className={certConf.color} />
                                  <span className="text-navy-600 truncate max-w-[120px]">{cert.label}</span>
                                </div>
                              );
                            })}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="space-y-0.5">
                            <div className="flex items-center gap-1 text-xs text-navy-500">
                              <Mail size={10} className="text-navy-400" />
                              <span className="truncate max-w-[140px]">{member.email}</span>
                            </div>
                            <div className="flex items-center gap-1 text-xs text-navy-500">
                              <Phone size={10} className="text-navy-400" />
                              <span>{member.phone}</span>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <span className={`flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-600 w-fit ${statusConf.bg} ${statusConf.color}`}>
                            <StatusIcon size={10} />
                            {statusConf.label}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-end gap-1.5">
                            <button onClick={() => setSelectedMember(member)} className="p-1.5 rounded-lg text-navy-500 hover:bg-navy-100 transition-all" title="Voir">
                              <Eye size={14} />
                            </button>
                            {perms.canEdit && (
                              <button className="p-1.5 rounded-lg text-blue-500 hover:bg-blue-50 transition-all" title="Modifier">
                                <Pencil size={14} />
                              </button>
                            )}
                            {perms.canCertify && (
                              <button className="p-1.5 rounded-lg text-green-500 hover:bg-green-50 transition-all" title="Certifier">
                                <BadgeCheck size={14} />
                              </button>
                            )}
                            {perms.canManage && (
                              <button className="p-1.5 rounded-lg text-primary-500 hover:bg-primary-50 transition-all" title="Gérer">
                                <Shield size={14} />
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
          </div>
        )}

        {filtered.length === 0 && (
          <div className="flex flex-col items-center justify-center py-20 text-center">
            <Users size={40} className="text-navy-200 mb-3" />
            <p className="text-navy-500 font-600">Aucun membre trouvé</p>
            <p className="text-navy-400 text-sm mt-1">Modifiez vos filtres ou ajoutez un nouveau membre</p>
          </div>
        )}
      </main>

      {/* ── Detail Modal ── */}
      {selectedMember && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-navy-900/50 backdrop-blur-sm animate-fade-in">
          <div className="bg-white rounded-2xl border border-navy-100 card-shadow-lg w-full max-w-lg max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between p-5 border-b border-navy-100">
              <h2 className="text-base font-800 text-navy-900">Fiche Membre</h2>
              <button onClick={() => setSelectedMember(null)} className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-500 transition-all">
                <X size={16} />
              </button>
            </div>
            <div className="p-5 space-y-5">
              {/* Header */}
              <div className="flex items-start gap-4">
                <div className={`w-16 h-16 rounded-xl flex items-center justify-center text-xl font-800 ${avatarColors[0]}`}>
                  {selectedMember.avatar}
                </div>
                <div>
                  <h3 className="text-lg font-800 text-navy-900">{selectedMember.name}</h3>
                  <p className="text-sm text-navy-500">{selectedMember.title}</p>
                  <div className="flex items-center gap-2 mt-2 flex-wrap">
                    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-600 border ${memberRoleConfig[selectedMember.role].bg} ${memberRoleConfig[selectedMember.role].color} ${memberRoleConfig[selectedMember.role].border}`}>
                      {React.createElement(memberRoleConfig[selectedMember.role].icon, { size: 11 })}
                      {selectedMember.role}
                    </span>
                    <span className={`flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-600 ${statusConfig[selectedMember.status].bg} ${statusConfig[selectedMember.status].color}`}>
                      {React.createElement(statusConfig[selectedMember.status].icon, { size: 11 })}
                      {statusConfig[selectedMember.status].label}
                    </span>
                    {selectedMember.belt && (
                      <span className="px-2 py-0.5 rounded-full text-xs font-700 bg-primary-50 text-primary-700 border border-primary-200">
                        {selectedMember.belt}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Affiliation */}
              <div>
                <p className="text-xs font-700 text-navy-500 uppercase tracking-wide mb-2">Affiliation</p>
                <div className="flex items-center gap-2 flex-wrap text-sm">
                  <span className="px-2 py-1 rounded-lg bg-navy-50 text-navy-600 font-500">{selectedMember.pays}</span>
                  <ChevronDown size={12} className="rotate-[-90deg] text-navy-300" />
                  <span className="px-2 py-1 rounded-lg bg-primary-50 text-primary-700 font-600">{selectedMember.federation}</span>
                  {selectedMember.ligue && (
                    <>
                      <ChevronDown size={12} className="rotate-[-90deg] text-navy-300" />
                      <span className="px-2 py-1 rounded-lg bg-blue-50 text-blue-700 font-600">{selectedMember.ligue}</span>
                    </>
                  )}
                  {selectedMember.club && (
                    <>
                      <ChevronDown size={12} className="rotate-[-90deg] text-navy-300" />
                      <span className="px-2 py-1 rounded-lg bg-green-50 text-green-700 font-600">{selectedMember.club}</span>
                    </>
                  )}
                </div>
              </div>

              {/* Disciplines */}
              <div>
                <p className="text-xs font-700 text-navy-500 uppercase tracking-wide mb-2">Disciplines</p>
                <div className="flex flex-wrap gap-1">
                  {selectedMember.disciplines.map((d) => (
                    <span key={d} className={`px-3 py-1 rounded-full text-sm font-600 ${disciplineColors[d] ?? 'bg-navy-50 text-navy-600 border border-navy-200'}`}>{d}</span>
                  ))}
                </div>
              </div>

              {/* Certifications */}
              <div>
                <p className="text-xs font-700 text-navy-500 uppercase tracking-wide mb-2">Certifications</p>
                <div className="space-y-2">
                  {selectedMember.certifications.map((cert, ci) => {
                    const certConf = certLevelConfig[cert.level];
                    return (
                      <div key={`dc-${ci}`} className={`flex items-center justify-between p-3 rounded-xl ${certConf.bg}`}>
                        <div className="flex items-center gap-1">
                          <BadgeCheck size={16} className={certConf.color} />
                          <div>
                            <p className={`text-sm font-700 ${certConf.color}`}>{cert.label}</p>
                            <p className="text-xs text-navy-500">Obtenu en {cert.year}{cert.expiry ? ` · Expire ${cert.expiry}` : ''}</p>
                          </div>
                        </div>
                        <span className={`text-xs font-700 px-2 py-0.5 rounded-full ${certConf.bg} ${certConf.color}`}>{cert.level}</span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Contact */}
              <div>
                <p className="text-xs font-700 text-navy-500 uppercase tracking-wide mb-2">Contact</p>
                <div className="space-y-2">
                  {[
                    { icon: Phone, value: selectedMember.phone },
                    { icon: Mail, value: selectedMember.email },
                    { icon: MapPin, value: selectedMember.city + ', ' + selectedMember.pays },
                  ].map((c, ci) => (
                    <div key={`contact-${ci}`} className="flex items-center gap-2.5 text-sm text-navy-700">
                      <c.icon size={14} className="text-navy-400 shrink-0" />
                      <span>{c.value}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Actions */}
              {(perms.canEdit || perms.canCertify || perms.canManage) && (
                <div className="flex items-center gap-2 pt-2 border-t border-navy-100">
                  {perms.canEdit && (
                    <button className="flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl text-sm font-600 text-blue-600 bg-blue-50 hover:bg-blue-100 transition-all">
                      <Pencil size={14} />
                      Modifier
                    </button>
                  )}
                  {perms.canCertify && (
                    <button className="flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl text-sm font-600 text-green-600 bg-green-50 hover:bg-green-100 transition-all">
                      <BadgeCheck size={14} />
                      Certifier
                    </button>
                  )}
                  {perms.canManage && (
                    <button className="flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl text-sm font-600 text-primary-600 bg-primary-50 hover:bg-primary-100 transition-all">
                      <Shield size={14} />
                      Gérer
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ── Create Modal ── */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-navy-900/50 backdrop-blur-sm animate-fade-in">
          <div className="bg-white rounded-2xl border border-navy-100 card-shadow-lg w-full max-w-md">
            <div className="flex items-center justify-between p-5 border-b border-navy-100">
              <h2 className="text-base font-800 text-navy-900">Ajouter un membre</h2>
              <button onClick={() => setShowCreateModal(false)} className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-500 transition-all">
                <X size={16} />
              </button>
            </div>
            <div className="p-5 space-y-4">
              {[
                { label: 'Nom complet', placeholder: 'Ex: Ahmed Ben Ali', type: 'text' },
                { label: 'Titre / Fonction', placeholder: 'Ex: Entraîneur Principal', type: 'text' },
                { label: 'Email', placeholder: 'membre@exemple.ci', type: 'email' },
                { label: 'Téléphone', placeholder: '+225 XX XX XX XX XX', type: 'tel' },
              ].map((field, fi) => (
                <div key={`field-${fi}`}>
                  <label className="block text-xs font-700 text-navy-600 mb-1.5">{field.label}</label>
                  <input
                    type={field.type}
                    placeholder={field.placeholder}
                    className="w-full px-3 py-2.5 rounded-lg border border-navy-200 text-sm text-navy-700 placeholder-navy-400 focus:outline-none focus:ring-2 focus:ring-primary-300"
                  />
                </div>
              ))}
              <div>
                <label className="block text-xs font-700 text-navy-600 mb-1.5">Rôle</label>
                <select className="w-full px-3 py-2.5 rounded-lg border border-navy-200 text-sm text-navy-700 bg-white focus:outline-none focus:ring-2 focus:ring-primary-300">
                  <option value="Staff Fédéral">Staff Fédéral</option>
                  <option value="Coach">Coach</option>
                  <option value="Arbitre">Arbitre</option>
                </select>
              </div>
              <div className="flex items-center gap-2 pt-2">
                <button onClick={() => setShowCreateModal(false)} className="flex-1 py-2.5 rounded-xl text-sm font-600 text-navy-600 bg-navy-50 hover:bg-navy-100 transition-all">
                  Annuler
                </button>
                <button onClick={() => setShowCreateModal(false)} className="flex-1 py-2.5 rounded-xl text-sm font-600 text-white gradient-orange hover:opacity-90 transition-all">
                  Créer
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

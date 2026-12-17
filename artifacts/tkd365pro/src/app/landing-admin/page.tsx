'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { Image, Type, Users, Megaphone, Plus, Pencil, Trash2, Save, X, Eye, EyeOff, Globe, RefreshCw } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import Icon from '@/components/ui/AppIcon';
import { normalizeExternalUrl } from '@/lib/externalUrl';


type LandingTab = 'content' | 'partners' | 'ads';

interface LandingContent {
  id: string;
  section_key: string;
  section_type: string;
  title: string | null;
  subtitle: string | null;
  body: string | null;
  image_url: string | null;
  image_alt: string | null;
  button_label: string | null;
  button_url: string | null;
  is_active: boolean;
  sort_order: number;
}

interface Partner {
  id: string;
  name: string;
  logo_url: string | null;
  website_url: string | null;
  partner_type: string;
  is_active: boolean;
  sort_order: number;
}

interface Ad {
  id: string;
  title: string;
  description: string | null;
  image_url: string | null;
  link_url: string | null;
  is_active: boolean;
  display_from: string | null;
  display_to: string | null;
  sort_order: number;
}

export default function LandingAdminPage() {
  const supabase = createClient();
  const { toasts, removeToast, success, error: toastError } = useToast();

  const [activeTab, setActiveTab] = useState<LandingTab>('content');
  const [loading, setLoading] = useState(false);

  const [contents, setContents] = useState<LandingContent[]>([]);
  const [partners, setPartners] = useState<Partner[]>([]);
  const [ads, setAds] = useState<Ad[]>([]);

  const [editingContent, setEditingContent] = useState<Partial<LandingContent> | null>(null);
  const [editingPartner, setEditingPartner] = useState<Partial<Partner> | null>(null);
  const [editingAd, setEditingAd] = useState<Partial<Ad> | null>(null);

  const [saving, setSaving] = useState(false);

  const fetchData = useCallback(async () => {
    setLoading(true);
    const [cRes, pRes, aRes] = await Promise.all([
      supabase.from('landing_content').select('*').order('sort_order'),
      supabase.from('landing_partners').select('*').order('sort_order'),
      supabase.from('landing_ads').select('*').order('sort_order'),
    ]);
    if (cRes.data) setContents(cRes.data);
    if (pRes.data) setPartners(pRes.data);
    if (aRes.data) setAds(aRes.data);
    setLoading(false);
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  // ── Content CRUD ──────────────────────────────────────────────────────────
  const saveContent = async () => {
    if (!editingContent) return;
    setSaving(true);
    const payload = {
      section_key: editingContent.section_key || '',
      section_type: editingContent.section_type || 'text',
      title: editingContent.title || null,
      subtitle: editingContent.subtitle || null,
      body: editingContent.body || null,
      image_url: editingContent.image_url || null,
      image_alt: editingContent.image_alt || null,
      button_label: editingContent.button_label || null,
      button_url: editingContent.button_url || null,
      is_active: editingContent.is_active ?? true,
      sort_order: editingContent.sort_order ?? 0,
    };
    let err: unknown = undefined;
    if (editingContent.id) {
      ({ error: err } = await supabase.from('landing_content').update(payload).eq('id', editingContent.id));
    } else {
      ({ error: err } = await supabase.from('landing_content').insert(payload));
    }
    setSaving(false);
    if (err) toastError((err as Error).message);
    else { success('Contenu sauvegardé'); setEditingContent(null); fetchData(); }
  };

  const deleteContent = async (id: string) => {
    const { error: err } = await supabase.from('landing_content').delete().eq('id', id);
    if (err) toastError(err.message);
    else { success('Contenu supprimé'); fetchData(); }
  };

  const toggleContent = async (id: string, is_active: boolean) => {
    await supabase.from('landing_content').update({ is_active: !is_active }).eq('id', id);
    fetchData();
  };

  // ── Partner CRUD ──────────────────────────────────────────────────────────
  const savePartner = async () => {
    if (!editingPartner) return;
    const websiteInput = editingPartner.website_url?.trim() ?? '';
    const websiteUrl = normalizeExternalUrl(websiteInput);
    if (websiteInput && !websiteUrl) {
      toastError('Saisissez une adresse web valide en HTTP ou HTTPS.');
      return;
    }
    setSaving(true);
    const payload = {
      name: editingPartner.name || '',
      logo_url: editingPartner.logo_url || null,
      website_url: websiteUrl,
      partner_type: editingPartner.partner_type || 'partner',
      is_active: editingPartner.is_active ?? true,
      sort_order: editingPartner.sort_order ?? 0,
    };
    let err: unknown = undefined;
    if (editingPartner.id) {
      ({ error: err } = await supabase.from('landing_partners').update(payload).eq('id', editingPartner.id));
    } else {
      ({ error: err } = await supabase.from('landing_partners').insert(payload));
    }
    setSaving(false);
    if (err) toastError((err as Error).message);
    else { success('Partenaire sauvegardé'); setEditingPartner(null); fetchData(); }
  };

  const deletePartner = async (id: string) => {
    const { error: err } = await supabase.from('landing_partners').delete().eq('id', id);
    if (err) toastError(err.message);
    else { success('Partenaire supprimé'); fetchData(); }
  };

  // ── Ad CRUD ───────────────────────────────────────────────────────────────
  const saveAd = async () => {
    if (!editingAd) return;
    setSaving(true);
    const payload = {
      title: editingAd.title || '',
      description: editingAd.description || null,
      image_url: editingAd.image_url || null,
      link_url: editingAd.link_url || null,
      is_active: editingAd.is_active ?? true,
      display_from: editingAd.display_from || null,
      display_to: editingAd.display_to || null,
      sort_order: editingAd.sort_order ?? 0,
    };
    let err: unknown = undefined;
    if (editingAd.id) {
      ({ error: err } = await supabase.from('landing_ads').update(payload).eq('id', editingAd.id));
    } else {
      ({ error: err } = await supabase.from('landing_ads').insert(payload));
    }
    setSaving(false);
    if (err) toastError((err as Error).message);
    else { success('Publicité sauvegardée'); setEditingAd(null); fetchData(); }
  };

  const deleteAd = async (id: string) => {
    const { error: err } = await supabase.from('landing_ads').delete().eq('id', id);
    if (err) toastError(err.message);
    else { success('Publicité supprimée'); fetchData(); }
  };

  const inputClass = 'w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 placeholder-navy-300 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 transition-all bg-white';
  const textareaClass = `${inputClass} resize-none`;

  const tabs: { key: LandingTab; label: string; icon: React.ElementType }[] = [
    { key: 'content', label: 'Contenu & Images', icon: Type },
    { key: 'partners', label: 'Partenaires & Logos', icon: Users },
    { key: 'ads', label: 'Publicités & Affiches', icon: Megaphone },
  ];

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} onRemove={removeToast} />

      {/* Header */}
      <div className="gradient-navy relative overflow-hidden">
        <div className="absolute inset-0 opacity-10">
          <div className="absolute top-0 left-1/4 w-96 h-96 bg-primary-500 rounded-full blur-3xl" />
        </div>
        <div className="relative max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-8">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <div className="flex items-center gap-3 mb-2">
                <div className="p-2 rounded-xl bg-primary-500/20 border border-primary-500/30">
                  <Image size={20} className="text-primary-300" />
                </div>
                <h1 className="text-2xl lg:text-3xl font-800 text-white">Admin Landing Page</h1>
              </div>
              <p className="text-navy-300 text-sm">Gérez le contenu, les images, les partenaires et les publicités de la page d'accueil</p>
            </div>
            <div className="flex items-center gap-2">
              <a href="/" target="_blank" className="flex items-center gap-2 px-4 py-2 rounded-xl bg-white/10 border border-white/20 text-white text-sm font-600 hover:bg-white/20 transition-all">
                <Eye size={14} />
                Voir la page
              </a>
              <button onClick={fetchData} className="flex items-center gap-2 px-4 py-2 rounded-xl bg-white/10 border border-white/20 text-white text-sm font-600 hover:bg-white/20 transition-all">
                <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
                Actualiser
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-6">
        {/* Tabs */}
        <div className="flex flex-wrap gap-2 mb-6">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            return (
              <button key={tab.key} onClick={() => setActiveTab(tab.key)}
                className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-600 transition-all ${activeTab === tab.key ? 'bg-primary-600 text-white shadow-sm' : 'bg-white text-navy-600 border border-navy-200 hover:bg-navy-50'}`}>
                <Icon size={15} />
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* ── Content Tab ── */}
        {activeTab === 'content' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-700 text-navy-800">Sections de contenu</h2>
              <button onClick={() => setEditingContent({ section_type: 'text', is_active: true, sort_order: contents.length + 1 })}
                className="flex items-center gap-2 px-4 py-2 rounded-xl bg-primary-600 text-white text-sm font-600 hover:bg-primary-700 transition-all">
                <Plus size={14} />
                Nouvelle section
              </button>
            </div>

            {/* Edit form */}
            {editingContent && (
              <div className="bg-white rounded-2xl border border-primary-200 p-5 shadow-sm">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="font-700 text-navy-800">{editingContent.id ? 'Modifier la section' : 'Nouvelle section'}</h3>
                  <button onClick={() => setEditingContent(null)} className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400"><X size={16} /></button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-600 text-navy-600 mb-1.5">Clé de section *</label>
                    <input type="text" value={editingContent.section_key || ''} onChange={(e) => setEditingContent({ ...editingContent, section_key: e.target.value })}
                      placeholder="ex: hero, about, stats" className={inputClass} />
                  </div>
                  <div>
                    <label className="block text-xs font-600 text-navy-600 mb-1.5">Type</label>
                    <select value={editingContent.section_type || 'text'} onChange={(e) => setEditingContent({ ...editingContent, section_type: e.target.value })}
                      className={inputClass}>
                      {['text', 'hero', 'stats', 'gallery', 'cta'].map(t => <option key={t} value={t}>{t}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-600 text-navy-600 mb-1.5">Titre</label>
                    <input type="text" value={editingContent.title || ''} onChange={(e) => setEditingContent({ ...editingContent, title: e.target.value })}
                      placeholder="Titre de la section" className={inputClass} />
                  </div>
                  <div>
                    <label className="block text-xs font-600 text-navy-600 mb-1.5">Sous-titre</label>
                    <input type="text" value={editingContent.subtitle || ''} onChange={(e) => setEditingContent({ ...editingContent, subtitle: e.target.value })}
                      placeholder="Sous-titre" className={inputClass} />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-600 text-navy-600 mb-1.5">Contenu / Description</label>
                    <textarea rows={3} value={editingContent.body || ''} onChange={(e) => setEditingContent({ ...editingContent, body: e.target.value })}
                      placeholder="Texte principal de la section..." className={textareaClass} />
                  </div>
                  <div>
                    <label className="block text-xs font-600 text-navy-600 mb-1.5">URL de l'image</label>
                    <input type="url" value={editingContent.image_url || ''} onChange={(e) => setEditingContent({ ...editingContent, image_url: e.target.value })}
                      placeholder="https://..." className={inputClass} />
                  </div>
                  <div>
                    <label className="block text-xs font-600 text-navy-600 mb-1.5">Texte alternatif image</label>
                    <input type="text" value={editingContent.image_alt || ''} onChange={(e) => setEditingContent({ ...editingContent, image_alt: e.target.value })}
                      placeholder="Description de l'image" className={inputClass} />
                  </div>
                  <div>
                    <label className="block text-xs font-600 text-navy-600 mb-1.5">Libellé du bouton</label>
                    <input type="text" value={editingContent.button_label || ''} onChange={(e) => setEditingContent({ ...editingContent, button_label: e.target.value })}
                      placeholder="Ex: En savoir plus" className={inputClass} />
                  </div>
                  <div>
                    <label className="block text-xs font-600 text-navy-600 mb-1.5">URL du bouton</label>
                    <input type="url" value={editingContent.button_url || ''} onChange={(e) => setEditingContent({ ...editingContent, button_url: e.target.value })}
                      placeholder="https://..." className={inputClass} />
                  </div>
                  <div>
                    <label className="block text-xs font-600 text-navy-600 mb-1.5">Ordre d'affichage</label>
                    <input type="number" value={editingContent.sort_order ?? 0} onChange={(e) => setEditingContent({ ...editingContent, sort_order: parseInt(e.target.value) })}
                      className={inputClass} />
                  </div>
                  <div className="flex items-center gap-3 pt-5">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input type="checkbox" checked={editingContent.is_active ?? true} onChange={(e) => setEditingContent({ ...editingContent, is_active: e.target.checked })}
                        className="rounded border-navy-300 text-primary-600 focus:ring-primary-300" />
                      <span className="text-sm text-navy-700 font-600">Section active</span>
                    </label>
                  </div>
                </div>
                <div className="flex justify-end gap-2 mt-4 pt-4 border-t border-navy-100">
                  <button onClick={() => setEditingContent(null)} className="px-4 py-2 rounded-xl border border-navy-200 text-sm text-navy-600 hover:bg-navy-50 transition-all">Annuler</button>
                  <button onClick={saveContent} disabled={saving} className="flex items-center gap-2 px-4 py-2 rounded-xl bg-primary-600 text-white text-sm font-600 hover:bg-primary-700 disabled:opacity-50 transition-all">
                    <Save size={14} />
                    {saving ? 'Sauvegarde...' : 'Sauvegarder'}
                  </button>
                </div>
              </div>
            )}

            {/* Content list */}
            <div className="space-y-3">
              {contents.map((c) => (
                <div key={c.id} className={`bg-white rounded-xl border p-4 flex items-start gap-4 transition-all ${c.is_active ? 'border-navy-100' : 'border-navy-100 opacity-60'}`}>
                  <div className="p-2 rounded-lg bg-navy-50 shrink-0">
                    <Type size={16} className="text-navy-500" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-700 text-navy-800 text-sm">{c.title || c.section_key}</span>
                      <span className="px-2 py-0.5 rounded-full text-xs font-600 bg-navy-100 text-navy-600">{c.section_type}</span>
                      <span className="px-2 py-0.5 rounded-full text-xs font-600 bg-navy-50 text-navy-500 font-mono">{c.section_key}</span>
                      {!c.is_active && <span className="px-2 py-0.5 rounded-full text-xs font-600 bg-gray-100 text-gray-500">Inactif</span>}
                    </div>
                    {c.subtitle && <p className="text-xs text-navy-500 mt-0.5">{c.subtitle}</p>}
                    {c.body && <p className="text-xs text-navy-400 mt-0.5 line-clamp-1">{c.body}</p>}
                    {c.image_url && (
                      <div className="mt-2 flex items-center gap-1.5 text-xs text-blue-600">
                        <Image size={12} />
                        <span className="truncate max-w-xs">{c.image_url}</span>
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button onClick={() => toggleContent(c.id, c.is_active)} className="p-1.5 rounded-lg hover:bg-navy-50 text-navy-400 transition-colors" title={c.is_active ? 'Désactiver' : 'Activer'}>
                      {c.is_active ? <Eye size={14} /> : <EyeOff size={14} />}
                    </button>
                    <button onClick={() => setEditingContent(c)} className="p-1.5 rounded-lg hover:bg-navy-50 text-navy-400 transition-colors">
                      <Pencil size={14} />
                    </button>
                    <button onClick={() => deleteContent(c.id)} className="p-1.5 rounded-lg hover:bg-red-50 text-red-400 transition-colors">
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              ))}
              {contents.length === 0 && !loading && (
                <div className="bg-white rounded-xl border border-navy-100 p-8 text-center text-sm text-navy-400">
                  Aucune section de contenu. Créez votre première section.
                </div>
              )}
            </div>
          </div>
        )}

        {/* ── Partners Tab ── */}
        {activeTab === 'partners' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-700 text-navy-800">Partenaires & Logos</h2>
                <p className="text-xs text-navy-400 mt-0.5">Les logos défilent en bannière sur la landing page</p>
              </div>
              <button onClick={() => setEditingPartner({ partner_type: 'partner', is_active: true, sort_order: partners.length + 1 })}
                className="flex items-center gap-2 px-4 py-2 rounded-xl bg-primary-600 text-white text-sm font-600 hover:bg-primary-700 transition-all">
                <Plus size={14} />
                Ajouter un partenaire
              </button>
            </div>

            {editingPartner && (
              <div className="bg-white rounded-2xl border border-primary-200 p-5 shadow-sm">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="font-700 text-navy-800">{editingPartner.id ? 'Modifier le partenaire' : 'Nouveau partenaire'}</h3>
                  <button onClick={() => setEditingPartner(null)} className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400"><X size={16} /></button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-600 text-navy-600 mb-1.5">Nom *</label>
                    <input type="text" value={editingPartner.name || ''} onChange={(e) => setEditingPartner({ ...editingPartner, name: e.target.value })}
                      placeholder="Nom du partenaire / club" className={inputClass} />
                  </div>
                  <div>
                    <label className="block text-xs font-600 text-navy-600 mb-1.5">Type</label>
                    <select value={editingPartner.partner_type || 'partner'} onChange={(e) => setEditingPartner({ ...editingPartner, partner_type: e.target.value })}
                      className={inputClass}>
                      <option value="partner">Partenaire</option>
                      <option value="club">Club</option>
                      <option value="sponsor">Sponsor</option>
                      <option value="media">Média</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-600 text-navy-600 mb-1.5">URL du logo</label>
                    <input type="url" value={editingPartner.logo_url || ''} onChange={(e) => setEditingPartner({ ...editingPartner, logo_url: e.target.value })}
                      placeholder="https://..." className={inputClass} />
                  </div>
                  <div>
                    <label className="block text-xs font-600 text-navy-600 mb-1.5">Site web</label>
                    <input type="url" value={editingPartner.website_url || ''} onChange={(e) => setEditingPartner({ ...editingPartner, website_url: e.target.value })}
                      placeholder="https://..." className={inputClass} />
                  </div>
                  <div>
                    <label className="block text-xs font-600 text-navy-600 mb-1.5">Ordre</label>
                    <input type="number" value={editingPartner.sort_order ?? 0} onChange={(e) => setEditingPartner({ ...editingPartner, sort_order: parseInt(e.target.value) })}
                      className={inputClass} />
                  </div>
                  <div className="flex items-center gap-3 pt-5">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input type="checkbox" checked={editingPartner.is_active ?? true} onChange={(e) => setEditingPartner({ ...editingPartner, is_active: e.target.checked })}
                        className="rounded border-navy-300 text-primary-600 focus:ring-primary-300" />
                      <span className="text-sm text-navy-700 font-600">Actif (visible dans la bannière)</span>
                    </label>
                  </div>
                </div>
                <div className="flex justify-end gap-2 mt-4 pt-4 border-t border-navy-100">
                  <button onClick={() => setEditingPartner(null)} className="px-4 py-2 rounded-xl border border-navy-200 text-sm text-navy-600 hover:bg-navy-50 transition-all">Annuler</button>
                  <button onClick={savePartner} disabled={saving} className="flex items-center gap-2 px-4 py-2 rounded-xl bg-primary-600 text-white text-sm font-600 hover:bg-primary-700 disabled:opacity-50 transition-all">
                    <Save size={14} />
                    {saving ? 'Sauvegarde...' : 'Sauvegarder'}
                  </button>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {partners.map((p) => {
                const websiteUrl = normalizeExternalUrl(p.website_url);
                return (
                <div key={p.id} className={`bg-white rounded-xl border p-4 ${p.is_active ? 'border-navy-100' : 'border-navy-100 opacity-60'}`}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-3">
                      {p.logo_url ? (
                        <img src={p.logo_url} alt={p.name} className="w-12 h-12 object-contain rounded-lg border border-navy-100" />
                      ) : (
                        <div className="w-12 h-12 rounded-lg bg-navy-50 flex items-center justify-center">
                          <Users size={20} className="text-navy-300" />
                        </div>
                      )}
                      <div>
                        <p className="font-700 text-navy-800 text-sm">{p.name}</p>
                        <span className="px-1.5 py-0.5 rounded text-xs font-600 bg-navy-100 text-navy-600">{p.partner_type}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-1">
                      <button onClick={() => setEditingPartner(p)} className="p-1.5 rounded-lg hover:bg-navy-50 text-navy-400 transition-colors"><Pencil size={13} /></button>
                      <button onClick={() => deletePartner(p.id)} className="p-1.5 rounded-lg hover:bg-red-50 text-red-400 transition-colors"><Trash2 size={13} /></button>
                    </div>
                  </div>
                  {websiteUrl && (
                    <a href={websiteUrl} target="_blank" rel="noopener noreferrer" className="mt-2 flex items-center gap-1 text-xs text-blue-600 hover:underline">
                      <Globe size={11} />{p.website_url}
                    </a>
                  )}
                  {!p.is_active && <p className="mt-1 text-xs text-gray-400">Masqué de la bannière</p>}
                </div>
                );
              })}
              {partners.length === 0 && !loading && (
                <div className="sm:col-span-2 lg:col-span-3 bg-white rounded-xl border border-navy-100 p-8 text-center text-sm text-navy-400">
                  Aucun partenaire. Ajoutez des logos pour la bannière défilante.
                </div>
              )}
            </div>
          </div>
        )}

        {/* ── Ads Tab ── */}
        {activeTab === 'ads' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-700 text-navy-800">Publicités & Affiches d'Événements</h2>
                <p className="text-xs text-navy-400 mt-0.5">Affichez 2-3 événements à venir sous forme de posters</p>
              </div>
              <button onClick={() => setEditingAd({ is_active: true, sort_order: ads.length + 1 })}
                className="flex items-center gap-2 px-4 py-2 rounded-xl bg-primary-600 text-white text-sm font-600 hover:bg-primary-700 transition-all">
                <Plus size={14} />
                Nouvelle publicité
              </button>
            </div>

            {editingAd && (
              <div className="bg-white rounded-2xl border border-primary-200 p-5 shadow-sm">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="font-700 text-navy-800">{editingAd.id ? 'Modifier la publicité' : 'Nouvelle publicité'}</h3>
                  <button onClick={() => setEditingAd(null)} className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400"><X size={16} /></button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-600 text-navy-600 mb-1.5">Titre *</label>
                    <input type="text" value={editingAd.title || ''} onChange={(e) => setEditingAd({ ...editingAd, title: e.target.value })}
                      placeholder="Titre de l'événement / publicité" className={inputClass} />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-600 text-navy-600 mb-1.5">Description</label>
                    <textarea rows={2} value={editingAd.description || ''} onChange={(e) => setEditingAd({ ...editingAd, description: e.target.value })}
                      placeholder="Description courte..." className={textareaClass} />
                  </div>
                  <div>
                    <label className="block text-xs font-600 text-navy-600 mb-1.5">URL de l'affiche / image</label>
                    <input type="url" value={editingAd.image_url || ''} onChange={(e) => setEditingAd({ ...editingAd, image_url: e.target.value })}
                      placeholder="https://..." className={inputClass} />
                  </div>
                  <div>
                    <label className="block text-xs font-600 text-navy-600 mb-1.5">Lien de la publicité</label>
                    <input type="url" value={editingAd.link_url || ''} onChange={(e) => setEditingAd({ ...editingAd, link_url: e.target.value })}
                      placeholder="https://..." className={inputClass} />
                  </div>
                  <div>
                    <label className="block text-xs font-600 text-navy-600 mb-1.5">Afficher du</label>
                    <input type="date" value={editingAd.display_from || ''} onChange={(e) => setEditingAd({ ...editingAd, display_from: e.target.value })}
                      className={inputClass} />
                  </div>
                  <div>
                    <label className="block text-xs font-600 text-navy-600 mb-1.5">Afficher jusqu'au</label>
                    <input type="date" value={editingAd.display_to || ''} onChange={(e) => setEditingAd({ ...editingAd, display_to: e.target.value })}
                      className={inputClass} />
                  </div>
                  <div>
                    <label className="block text-xs font-600 text-navy-600 mb-1.5">Ordre</label>
                    <input type="number" value={editingAd.sort_order ?? 0} onChange={(e) => setEditingAd({ ...editingAd, sort_order: parseInt(e.target.value) })}
                      className={inputClass} />
                  </div>
                  <div className="flex items-center gap-3 pt-5">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input type="checkbox" checked={editingAd.is_active ?? true} onChange={(e) => setEditingAd({ ...editingAd, is_active: e.target.checked })}
                        className="rounded border-navy-300 text-primary-600 focus:ring-primary-300" />
                      <span className="text-sm text-navy-700 font-600">Publicité active</span>
                    </label>
                  </div>
                </div>
                <div className="flex justify-end gap-2 mt-4 pt-4 border-t border-navy-100">
                  <button onClick={() => setEditingAd(null)} className="px-4 py-2 rounded-xl border border-navy-200 text-sm text-navy-600 hover:bg-navy-50 transition-all">Annuler</button>
                  <button onClick={saveAd} disabled={saving} className="flex items-center gap-2 px-4 py-2 rounded-xl bg-primary-600 text-white text-sm font-600 hover:bg-primary-700 disabled:opacity-50 transition-all">
                    <Save size={14} />
                    {saving ? 'Sauvegarde...' : 'Sauvegarder'}
                  </button>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {ads.map((ad) => (
                <div key={ad.id} className={`bg-white rounded-xl border overflow-hidden ${ad.is_active ? 'border-navy-100' : 'border-navy-100 opacity-60'}`}>
                  {ad.image_url ? (
                    <img src={ad.image_url} alt={ad.title} className="w-full h-40 object-cover" />
                  ) : (
                    <div className="w-full h-40 bg-navy-50 flex items-center justify-center">
                      <Megaphone size={32} className="text-navy-200" />
                    </div>
                  )}
                  <div className="p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-700 text-navy-800 text-sm">{ad.title}</p>
                        {ad.description && <p className="text-xs text-navy-500 mt-0.5 line-clamp-2">{ad.description}</p>}
                        {(ad.display_from || ad.display_to) && (
                          <p className="text-xs text-navy-400 mt-1">{ad.display_from} → {ad.display_to}</p>
                        )}
                        {!ad.is_active && <span className="text-xs text-gray-400">Inactif</span>}
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button onClick={() => setEditingAd(ad)} className="p-1.5 rounded-lg hover:bg-navy-50 text-navy-400 transition-colors"><Pencil size={13} /></button>
                        <button onClick={() => deleteAd(ad.id)} className="p-1.5 rounded-lg hover:bg-red-50 text-red-400 transition-colors"><Trash2 size={13} /></button>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
              {ads.length === 0 && !loading && (
                <div className="sm:col-span-2 lg:col-span-3 bg-white rounded-xl border border-navy-100 p-8 text-center text-sm text-navy-400">
                  Aucune publicité. Ajoutez des affiches d'événements à venir.
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

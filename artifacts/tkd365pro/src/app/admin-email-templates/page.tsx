'use client';
import React, { useState, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { COUNTRY_PROFILE } from '@/lib/countryProfile';
import { getSiteUrl } from '@/lib/siteUrl';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { Mail, Eye, Edit2, Save, RefreshCw, ChevronDown, Copy, Plus, Trash2, Tag, AlertCircle } from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

interface EmailTemplate {
  id: string;
  name: string;
  alertType: string;
  subject: string;
  title: string;
  body: string;
  accentColor: string;
  isDefault: boolean;
}

interface Placeholder {
  key: string;
  label: string;
  example: string;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const ALERT_TYPES = [
  { value: 'federation_event', label: 'Événement Fédéral', color: '#f97316' },
  { value: 'formation_registration', label: 'Inscription Formation', color: '#3b82f6' },
  { value: 'designation_assignment', label: 'Désignation Arbitre', color: '#8b5cf6' },
  { value: 'schedule_change', label: 'Modification Calendrier', color: '#ef4444' },
  { value: 'athlete_certified', label: 'Certification Athlète', color: '#16a34a' },
  { value: 'grade_passage_approved', label: 'Passage de Grade', color: '#0ea5e9' },
  { value: 'event_registration_confirmation', label: 'Confirmation Inscription', color: '#10b981' },
  { value: 'match_assignment', label: 'Résultat de Match', color: '#f59e0b' },
  { value: 'training_reminder', label: 'Rappel Entraînement', color: '#6366f1' },
  { value: 'roster_change', label: 'Changement Effectif', color: '#ec4899' },
  { value: 'account_credentials', label: 'Identifiants de Compte', color: '#1e3a5f' },
];

const PLACEHOLDERS: Placeholder[] = [
  { key: '{{recipientName}}', label: 'Nom du destinataire', example: 'Ahmed Ben Ali' },
  { key: '{{recipientEmail}}', label: 'Email du destinataire', example: 'contact@club.ci' },
  { key: '{{eventName}}', label: 'Nom de l\'événement', example: 'Championnat National 2026' },
  { key: '{{eventDate}}', label: 'Date de l\'événement', example: '15 mai 2026' },
  { key: '{{eventLocation}}', label: 'Lieu de l\'événement', example: 'Commune à confirmer' },
  { key: '{{competitionName}}', label: 'Nom de la compétition', example: 'Open National Kyorugi' },
  { key: '{{athleteName}}', label: 'Nom de l\'athlète', example: 'Sami Trabelsi' },
  { key: '{{clubName}}', label: 'Nom du club', example: '[Nom du club affilié]' },
  { key: '{{category}}', label: 'Catégorie', example: '-68kg Senior' },
  { key: '{{grade}}', label: 'Grade / Ceinture', example: 'Ceinture Noire 1er Dan' },
  { key: '{{assignedRole}}', label: 'Rôle assigné', example: 'Arbitre Central' },
  { key: '{{loginUrl}}', label: 'Lien de connexion', example: getSiteUrl('/sign-up-login-screen') },
  { key: '{{tempPassword}}', label: 'Mot de passe temporaire', example: 'TKD@2026!' },
  { key: '{{federationName}}', label: 'Nom de la fédération', example: COUNTRY_PROFILE.federation.name },
  { key: '{{currentYear}}', label: 'Année courante', example: '2026' },
];

const DEFAULT_TEMPLATES: EmailTemplate[] = [
  {
    id: 'tpl-1',
    name: 'Événement Fédéral',
    alertType: 'federation_event',
    subject: '[TKD] Nouvel événement : {{eventName}}',
    title: 'Nouvel événement fédéral',
    body: 'Bonjour {{recipientName}},\n\nUn nouvel événement a été créé sur la plateforme TKD.\n\nÉvénement : {{eventName}}\nDate : {{eventDate}}\nLieu : {{eventLocation}}\n\nVeuillez consulter la plateforme pour plus de détails.',
    accentColor: '#f97316',
    isDefault: true,
  },
  {
    id: 'tpl-2',
    name: 'Identifiants de Compte',
    alertType: 'account_credentials',
    subject: '[TKD] Vos identifiants de connexion — {{federationName}}',
    title: 'Bienvenue sur TKD365 pro',
    body: 'Bonjour {{recipientName}},\n\nVotre compte a été créé sur la plateforme TKD.\n\nEmail : {{recipientEmail}}\nMot de passe temporaire : {{tempPassword}}\n\nConnectez-vous ici : {{loginUrl}}\n\nVeuillez changer votre mot de passe lors de votre première connexion.',
    accentColor: '#1e3a5f',
    isDefault: true,
  },
  {
    id: 'tpl-3',
    name: 'Désignation Arbitre',
    alertType: 'designation_assignment',
    subject: '[TKD] Désignation : {{competitionName}}',
    title: 'Désignation d\'arbitre',
    body: 'Bonjour {{recipientName}},\n\nVous avez été désigné(e) pour la compétition suivante.\n\nCompétition : {{competitionName}}\nRôle : {{assignedRole}}\nDate : {{eventDate}}\nLieu : {{eventLocation}}\n\nMerci de confirmer votre disponibilité sur la plateforme.',
    accentColor: '#8b5cf6',
    isDefault: true,
  },
  {
    id: 'tpl-4',
    name: 'Certification Athlète',
    alertType: 'athlete_certified',
    subject: '[TKD] Félicitations {{athleteName}} — {{grade}}',
    title: 'Certification de grade',
    body: 'Bonjour {{recipientName}},\n\nNous avons le plaisir de vous informer que {{athleteName}} du club {{clubName}} vient d\'être certifié(e) pour le grade suivant :\n\nGrade obtenu : {{grade}}\nCatégorie : {{category}}\n\nFélicitations à l\'athlète et à son club !',
    accentColor: '#16a34a',
    isDefault: true,
  },
];

// ─── Build Preview HTML ───────────────────────────────────────────────────────

function buildPreviewHtml(template: EmailTemplate, sampleValues: Record<string, string>): string {
  const replacePlaceholders = (text: string) => {
    let result = text;
    PLACEHOLDERS.forEach((p) => {
      result = result.split(p.key).join(sampleValues[p.key] || p.example);
    });
    return result;
  };

  const subject = replacePlaceholders(template.subject);
  const title = replacePlaceholders(template.title);
  const body = replacePlaceholders(template.body);
  const color = template.accentColor;

  return `<!DOCTYPE html>
<html lang="fr">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${subject}</title></head>
<body style="margin:0;padding:0;background:#f1f5f9;font-family:Arial,sans-serif">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#f1f5f9;padding:24px 12px">
    <tr><td align="center">
      <table width="560" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:16px;overflow:hidden;box-shadow:0 4px 24px rgba(0,0,0,0.08);max-width:100%">
        <tr>
          <td style="background:#1e3a5f;padding:20px 28px;text-align:center">
            <p style="margin:0;font-size:20px;font-weight:800;color:#ffffff;letter-spacing:-0.5px">🥋 TKD365 pro</p>
            <p style="margin:4px 0 0;font-size:11px;color:#94a3b8">${COUNTRY_PROFILE.federation.name}</p>
          </td>
        </tr>
        <tr>
          <td style="padding:20px 28px 0;text-align:center">
            <span style="display:inline-block;background:${color}1a;color:${color};border:1px solid ${color}33;border-radius:999px;padding:4px 16px;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.5px">
              ${title}
            </span>
          </td>
        </tr>
        <tr>
          <td style="padding:18px 28px 24px">
            <p style="margin:0;font-size:14px;color:#1e3a5f;line-height:1.7;white-space:pre-line">${body.replace(/\n/g, '<br>')}</p>
          </td>
        </tr>
        <tr>
          <td style="padding:16px 28px;border-top:1px solid #e2e8f0;text-align:center">
            <p style="margin:0;font-size:10px;color:#94a3b8">Cet email a été envoyé automatiquement par TKD365 pro.</p>
            <p style="margin:4px 0 0;font-size:10px;color:#94a3b8">© ${new Date().getFullYear()} ${COUNTRY_PROFILE.federation.name}</p>
          </td>
        </tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function AdminEmailTemplatesPage() {
  const { success, error, toasts, removeToast } = useToast();

  const [templates, setTemplates] = useState<EmailTemplate[]>(DEFAULT_TEMPLATES);
  const [selectedId, setSelectedId] = useState<string>(DEFAULT_TEMPLATES[0].id);
  const [editMode, setEditMode] = useState(false);
  const [previewMode, setPreviewMode] = useState<'desktop' | 'mobile'>('desktop');
  const [showPlaceholders, setShowPlaceholders] = useState(false);
  const [saving, setSaving] = useState(false);

  // Edit form state
  const [editForm, setEditForm] = useState<EmailTemplate | null>(null);

  const selectedTemplate = templates.find((t) => t.id === selectedId) || templates[0] || DEFAULT_TEMPLATES[0];

  const startEdit = () => {
    setEditForm({ ...selectedTemplate });
    setEditMode(true);
  };

  const cancelEdit = () => {
    setEditForm(null);
    setEditMode(false);
  };

  const saveTemplate = async () => {
    if (!editForm) return;
    if (!editForm.subject.trim() || !editForm.body.trim()) {
      error('Le sujet et le corps du message sont requis.');
      return;
    }
    setSaving(true);
    await new Promise((r) => setTimeout(r, 600)); // simulate save
    setTemplates((prev) => prev.map((t) => t.id === editForm.id ? editForm : t));
    setEditMode(false);
    setEditForm(null);
    setSaving(false);
    success('Modèle d\'email sauvegardé avec succès.');
  };

  const addNewTemplate = () => {
    const newTpl: EmailTemplate = {
      id: `tpl-${Date.now()}`,
      name: 'Nouveau modèle',
      alertType: 'federation_event',
      subject: '[TKD] {{eventName}}',
      title: 'Notification TKD',
      body: 'Bonjour {{recipientName}},\n\nVotre message ici.',
      accentColor: '#f97316',
      isDefault: false,
    };
    setTemplates((prev) => [...prev, newTpl]);
    setSelectedId(newTpl.id);
    setEditForm({ ...newTpl });
    setEditMode(true);
  };

  const deleteTemplate = (id: string) => {
    const tpl = templates.find((t) => t.id === id);
    if (tpl?.isDefault) { error('Les modèles par défaut ne peuvent pas être supprimés.'); return; }
    setTemplates((prev) => prev.filter((t) => t.id !== id));
    setSelectedId(templates[0].id);
    success('Modèle supprimé.');
  };

  const insertPlaceholder = (key: string) => {
    if (!editForm) return;
    setEditForm((prev) => prev ? { ...prev, body: prev.body + key } : prev);
  };

  const copyPlaceholder = (key: string) => {
    navigator.clipboard.writeText(key).then(() => success(`Copié : ${key}`));
  };

  const currentForm = editMode ? editForm! : selectedTemplate;
  const previewHtml = currentForm ? buildPreviewHtml(currentForm, {}) : '';

  const alertTypeConfig = currentForm ? ALERT_TYPES.find((a) => a.value === currentForm.alertType) : undefined;

  return (
    <div className="min-h-screen bg-navy-50">
      <TopBar />
      <div className="max-w-7xl mx-auto px-4 py-6 lg:px-8 lg:py-8">

        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl gradient-orange flex items-center justify-center shrink-0">
              <Mail size={20} className="text-white" />
            </div>
            <div>
              <h1 className="text-xl lg:text-2xl font-800 text-navy-900">Modèles d'Emails</h1>
              <p className="text-xs lg:text-sm text-navy-500">Personnaliser les templates de notifications et d'alertes</p>
            </div>
          </div>
          <button
            onClick={addNewTemplate}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl gradient-orange text-white text-sm font-600 hover:opacity-90 transition-all touch-manipulation min-h-[44px]"
          >
            <Plus size={15} />
            Nouveau modèle
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">

          {/* Template List */}
          <div className="lg:col-span-1">
            <div className="bg-white rounded-2xl border border-navy-100 card-shadow-sm overflow-hidden">
              <div className="px-4 py-3 border-b border-navy-100 bg-navy-50/30">
                <p className="text-xs font-700 uppercase tracking-wider text-navy-500">Modèles disponibles</p>
              </div>
              <div className="divide-y divide-navy-50">
                {templates.map((tpl) => {
                  const typeConfig = ALERT_TYPES.find((a) => a.value === tpl.alertType);
                  const isSelected = tpl.id === selectedId;
                  return (
                    <button
                      key={tpl.id}
                      onClick={() => { setSelectedId(tpl.id); if (editMode) cancelEdit(); }}
                      className={`w-full text-left px-4 py-3.5 transition-colors touch-manipulation ${isSelected ? 'bg-primary-50 border-l-2 border-primary-500' : 'hover:bg-navy-50/50'}`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 mb-0.5">
                            <div className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: typeConfig?.color || '#f97316' }} />
                            <p className={`text-sm font-600 truncate ${isSelected ? 'text-primary-700' : 'text-navy-800'}`}>{tpl.name}</p>
                          </div>
                          <p className="text-xs text-navy-400 truncate pl-4">{tpl.subject}</p>
                          {tpl.isDefault && (
                            <span className="ml-4 mt-1 inline-block text-xs font-600 px-1.5 py-0.5 rounded bg-navy-100 text-navy-500">Défaut</span>
                          )}
                        </div>
                        {!tpl.isDefault && (
                          <button
                            onClick={(e) => { e.stopPropagation(); deleteTemplate(tpl.id); }}
                            className="p-1.5 rounded-lg hover:bg-red-50 text-navy-300 hover:text-red-500 transition-colors touch-manipulation shrink-0"
                          >
                            <Trash2 size={13} />
                          </button>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Placeholders Panel */}
            <div className="mt-4 bg-white rounded-2xl border border-navy-100 card-shadow-sm overflow-hidden">
              <button
                onClick={() => setShowPlaceholders(!showPlaceholders)}
                className="w-full flex items-center justify-between px-4 py-3 touch-manipulation"
              >
                <div className="flex items-center gap-2">
                  <Tag size={14} className="text-primary-500" />
                  <p className="text-sm font-600 text-navy-700">Variables dynamiques</p>
                </div>
                <ChevronDown size={14} className={`text-navy-400 transition-transform ${showPlaceholders ? 'rotate-180' : ''}`} />
              </button>
              {showPlaceholders && (
                <div className="border-t border-navy-100 divide-y divide-navy-50 max-h-64 overflow-y-auto">
                  {PLACEHOLDERS.map((p) => (
                    <div key={p.key} className="flex items-center justify-between px-4 py-2.5 gap-2">
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-700 font-mono text-primary-600 truncate">{p.key}</p>
                        <p className="text-xs text-navy-400 truncate">{p.label}</p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {editMode && (
                          <button
                            onClick={() => insertPlaceholder(p.key)}
                            className="p-1.5 rounded-lg bg-primary-50 text-primary-600 hover:bg-primary-100 transition-colors touch-manipulation"
                            title="Insérer"
                          >
                            <Plus size={12} />
                          </button>
                        )}
                        <button
                          onClick={() => copyPlaceholder(p.key)}
                          className="p-1.5 rounded-lg hover:bg-navy-100 text-navy-400 hover:text-navy-600 transition-colors touch-manipulation"
                          title="Copier"
                        >
                          <Copy size={12} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Editor + Preview */}
          <div className="lg:col-span-2 space-y-4">

            {/* Editor */}
            <div className="bg-white rounded-2xl border border-navy-100 card-shadow-sm overflow-hidden">
              <div className="flex items-center justify-between px-5 py-3.5 border-b border-navy-100 bg-navy-50/30">
                <div className="flex items-center gap-2">
                  <Edit2 size={14} className="text-navy-500" />
                  <p className="text-sm font-700 text-navy-700">
                    {editMode ? 'Édition du modèle' : 'Détails du modèle'}
                  </p>
                  {alertTypeConfig && (
                    <span className="text-xs font-600 px-2 py-0.5 rounded-full border"
                      style={{ backgroundColor: `${alertTypeConfig.color}1a`, color: alertTypeConfig.color, borderColor: `${alertTypeConfig.color}33` }}>
                      {alertTypeConfig.label}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  {editMode ? (
                    <>
                      <button onClick={cancelEdit} className="px-3 py-2 rounded-xl border border-navy-200 text-xs font-600 text-navy-600 hover:bg-navy-50 transition-colors touch-manipulation min-h-[36px]">
                        Annuler
                      </button>
                      <button
                        onClick={saveTemplate}
                        disabled={saving}
                        className="flex items-center gap-1.5 px-3 py-2 rounded-xl gradient-orange text-white text-xs font-600 hover:opacity-90 transition-all disabled:opacity-60 touch-manipulation min-h-[36px]"
                      >
                        {saving ? <RefreshCw size={12} className="animate-spin" /> : <Save size={12} />}
                        Sauvegarder
                      </button>
                    </>
                  ) : (
                    <button onClick={startEdit} className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-navy-200 text-xs font-600 text-navy-600 hover:bg-navy-50 transition-colors touch-manipulation min-h-[36px]">
                      <Edit2 size={12} />
                      Modifier
                    </button>
                  )}
                </div>
              </div>

              <div className="p-5 space-y-4">
                {/* Template name */}
                <div>
                  <label className="block text-xs font-700 text-navy-600 mb-1.5 uppercase tracking-wider">Nom du modèle</label>
                  {editMode ? (
                    <input
                      type="text"
                      value={editForm?.name || ''}
                      onChange={(e) => setEditForm((p) => p ? { ...p, name: e.target.value } : p)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 transition-all"
                    />
                  ) : (
                    <p className="text-sm font-600 text-navy-800 px-3.5 py-2.5 bg-navy-50 rounded-xl">{currentForm.name}</p>
                  )}
                </div>

                {/* Alert type */}
                <div>
                  <label className="block text-xs font-700 text-navy-600 mb-1.5 uppercase tracking-wider">Type d'alerte</label>
                  {editMode ? (
                    <div className="relative">
                      <select
                        value={editForm?.alertType || ''}
                        onChange={(e) => {
                          const cfg = ALERT_TYPES.find((a) => a.value === e.target.value);
                          setEditForm((p) => p ? { ...p, alertType: e.target.value, accentColor: cfg?.color || p.accentColor } : p);
                        }}
                        className="w-full appearance-none pl-3.5 pr-8 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-700 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white"
                      >
                        {ALERT_TYPES.map((a) => <option key={a.value} value={a.value}>{a.label}</option>)}
                      </select>
                      <ChevronDown size={13} className="absolute right-3 top-1/2 -translate-y-1/2 text-navy-400 pointer-events-none" />
                    </div>
                  ) : (
                    <p className="text-sm text-navy-700 px-3.5 py-2.5 bg-navy-50 rounded-xl">{alertTypeConfig?.label || currentForm.alertType}</p>
                  )}
                </div>

                {/* Subject */}
                <div>
                  <label className="block text-xs font-700 text-navy-600 mb-1.5 uppercase tracking-wider">
                    Sujet de l'email <span className="text-red-500">*</span>
                  </label>
                  {editMode ? (
                    <input
                      type="text"
                      value={editForm?.subject || ''}
                      onChange={(e) => setEditForm((p) => p ? { ...p, subject: e.target.value } : p)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 transition-all"
                      placeholder="[TKD] Sujet de l'email..."
                    />
                  ) : (
                    <p className="text-sm text-navy-700 px-3.5 py-2.5 bg-navy-50 rounded-xl font-mono">{currentForm.subject}</p>
                  )}
                </div>

                {/* Title badge */}
                <div>
                  <label className="block text-xs font-700 text-navy-600 mb-1.5 uppercase tracking-wider">Titre du badge</label>
                  {editMode ? (
                    <input
                      type="text"
                      value={editForm?.title || ''}
                      onChange={(e) => setEditForm((p) => p ? { ...p, title: e.target.value } : p)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 transition-all"
                      placeholder="Titre affiché dans le badge coloré..."
                    />
                  ) : (
                    <p className="text-sm text-navy-700 px-3.5 py-2.5 bg-navy-50 rounded-xl">{currentForm.title}</p>
                  )}
                </div>

                {/* Body */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-700 text-navy-600 uppercase tracking-wider">
                      Corps du message <span className="text-red-500">*</span>
                    </label>
                    {editMode && (
                      <span className="text-xs text-navy-400">Utilisez les variables ci-contre pour personnaliser</span>
                    )}
                  </div>
                  {editMode ? (
                    <textarea
                      value={editForm?.body || ''}
                      onChange={(e) => setEditForm((p) => p ? { ...p, body: e.target.value } : p)}
                      rows={8}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 transition-all resize-y font-mono leading-relaxed"
                      placeholder="Corps de l'email... Utilisez {{recipientName}}, {{eventName}}, etc."
                    />
                  ) : (
                    <pre className="text-sm text-navy-700 px-3.5 py-2.5 bg-navy-50 rounded-xl whitespace-pre-wrap font-sans leading-relaxed">{currentForm.body}</pre>
                  )}
                </div>

                {/* Accent color */}
                {editMode && (
                  <div>
                    <label className="block text-xs font-700 text-navy-600 mb-1.5 uppercase tracking-wider">Couleur d'accentuation</label>
                    <div className="flex items-center gap-3">
                      <input
                        type="color"
                        value={editForm?.accentColor || '#f97316'}
                        onChange={(e) => setEditForm((p) => p ? { ...p, accentColor: e.target.value } : p)}
                        className="w-10 h-10 rounded-lg border border-navy-200 cursor-pointer touch-manipulation"
                      />
                      <span className="text-sm font-mono text-navy-600">{editForm?.accentColor}</span>
                      <div className="flex gap-2 flex-wrap">
                        {ALERT_TYPES.map((a) => (
                          <button
                            key={a.value}
                            onClick={() => setEditForm((p) => p ? { ...p, accentColor: a.color } : p)}
                            className="w-6 h-6 rounded-full border-2 border-white shadow-sm touch-manipulation"
                            style={{ backgroundColor: a.color }}
                            title={a.label}
                          />
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Live Preview */}
            <div className="bg-white rounded-2xl border border-navy-100 card-shadow-sm overflow-hidden">
              <div className="flex items-center justify-between px-5 py-3.5 border-b border-navy-100 bg-navy-50/30">
                <div className="flex items-center gap-2">
                  <Eye size={14} className="text-navy-500" />
                  <p className="text-sm font-700 text-navy-700">Aperçu en direct</p>
                </div>
                <div className="flex items-center gap-1 p-1 bg-navy-100 rounded-lg">
                  <button
                    onClick={() => setPreviewMode('desktop')}
                    className={`px-2.5 py-1 rounded-md text-xs font-600 transition-all touch-manipulation ${previewMode === 'desktop' ? 'bg-white text-navy-800 shadow-sm' : 'text-navy-500'}`}
                  >
                    Bureau
                  </button>
                  <button
                    onClick={() => setPreviewMode('mobile')}
                    className={`px-2.5 py-1 rounded-md text-xs font-600 transition-all touch-manipulation ${previewMode === 'mobile' ? 'bg-white text-navy-800 shadow-sm' : 'text-navy-500'}`}
                  >
                    Mobile
                  </button>
                </div>
              </div>
              <div className="p-4 bg-slate-100 flex justify-center">
                <div
                  className={`bg-white rounded-xl overflow-hidden shadow-md transition-all ${previewMode === 'mobile' ? 'w-full max-w-sm' : 'w-full'}`}
                  style={{ minHeight: 300 }}
                >
                  <iframe
                    srcDoc={previewHtml}
                    className="w-full border-0"
                    style={{ height: 480 }}
                    title="Email preview"
                    sandbox="allow-same-origin"
                  />
                </div>
              </div>
              <div className="px-5 py-3 border-t border-navy-100 bg-navy-50/20">
                <div className="flex items-center gap-2">
                  <AlertCircle size={12} className="text-amber-500 shrink-0" />
                  <p className="text-xs text-navy-500">
                    L'aperçu utilise des valeurs d'exemple pour les variables dynamiques. Les vraies valeurs seront injectées lors de l'envoi.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
      <ToastContainer toasts={toasts} onRemove={removeToast} />
    </div>
  );
}

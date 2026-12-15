'use client';
import React, { useState, useEffect } from 'react';
import Link from '@/lib/next-compat/link';
import { ChevronLeft, ChevronRight, CheckCircle2, AlertCircle, Loader2, Calendar, MapPin, Users, ArrowRight } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';


// ─── Types ────────────────────────────────────────────────────────────────────

interface Event {
  id: string;
  title: string;
  type: 'Kyorugi' | 'Poomsae' | 'Casse';
  date: string;
  city: string;
  venue: string;
  level: 'Local' | 'Régional' | 'National' | 'International';
  spots: number;
  registered: number;
  color: string;
}

interface Athlete {
  id: string;
  firstName: string;
  lastName: string;
  beltGrade: string;
  weightCategory: string;
  ageCategory: string;
  gender: 'M' | 'F';
}

interface RegistrationData {
  eventId: string;
  athletes: string[];
  clubName: string;
  contactEmail: string;
  contactPhone: string;
  notes: string;
}

// ─── Components ────────────────────────────────────────────────────────────────

function StepIndicator({ currentStep, totalSteps, stepLabels }: { currentStep: number; totalSteps: number; stepLabels: string[] }) {
  return (
    <div className="mb-8">
      {/* Mobile: compact dots */}
      <div className="flex items-center justify-between sm:hidden mb-2">
        {Array.from({ length: totalSteps }).map((_, i) => (
          <React.Fragment key={i}>
            <div
              className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-700 transition-all duration-300 ${
                i < currentStep
                  ? 'bg-orange-500 text-white'
                  : i === currentStep
                  ? 'bg-orange-100 text-orange-600 ring-2 ring-orange-300' :'bg-slate-100 text-slate-400'
              }`}
            >
              {i < currentStep ? <CheckCircle2 size={16} /> : i + 1}
            </div>
            {i < totalSteps - 1 && (
              <div className={`flex-1 h-1 mx-1 rounded-full transition-all duration-300 ${i < currentStep - 1 ? 'bg-orange-500' : 'bg-slate-200'}`} />
            )}
          </React.Fragment>
        ))}
      </div>
      <p className="text-center text-xs text-slate-500 sm:hidden">{stepLabels[currentStep]}</p>

      {/* Desktop: full labels */}
      <div className="hidden sm:flex items-center justify-between">
        {Array.from({ length: totalSteps }).map((_, i) => (
          <React.Fragment key={i}>
            <div className="flex flex-col items-center gap-1">
              <div
                className={`w-10 h-10 rounded-full flex items-center justify-center text-sm font-700 transition-all duration-300 ${
                  i < currentStep
                    ? 'bg-orange-500 text-white'
                    : i === currentStep
                    ? 'bg-orange-100 text-orange-600 ring-2 ring-orange-300' :'bg-slate-100 text-slate-400'
                }`}
              >
                {i < currentStep ? <CheckCircle2 size={20} /> : i + 1}
              </div>
              <span className={`text-xs font-500 ${i === currentStep ? 'text-orange-600' : 'text-slate-400'}`}>
                {stepLabels[i]}
              </span>
            </div>
            {i < totalSteps - 1 && (
              <div className={`flex-1 h-1 mx-2 rounded-full mb-4 transition-all duration-300 ${i < currentStep - 1 ? 'bg-orange-500' : 'bg-slate-200'}`} />
            )}
          </React.Fragment>
        ))}
      </div>
    </div>
  );
}

function EventSelectionStep({
  events,
  selectedEventId,
  onSelect,
}: {
  events: Event[];
  selectedEventId: string | null;
  onSelect: (eventId: string) => void;
}) {
  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl sm:text-2xl font-800 text-slate-800 mb-2">Sélectionnez un événement</h2>
        <p className="text-slate-500 text-sm">Choisissez l&apos;événement auquel vous souhaitez inscrire vos athlètes</p>
      </div>
      <div className="grid grid-cols-1 gap-4">
        {events.map((event) => {
          const pct = Math.round((event.registered / event.spots) * 100);
          const isSelected = selectedEventId === event.id;
          return (
            <button
              key={event.id}
              onClick={() => onSelect(event.id)}
              className={`p-5 rounded-2xl border-2 transition-all duration-300 text-left min-h-[80px] ${
                isSelected
                  ? 'border-orange-500 bg-orange-50 shadow-lg'
                  : 'border-slate-200 bg-white hover:border-orange-200 hover:shadow-md'
              }`}
            >
              <div className="flex items-start justify-between gap-3 mb-3">
                <div>
                  <span className={`inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-600 bg-gradient-to-r ${event.color} text-white`}>
                    {event.type}
                  </span>
                </div>
                {isSelected && <CheckCircle2 size={20} className="text-orange-500 shrink-0" />}
              </div>
              <h3 className="text-sm font-700 text-slate-800 mb-2">{event.title}</h3>
              <div className="space-y-1.5 mb-3 text-xs text-slate-500">
                <div className="flex items-center gap-2">
                  <Calendar size={12} className="text-orange-400 shrink-0" />
                  {event.date}
                </div>
                <div className="flex items-center gap-2">
                  <MapPin size={12} className="text-teal-500 shrink-0" />
                  {event.venue}, {event.city}
                </div>
              </div>
              <div className="pt-3 border-t border-slate-100">
                <div className="flex justify-between text-xs mb-1.5">
                  <span className="text-slate-500 font-500">{event.registered} inscrits</span>
                  <span className="text-slate-400">{event.spots} places</span>
                </div>
                <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className={`h-full bg-gradient-to-r ${event.color} rounded-full`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function AthleteSelectionStep({
  athletes,
  selectedAthleteIds,
  onToggle,
}: {
  athletes: Athlete[];
  selectedAthleteIds: string[];
  onToggle: (athleteId: string) => void;
}) {
  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl sm:text-2xl font-800 text-slate-800 mb-2">Sélectionnez les athlètes</h2>
        <p className="text-slate-500 text-sm">Choisissez les athlètes à inscrire à cet événement</p>
      </div>
      <div className="space-y-3">
        {athletes.map((athlete) => {
          const isSelected = selectedAthleteIds.includes(athlete.id);
          return (
            <button
              key={athlete.id}
              onClick={() => onToggle(athlete.id)}
              className={`w-full p-4 rounded-xl border-2 transition-all duration-300 text-left flex items-center gap-3 min-h-[64px] ${
                isSelected
                  ? 'border-orange-500 bg-orange-50' :'border-slate-200 bg-white hover:border-orange-200'
              }`}
            >
              <div
                className={`w-6 h-6 rounded border-2 flex items-center justify-center transition-all duration-300 shrink-0 ${
                  isSelected ? 'bg-orange-500 border-orange-500' : 'border-slate-300'
                }`}
              >
                {isSelected && <CheckCircle2 size={16} className="text-white" />}
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-sm font-700 text-slate-800">
                  {athlete.firstName} {athlete.lastName}
                </div>
                <div className="text-xs text-slate-500 mt-0.5">
                  {athlete.beltGrade} • {athlete.weightCategory} • {athlete.ageCategory}
                </div>
              </div>
              <span className="text-xs font-600 text-slate-400 bg-slate-100 px-2 py-1 rounded shrink-0">
                {athlete.gender === 'M' ? 'Homme' : 'Femme'}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function ConfirmationStep({
  event,
  athletes,
  registrationData,
  onDataChange,
}: {
  event: Event | null;
  athletes: Athlete[];
  registrationData: RegistrationData;
  onDataChange: (data: Partial<RegistrationData>) => void;
}) {
  const selectedAthletes = athletes.filter((a) => registrationData.athletes.includes(a.id));
  const inputClass = 'w-full px-4 py-3 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500 min-h-[48px]';

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl sm:text-2xl font-800 text-slate-800 mb-2">Confirmez votre inscription</h2>
        <p className="text-slate-500 text-sm">Vérifiez les détails avant de soumettre</p>
      </div>

      {/* Event Summary */}
      {event && (
        <div className="p-4 rounded-2xl border border-slate-200 bg-slate-50">
          <h3 className="text-sm font-700 text-slate-800 mb-3">Événement sélectionné</h3>
          <div className="space-y-2">
            <div className="flex items-start justify-between gap-2 flex-wrap">
              <span className="text-sm text-slate-600">{event.title}</span>
              <span className={`inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-600 bg-gradient-to-r ${event.color} text-white shrink-0`}>
                {event.type}
              </span>
            </div>
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <Calendar size={12} className="shrink-0" />
              {event.date}
            </div>
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <MapPin size={12} className="shrink-0" />
              {event.venue}, {event.city}
            </div>
          </div>
        </div>
      )}

      {/* Athletes Summary */}
      <div className="p-4 rounded-2xl border border-slate-200 bg-slate-50">
        <h3 className="text-sm font-700 text-slate-800 mb-3 flex items-center gap-2">
          <Users size={16} />
          Athlètes inscrits ({selectedAthletes.length})
        </h3>
        <div className="space-y-2">
          {selectedAthletes.map((athlete) => (
            <div key={athlete.id} className="flex items-center justify-between text-sm">
              <span className="text-slate-700 font-500">
                {athlete.firstName} {athlete.lastName}
              </span>
              <span className="text-xs text-slate-500">{athlete.beltGrade}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Contact Information — stacked on mobile */}
      <div className="space-y-4">
        <h3 className="text-sm font-700 text-slate-800">Informations de contact</h3>
        <div>
          <label className="block text-sm font-600 text-slate-700 mb-2">Nom du club</label>
          <input
            type="text"
            value={registrationData.clubName}
            onChange={(e) => onDataChange({ clubName: e.target.value })}
            placeholder="Ex: Club Olympique Alger"
            className={inputClass}
          />
        </div>
        <div>
          <label className="block text-sm font-600 text-slate-700 mb-2">Email de contact</label>
          <input
            type="email"
            value={registrationData.contactEmail}
            onChange={(e) => onDataChange({ contactEmail: e.target.value })}
            placeholder="contact@club.com"
            className={inputClass}
          />
        </div>
        <div>
          <label className="block text-sm font-600 text-slate-700 mb-2">Téléphone de contact</label>
          <input
            type="tel"
            value={registrationData.contactPhone}
            onChange={(e) => onDataChange({ contactPhone: e.target.value })}
            placeholder="+225 XX XX XX XX XX"
            className={inputClass}
          />
        </div>
        <div>
          <label className="block text-sm font-600 text-slate-700 mb-2">Notes (optionnel)</label>
          <textarea
            value={registrationData.notes}
            onChange={(e) => onDataChange({ notes: e.target.value })}
            placeholder="Informations supplémentaires..."
            rows={3}
            className="w-full px-4 py-3 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500"
          />
        </div>
      </div>
    </div>
  );
}

function SuccessStep() {
  return (
    <div className="text-center space-y-6 py-4">
      <div className="w-16 h-16 rounded-full bg-green-100 flex items-center justify-center mx-auto">
        <CheckCircle2 size={32} className="text-green-600" />
      </div>
      <div>
        <h2 className="text-xl sm:text-2xl font-800 text-slate-800 mb-2">Inscription confirmée !</h2>
        <p className="text-slate-500 max-w-md mx-auto text-sm">
          Vos athlètes ont été inscrits avec succès. Vous recevrez une confirmation par email avec tous les détails.
        </p>
      </div>
      <div className="p-4 rounded-xl bg-blue-50 border border-blue-200 text-left">
        <div className="flex items-start gap-2">
          <AlertCircle size={16} className="text-blue-600 shrink-0 mt-0.5" />
          <div className="text-sm text-blue-700">
            <p className="font-600 mb-1">Prochaines étapes</p>
            <ul className="text-xs space-y-1 list-disc list-inside">
              <li>Vérifiez votre email pour la confirmation</li>
              <li>Effectuez le paiement des frais d&apos;inscription</li>
              <li>Consultez le calendrier des compétitions</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function EventCheckoutPage() {
  const [supabase] = useState(() => createClient());
  const [events, setEvents] = useState<Event[]>([]);
  const [athletes, setAthletes] = useState<Athlete[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [currentStep, setCurrentStep] = useState(0);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [registrationData, setRegistrationData] = useState<RegistrationData>({
    eventId: '',
    athletes: [],
    clubName: '',
    contactEmail: '',
    contactPhone: '',
    notes: '',
  });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [{ data: compData, error: compError }, { data: athleteData, error: athleteError }] = await Promise.all([
        supabase.from('competitions').select('id, name, comp_type, date_start, date_end, city, location, level, capacity, participants_count').order('date_start', { ascending: true }),
        supabase.from('athletes').select('id, name, belt, gender'),
      ]);
      if (cancelled) return;
      if (compError || athleteError) {
        setLoadError(true);
        setEvents([]);
        setAthletes([]);
      } else {
        const colors = ['from-orange-500 to-red-600', 'from-purple-500 to-indigo-600', 'from-teal-500 to-green-600'];
        setLoadError(false);
        setEvents((compData ?? []).map((row: any, index: number) => ({
          id: String(row.id),
          title: String(row.name ?? ''),
          type: String(row.comp_type ?? '').toLowerCase().includes('poomsae') ? 'Poomsae' : String(row.comp_type ?? '').toLowerCase().includes('cass') ? 'Casse' : 'Kyorugi',
          date: row.date_start ? new Date(row.date_start).toLocaleDateString('fr-FR') : '—',
          city: String(row.city ?? ''),
          venue: String(row.location ?? ''),
          level: (row.level ?? 'National') as Event['level'],
          spots: Number(row.capacity ?? 0),
          registered: Number(row.participants_count ?? 0),
          color: colors[index % colors.length],
        })));
        setAthletes((athleteData ?? []).map((row: any) => {
          const [firstName = '', ...lastNames] = String(row.name ?? '').split(' ');
          return {
            id: String(row.id),
            firstName,
            lastName: lastNames.join(' '),
            beltGrade: String(row.belt ?? ''),
            weightCategory: '',
            ageCategory: '',
            gender: row.gender === 'F' ? 'F' : 'M',
          };
        }));
      }
      setLoading(false);
    })().catch(() => {
      if (cancelled) return;
      setLoadError(true);
      setEvents([]);
      setAthletes([]);
      setLoading(false);
    });
    return () => { cancelled = true; };
  }, [supabase]);

  const selectedEvent = events.find((e) => e.id === registrationData.eventId);
  const steps = ['Événement', 'Athlètes', 'Confirmation', 'Succès'];

  const handleEventSelect = (eventId: string) => {
    setRegistrationData({ ...registrationData, eventId });
  };

  const handleAthleteToggle = (athleteId: string) => {
    setRegistrationData({
      ...registrationData,
      athletes: registrationData.athletes.includes(athleteId)
        ? registrationData.athletes.filter((id) => id !== athleteId)
        : [...registrationData.athletes, athleteId],
    });
  };

  const handleDataChange = (data: Partial<RegistrationData>) => {
    setRegistrationData({ ...registrationData, ...data });
  };

  const handleNext = async () => {
    if (currentStep === 2) {
      setIsSubmitting(true);
      await new Promise((resolve) => setTimeout(resolve, 1500));
      setIsSubmitting(false);
      setCurrentStep(3);
    } else {
      setCurrentStep(currentStep + 1);
    }
  };

  const handlePrevious = () => {
    if (currentStep > 0) {
      setCurrentStep(currentStep - 1);
    }
  };

  const canProceed = () => {
    if (currentStep === 0) return registrationData.eventId !== '';
    if (currentStep === 1) return registrationData.athletes.length > 0;
    if (currentStep === 2) return registrationData.contactEmail !== '' && registrationData.clubName !== '';
    return false;
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-slate-100">
      {/* Header */}
      <div className="bg-white border-b border-slate-200 sticky top-0 z-40">
        <div className="max-w-2xl mx-auto px-4 py-4 flex items-center justify-between">
          <Link href="/federation-landing" className="flex items-center gap-2 text-slate-600 hover:text-slate-800 transition-colors min-h-[44px] min-w-[44px]">
            <ChevronLeft size={20} />
            <span className="text-sm font-600 hidden sm:block">Retour</span>
          </Link>
          <h1 className="text-base sm:text-lg font-800 text-slate-800">Inscription à un événement</h1>
          <div className="w-10 sm:w-20" />
        </div>
      </div>

      {/* Main Content */}
      <div className="max-w-2xl mx-auto px-4 py-6 sm:py-10">
        {/* Step Indicator */}
        <StepIndicator currentStep={currentStep} totalSteps={steps.length} stepLabels={steps} />

        {/* Step Content */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-8 mb-6">
          {currentStep === 0 && (
            loading ? (
              <div className="py-10 text-center text-sm text-slate-500">Chargement des événements…</div>
            ) : loadError ? (
              <div className="py-10 text-center text-sm text-red-600">Impossible de charger les événements. Réessayez plus tard.</div>
            ) : events.length === 0 ? (
              <div className="py-10 text-center text-sm text-slate-500">Aucun événement disponible pour le moment.</div>
            ) : (
              <EventSelectionStep events={events} selectedEventId={registrationData.eventId} onSelect={handleEventSelect} />
            )
          )}
          {currentStep === 1 && (
            athletes.length === 0 ? (
              <div className="py-10 text-center text-sm text-slate-500">{loadError ? 'Impossible de charger les athlètes.' : 'Aucun athlète disponible.'}</div>
            ) : (
              <AthleteSelectionStep athletes={athletes} selectedAthleteIds={registrationData.athletes} onToggle={handleAthleteToggle} />
            )
          )}
          {currentStep === 2 && (
            <ConfirmationStep
              event={selectedEvent || null}
              athletes={athletes}
              registrationData={registrationData}
              onDataChange={handleDataChange}
            />
          )}
          {currentStep === 3 && <SuccessStep />}
        </div>

        {/* Navigation Buttons — stacked on mobile */}
        {currentStep < 3 && (
          <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-between gap-3">
            <button
              onClick={handlePrevious}
              disabled={currentStep === 0}
              className="flex items-center justify-center gap-2 px-6 py-4 rounded-xl border border-slate-200 text-slate-700 font-600 hover:bg-slate-50 transition-all disabled:opacity-50 disabled:cursor-not-allowed min-h-[52px]"
            >
              <ChevronLeft size={16} />
              Précédent
            </button>
            <button
              onClick={handleNext}
              disabled={!canProceed() || isSubmitting}
              className="flex items-center justify-center gap-2 px-6 py-4 rounded-xl gradient-orange text-white font-600 hover:opacity-90 transition-all disabled:opacity-50 disabled:cursor-not-allowed min-h-[52px]"
            >
              {isSubmitting ? (
                <>
                  <Loader2 size={16} className="animate-spin" />
                  Traitement...
                </>
              ) : (
                <>
                  {currentStep === 2 ? 'Confirmer l\'inscription' : 'Suivant'}
                  <ChevronRight size={16} />
                </>
              )}
            </button>
          </div>
        )}

        {/* Success Navigation — stacked on mobile */}
        {currentStep === 3 && (
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3">
            <Link
              href="/federation-landing"
              className="flex items-center justify-center gap-2 px-8 py-4 rounded-xl bg-slate-100 text-slate-700 font-600 hover:bg-slate-200 transition-all min-h-[52px]"
            >
              Retour à la fédération
            </Link>
            <Link
              href="/events-publics"
              className="flex items-center justify-center gap-2 px-8 py-4 rounded-xl gradient-orange text-white font-600 hover:opacity-90 transition-all min-h-[52px]"
            >
              Voir d&apos;autres événements <ArrowRight size={16} />
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}

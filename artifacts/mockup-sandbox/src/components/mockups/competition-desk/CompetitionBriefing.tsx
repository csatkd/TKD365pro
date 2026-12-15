import { useEffect, useState } from 'react';
import { Activity, ArrowDownToLine, ArrowRight, Bell, CalendarDays, Check, ChevronDown, ChevronRight, CircleHelp, Clock3, MapPin, Menu, Radio, ShieldCheck, Trophy, Users, X } from 'lucide-react';
import './competitionbriefing.css';

const competitions = [
  { name: 'Championnat national', discipline: 'Kyorugi', date: '24 – 25 mai 2025', venue: 'Palais des Sports, Abidjan', athletes: 248, clubs: 32, state: 'EN COURS' },
  { name: 'Open de la lagune', discipline: 'Poomsae', date: '07 juin 2025', venue: 'Centre sportif, Cocody', athletes: 86, clubs: 14, state: 'À VENIR' },
  { name: 'Coupe des espoirs', discipline: 'Kyorugi · Cadets', date: '21 juin 2025', venue: 'Complexe sportif, Yopougon', athletes: 124, clubs: 19, state: 'PRÉPARATION' },
];

const milestones = [
  { time: '07:30', period: 'MATIN', title: 'Ouverture des portes', detail: 'Accréditations et accueil des délégations', type: 'done', meta: '32 clubs accueillis', icon: Users },
  { time: '08:15', period: 'MATIN', title: 'Pesée & vérification', detail: 'Derniers contrôles · catégories Seniors', type: 'done', meta: '231 pesées validées', icon: ShieldCheck },
  { time: '09:00', period: 'MATIN', title: 'Début des combats', detail: 'Quatre aires ouvertes · tableaux Kyorugi', type: 'done', meta: '4 tatamis en activité', icon: Radio },
  { time: '14:30', period: 'MAINTENANT', title: 'Homologuer les podiums', detail: 'Trois résultats attendent votre validation avant les finales.', type: 'decision', meta: 'DÉCISION REQUISE', icon: Trophy },
  { time: '14:35', period: 'À SUIVRE', title: 'Demi-finales · Cadets −45 kg', detail: 'Le tatami 3 attend un arbitre central.', type: 'next', meta: 'TATAMI 3 · ARBITRE À AFFECTER', icon: Clock3 },
  { time: '15:10', period: 'APRÈS', title: 'Finales · Seniors féminines −49 kg', detail: 'Prévoir l’annonce des finalistes et la mise en place du podium.', type: 'upcoming', meta: 'TATAMI 1', icon: Activity },
  { time: '16:30', period: 'APRÈS', title: 'Remise des médailles', detail: 'Podiums Seniors · cérémonie au centre de la salle.', type: 'upcoming', meta: 'PODIUM CENTRAL', icon: Trophy },
  { time: '17:40', period: 'CLÔTURE', title: 'Fin de la première journée', detail: 'Clôture des résultats et transmission du rapport fédéral.', type: 'upcoming', meta: 'JOUR 01 / 02', icon: Check },
];

const pendingResults = ['Ibrahim Traoré · Or · Seniors −58 kg', 'Seydou Diomandé · Argent · Seniors −58 kg', 'Yao Kouassi · Bronze · Seniors −58 kg'];

export default function CompetitionBriefing() {
  const [selected, setSelected] = useState(0);
  const [completed, setCompleted] = useState<string[]>(['07:30', '08:15', '09:00']);
  const [dialog, setDialog] = useState('');
  const [toast, setToast] = useState('');
  const [mobileMenu, setMobileMenu] = useState(false);
  const competition = competitions[selected];
  const live = selected === 0;
  const notify = (message: string) => { setToast(message); setDialog(''); };

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(''), 3200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setDialog(''); };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, []);

  const markComplete = (time: string, message: string) => {
    setCompleted(old => old.includes(time) ? old : [...old, time]);
    notify(message);
  };

  const download = () => {
    const content = `Compétition;Discipline;Athlètes;Clubs\n${competition.name};${competition.discipline};${competition.athletes};${competition.clubs}\n`;
    const url = URL.createObjectURL(new Blob([content], { type: 'text/csv;charset=utf-8;' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'briefing-competition.csv';
    anchor.click();
    URL.revokeObjectURL(url);
    notify('Le briefing a été exporté.');
  };

  return (
    <div className="competition-briefing">
      <header className="cb-topbar">
        <button className="cb-brand" onClick={() => setSelected(0)} aria-label="TKD365 Pro, accueil"><span className="cb-mark">T</span><span>TKD365<small>PRO</small></span></button>
        <nav className="cb-nav" aria-label="Navigation principale">
          <button className="is-active" onClick={() => setDialog('Briefing du jour')}>Briefing du jour</button>
          <button onClick={() => setDialog('Athlètes & clubs')}>Athlètes & clubs</button>
          <button onClick={() => setDialog('Classements')}>Classements</button>
          <button onClick={() => setDialog('Fédération')}>Fédération</button>
        </nav>
        <div className="cb-tools">
          <span className="cb-live-pill"><i />{live ? 'EN DIRECT' : 'APERÇU'}</span>
          <button className="cb-icon-button" aria-label="Notifications" onClick={() => setDialog('Notifications')}><Bell size={17} /><i /></button>
          <button className="cb-profile" aria-label="Mon compte" onClick={() => setDialog('Mon compte')}>AK</button>
          <button className="cb-menu-button" aria-label="Ouvrir le menu" onClick={() => setMobileMenu(!mobileMenu)}><Menu size={19} /></button>
        </div>
      </header>
      {mobileMenu && <nav className="cb-mobile-nav">{['Briefing du jour', 'Athlètes & clubs', 'Classements', 'Fédération'].map(item => <button key={item} onClick={() => { setDialog(item); setMobileMenu(false); }}>{item}<ArrowRight size={14} /></button>)}</nav>}
      <div className="cb-shell">
        <aside className="cb-sidebar">
          <div className="cb-sidebar-label"><span>MES COMPÉTITIONS</span><span>{String(competitions.length).padStart(2, '0')}</span></div>
          <div className="cb-event-list">{competitions.map((item, index) => <button key={item.name} className={`cb-event ${selected === index ? 'selected' : ''}`} onClick={() => setSelected(index)}>
            <span className={`cb-event-state ${index === 0 ? 'green' : ''}`}>{index === 0 && <i />}{item.state}</span>
            <strong>{item.name}</strong><span>{item.discipline}</span><small>{item.date}</small>
            {selected === index && <span className="cb-event-foot">{item.athletes} athlètes <ChevronRight size={13} /></span>}
          </button>)}</div>
          <div className="cb-sidebar-bottom"><ShieldCheck size={20} /><strong>Espace fédération</strong><p>Administration nationale<br />Saison sportive 2024 — 2025</p><button onClick={() => setDialog('Assistance')}><CircleHelp size={13} />Besoin d’aide ?</button></div>
        </aside>
        <main className="cb-main">
          <div className="cb-crumb"><span>Compétitions</span><ChevronRight size={12} /><span>{competition.name}</span><ChevronRight size={12} /><b>Briefing journalier</b></div>
          <section className="cb-intro">
            <div className="cb-intro-copy">
              <div className="cb-kicker"><span>JOUR 01</span><i />SAMEDI 24 MAI 2025 <span className="cb-weather">ABIDJAN · 28°</span></div>
              <h1>La journée,<br /><em>à votre rythme.</em></h1>
              <p>Un fil clair des décisions et des moments à ne pas manquer.</p>
            </div>
            <div className="cb-day-card">
              <div className="cb-day-card-top"><span>VOTRE POINT DE SITUATION</span><span><i />MIS À JOUR 14:28</span></div>
              <strong>{completed.length}<small> / 8</small></strong>
              <p>jalons traversés aujourd’hui</p>
              <div className="cb-progress"><i style={{ width: `${completed.length / 8 * 100}%` }} /></div>
              <div className="cb-day-card-foot"><span>47 combats disputés</span><span>Fin estimée 17:40</span></div>
            </div>
          </section>
          <section className="cb-competition-strip">
            <div><span className="cb-strip-icon"><Trophy size={17} /></span><span><small>COMPÉTITION DU JOUR</small><strong>{competition.name} <i>·</i> {competition.discipline}</strong></span></div>
            <span className="cb-strip-meta"><MapPin size={13} />{competition.venue}</span>
            <span className="cb-strip-meta"><Users size={13} />{competition.athletes} athlètes <i>·</i> {competition.clubs} clubs</span>
            <button className="cb-export" onClick={download}><ArrowDownToLine size={14} />Exporter</button>
          </section>

          <section className="cb-timeline-section">
            <div className="cb-timeline-heading"><div><span className="cb-kicker">SAMEDI · 24 MAI</span><h2>Votre fil de journée</h2></div><span className="cb-timezone"><Clock3 size={13} />Heure locale · GMT+0</span></div>
            <div className="cb-timeline">
              {milestones.map((item, index) => {
                const Icon = item.icon;
                const done = completed.includes(item.time);
                return <article className={`cb-milestone ${item.type} ${done ? 'completed' : ''}`} key={item.time}>
                  <div className="cb-time-column"><time>{item.time}</time><span>{item.period}</span></div>
                  <div className="cb-node-column"><span className="cb-node">{done ? <Check size={14} /> : <Icon size={14} />}</span></div>
                  <div className="cb-milestone-body">
                    <div className="cb-milestone-copy"><div className="cb-milestone-meta"><span>{item.meta}</span>{item.type === 'decision' && <b><i />À TRAITER</b>}{item.type === 'next' && <b>PROCHAIN JALON</b>}</div><h3>{item.title}</h3><p>{item.detail}</p></div>
                    {item.type === 'decision' && !done && <button className="cb-action-button" onClick={() => setDialog('Homologuer les podiums')}>Examiner les résultats<ArrowRight size={14} /></button>}
                    {item.type === 'next' && !done && <button className="cb-quiet-action" onClick={() => setDialog('Affecter un arbitre')}>Affecter un arbitre<ArrowRight size={13} /></button>}
                    {done && <span className="cb-done-label"><Check size={12} />TERMINÉ</span>}
                    {item.type === 'upcoming' && <button className="cb-quiet-action" onClick={() => markComplete(item.time, `${item.title} ajouté à votre suivi.`)}>Ajouter à mon suivi<ChevronDown size={13} /></button>}
                  </div>
                </article>;
              })}
            </div>
          </section>
          <footer className="cb-footer"><span><i />Tous les systèmes sont opérationnels</span><span>Données de démonstration · TKD365 PRO</span><button onClick={() => setDialog('Assistance')}>Un imprévu ? Parlons-en <ArrowRight size={12} /></button></footer>
        </main>
      </div>
      {dialog && <div className="cb-overlay" onClick={() => setDialog('')}><section className="cb-dialog" role="dialog" aria-modal="true" aria-label={dialog} onClick={event => event.stopPropagation()}>
        <div className="cb-dialog-head"><div><span className="cb-kicker">CHAMPIONNAT NATIONAL · JOUR 01</span><h2>{dialog}</h2></div><button aria-label="Fermer" onClick={() => setDialog('')}><X size={18} /></button></div>
        {dialog === 'Homologuer les podiums' ? <><p>Les résultats sont prêts. Vérifiez l’ordre du podium avant leur publication aux clubs.</p>{pendingResults.map((result, index) => <div className="cb-result-row" key={result}><span className="cb-medal">{['01', '02', '03'][index]}</span><span>{result}</span><Check size={15} /></div>)}<div className="cb-dialog-actions"><button className="cb-secondary-button" onClick={() => setDialog('')}>Revoir plus tard</button><button className="cb-action-button" onClick={() => markComplete('14:30', 'Podiums homologués. Les clubs peuvent consulter les résultats.')}>Homologuer les 3 résultats<Check size={14} /></button></div></> :
          dialog === 'Affecter un arbitre' ? <><p>Choisissez un officiel pour le prochain combat au tatami 3.</p>{['Aminata Koné · Arbitre nationale', 'Moussa Bamba · Arbitre régional'].map((name, index) => <label className="cb-referee-row" key={name}><span>{name}<small>{index === 0 ? 'Disponible · Zone officielle' : 'Disponible · Tatami 1'}</small></span><input type="radio" name="referee" defaultChecked={index === 0} /></label>)}<div className="cb-dialog-actions"><button className="cb-action-button" onClick={() => markComplete('14:35', 'Un arbitre a été affecté au tatami 3.')}>Confirmer l’affectation<Check size={14} /></button></div></> :
          <><p>{dialog === 'Notifications' ? 'Rien ne doit vous échapper. Voici les trois points qui demandent votre attention aujourd’hui.' : dialog === 'Assistance' ? 'L’équipe technique est disponible pour vous accompagner pendant la compétition.' : `${competition.name} · ${dialog}`}</p>{(dialog === 'Notifications' ? ['3 résultats à homologuer', 'Un arbitre manque au tatami 3', '8 inscriptions à confirmer'] : dialog === 'Assistance' ? ['Assistance compétition · support@tkd365.pro', 'Urgence tatami · contactez la table centrale'] : dialog === 'Classements' ? ['01 · Abidjan Taekwondo — 7 or, 4 argent', '02 · Élite Club Bouaké — 5 or, 6 argent', '03 · Club des Lagunes — 3 or, 2 argent'] : dialog === 'Athlètes & clubs' ? [`${competition.athletes} athlètes inscrits`, `${competition.clubs} clubs représentés`, '8 dossiers à confirmer'] : dialog === 'Fédération' ? ['Saison sportive 2024–2025', 'Administration nationale · Côte d’Ivoire'] : ['Aminata Koné · Administratrice fédérale', 'Organisation · Fédération nationale', 'Accès · Administration complète']).map(row => <div className="cb-result-row" key={row}><span>{row}</span><ArrowRight size={14} /></div>)}</>}
      </section></div>}
      {toast && <div className="cb-toast" role="status"><Check size={15} />{toast}</div>}
    </div>
  );
}

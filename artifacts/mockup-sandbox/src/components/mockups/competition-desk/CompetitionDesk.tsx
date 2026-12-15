import { useEffect, useState } from 'react';
import { Activity, ArrowDownToLine, ArrowRight, Bell, CalendarDays, Check, ChevronDown, ChevronRight, CircleHelp, Clock3, MapPin, Plus, Radio, Search, Settings2, ShieldCheck, SlidersHorizontal, Trophy, Users, X } from 'lucide-react';
import './CompetitionDesk.css';

const competitions = [
  { name: 'Championnat national', discipline: 'Kyorugi', date: '24 – 25 mai 2025', venue: 'Palais des Sports, Abidjan', state: 'EN COURS', athletes: 248, clubs: 32 },
  { name: 'Open de la lagune', discipline: 'Poomsae', date: '07 juin 2025', venue: 'Centre sportif, Cocody', state: 'INSCRIPTIONS OUVERTES', athletes: 86, clubs: 14 },
  { name: 'Coupe des espoirs', discipline: 'Kyorugi · Cadets', date: '21 juin 2025', venue: 'Complexe sportif, Yopougon', state: 'EN PRÉPARATION', athletes: 124, clubs: 19 },
];
const initialTasks = [
  { id: 1, title: '3 résultats à homologuer', detail: 'Finales · Seniors masculins −58 kg', action: 'Vérifier', alert: true, label: 'Les podiums attendent votre validation' },
  { id: 2, title: 'Un arbitre manque au tatami 3', detail: 'Prochain combat à 14:35 · Cadets −45 kg', action: 'Affecter', alert: false, label: '' },
  { id: 3, title: '8 inscriptions à confirmer', detail: 'Documents reçus · 4 clubs concernés', action: 'Examiner', alert: false, label: '' },
];
const people = ['Aminata Koné', 'Ibrahim Traoré', 'Mariam Diabaté', 'Yao Kouassi'];

export default function CompetitionDesk() {
  const [selected, setSelected] = useState(0);
  const [tasks, setTasks] = useState(initialTasks);
  const [dialog, setDialog] = useState<string | null>(null);
  const [taskId, setTaskId] = useState<number | null>(null);
  const [search, setSearch] = useState('');
  const [toast, setToast] = useState('');
  const [tatami, setTatami] = useState(1);
  const [newName, setNewName] = useState('');
  const [extraEvents, setExtraEvents] = useState<typeof competitions>([]);
  const events = [...competitions, ...extraEvents];
  const event = events[selected];
  const presentAthletes = Math.max(0, event.athletes - 17);
  const task = tasks.find(item => item.id === taskId);
  const live = selected === 0;
  const notify = (message: string) => { setToast(message); setDialog(null); };
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(''), 3800);
    return () => clearTimeout(timer);
  }, [toast]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setDialog(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const download = () => {
    const blob = new Blob([`Compétition;Discipline;Athlètes;Clubs\n${event.name};${event.discipline};${event.athletes};${event.clubs}\n`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url; anchor.download = 'rapport-competition.csv'; anchor.click();
    URL.revokeObjectURL(url); notify('Le rapport a été téléchargé.');
  };
  return (
    <div className="competition-desk">
      <header className="cd-top">
        <div className="cd-brand"><div className="cd-mark">T</div><span className="cd-brand-name">TKD365<small>PRO</small></span></div>
        <nav className="cd-nav" aria-label="Navigation principale">
          {['Poste de pilotage', 'Athlètes & clubs', 'Classements', 'Fédération'].map((name, index) => <button key={name} className={index === 0 ? 'active' : ''} onClick={() => index === 0 ? setSelected(0) : setDialog(name)}>{name}</button>)}
        </nav>
        <div className="cd-top-tools">
          <button className="cd-icon-btn" aria-label="Rechercher" onClick={() => { setSearch(''); setDialog('Rechercher'); }}><Search size={17} /></button>
          <button className="cd-icon-btn" aria-label="Notifications" onClick={() => setDialog('Notifications')}><Bell size={17} /><i className="cd-unread" /></button>
          <button className="cd-avatar" aria-label="Mon compte" onClick={() => setDialog('Mon compte')}>AK</button>
        </div>
      </header>
      <div className="cd-layout">
        <aside className="cd-sidebar">
          <div className="cd-side-heading"><p className="cd-eyebrow">Mes compétitions</p><span>{events.length.toString().padStart(2, '0')}</span></div>
          {events.map((item, index) => <button className={`cd-event ${selected === index ? 'selected' : ''}`} key={item.name} onClick={() => setSelected(index)}>
            <div className="cd-event-tag" style={{ color: index === 0 ? '#58754b' : '#7c8880' }}>{index === 0 && <i className="cd-dot" />}{item.state}</div>
            <strong>{item.name}<br />{item.discipline}</strong><p>{item.date}</p>
            {selected === index && <><hr /><div className="cd-event-bottom"><span>{item.athletes} athlètes</span><ChevronRight size={13} /></div></>}
          </button>)}
          <button className="cd-add" onClick={() => { setNewName(''); setDialog('Nouvelle compétition'); }}><Plus size={13} />Créer une compétition</button>
          <div className="cd-side-spacer" />
          <div className="cd-side-note"><ShieldCheck size={22} strokeWidth={1.3} /><strong>Espace fédération</strong><p>Administration nationale<br />Saison sportive 2024 — 2025</p><button className="cd-text-btn" style={{ marginTop: 16 }} onClick={() => setDialog('Assistance')}><CircleHelp size={12} />Besoin d’un coup de main ?</button></div>
        </aside>
        <main className="cd-main">
          <div className="cd-breadcrumb"><span>Compétitions</span><ChevronRight size={11} /><span>{event.name}</span><ChevronRight size={11} /><span>Vue d’ensemble</span></div>
          <section className="cd-heading cd-enter" key={selected}>
            <div><div className="cd-live"><i className="cd-dot" style={{ background: live ? '#6e8d62' : '#a59168' }} />{live ? 'LA COMPÉTITION BAT SON PLEIN' : 'PRÉPARONS LE PROCHAIN RENDEZ-VOUS'}</div><h1 className="cd-display">{event.name}</h1><div className="cd-meta"><span><CalendarDays size={12} />{event.date}</span><span><MapPin size={12} />{event.venue}</span><span>{event.discipline}</span></div></div>
            <div className="cd-head-actions"><button className="cd-btn" aria-label="Paramètres de la compétition" onClick={() => setDialog('Paramètres')}><Settings2 size={14} /></button><button className="cd-btn primary" onClick={() => setDialog('Salle de contrôle')}><Radio size={14} />Salle de contrôle<ArrowRight size={13} /></button></div>
          </section>
          <div className="cd-phase" aria-label="Étapes de la compétition">
            {['Configuration', 'Inscriptions', 'Pesée & tirages', 'Combats', 'Résultats'].map((name, index) => <button className={(live ? index === 3 : index === 1) ? 'current' : ''} key={name} onClick={() => setDialog(name)}>{index < (live ? 3 : 1) ? <Check size={15} color="#6a8660" /> : <span className="cd-number">{index + 1}</span>}{name}{index === 3 && live && <i className="cd-dot" />}</button>)}
          </div>
          <div className="cd-current-section">
            <section className="cd-panel">
              <div className="cd-panel-head"><h2>À vous de jouer <span className="cd-counter">{tasks.length}</span></h2><SlidersHorizontal size={14} color="#819080" /></div>
              {tasks.length ? tasks.map(item => <div className="cd-task" key={item.id}>
                <div className={`cd-task-icon ${item.alert ? 'red' : ''}`}>{item.id === 1 ? <Trophy size={14} /> : item.id === 2 ? <Users size={14} /> : <ShieldCheck size={14} />}</div>
                <div className="cd-task-content"><strong>{item.title}</strong><p>{item.detail}</p>{item.label && <small>{item.label}</small>}</div><button className="cd-task-action" onClick={() => { setTaskId(item.id); setDialog('task'); }}>{item.action}</button>
              </div>) : <div style={{ padding: '42px 24px', textAlign: 'center' }}><ShieldCheck size={32} style={{ margin: '0 auto 12px', color: '#718b64' }} /><strong>Tout est sous contrôle.</strong><p style={{ color: '#788582', marginTop: 7, fontSize: 11 }}>Aucune décision en attente. Place aux combats.</p></div>}
            </section>
            <section className="cd-panel cd-live-panel">
              <div className="cd-panel-head"><h2>Au cœur du tatami</h2><span className="cd-live"><i className="cd-dot" />{live ? 'EN DIRECT' : 'APERÇU'}</span></div>
              <div className="cd-bout-label"><span>TATAMI {tatami} · COMBAT #{tatami === 1 ? '047' : '052'}</span><span>SENIORS −58 KG</span></div>
              <div className="cd-scoreboard">
                <div className="cd-fighter"><span className="cd-fighter-badge">{tatami === 1 ? 'IT' : 'YK'}</span><strong>{tatami === 1 ? 'I. Traoré' : 'Y. Kouassi'}</strong><small>ABIDJAN TAEKWONDO</small><div className="cd-score">{tatami === 1 ? '12' : '07'}</div></div>
                <div className="cd-score-separator">:</div>
                <div className="cd-fighter"><span className="cd-fighter-badge red">SD</span><strong>S. Diomandé</strong><small>ÉLITE CLUB BOUAKÉ</small><div className="cd-score">{tatami === 1 ? '08' : '11'}</div></div>
              </div>
              <div className="cd-bout-time">ROUND 2 / 3<strong>01:24</strong>EN COURS</div>
              <div className="cd-tatami-footer"><button onClick={() => setTatami(tatami === 1 ? 2 : 1)}>Tatami {tatami} / 4<ChevronDown size={11} /></button><button onClick={() => setDialog('Salle de contrôle')}>Suivre les combats<ArrowRight size={12} /></button></div>
            </section>
          </div>
          <section>
            <div className="cd-section-heading"><h2>La journée en un regard</h2><span className="cd-summary"><Activity size={11} />Dernière synchro à 14:28</span></div>
            <div className="cd-progress-layout">
              <div className="cd-progress-card"><div className="cd-progress-top"><strong>Avancement des combats</strong><span className="cd-mono">JOUR 01 / 02</span></div><div className="cd-progress-value">47 <span>/ 86 combats disputés</span></div><div className="cd-progress-bar"><i style={{ width: '55%' }} /></div><div className="cd-progress-foot"><span>4 tatamis en activité</span><span>Fin estimée · 17:40</span></div></div>
              <div className="cd-progress-card"><div className="cd-progress-top"><strong>Athlètes & accréditations</strong><Users size={15} color="#788582" /></div><div className="cd-progress-value">{presentAthletes} <span>/ {event.athletes} athlètes présents</span></div><div className="cd-progress-bar"><i style={{ width: `${event.athletes ? presentAthletes / event.athletes * 100 : 0}%`, background: '#bda574' }} /></div><div className="cd-progress-foot"><span>{event.clubs} clubs représentés</span><button className="cd-text-btn" style={{ fontSize: 9 }} onClick={() => setDialog('Inscriptions')}>Voir les inscriptions<ArrowRight size={10} /></button></div></div>
            </div>
          </section>
          <div className="cd-bottom">
            <section><div className="cd-program-header"><h2>La suite du programme</h2><button className="cd-text-btn" onClick={() => setDialog('Programme complet')}>Tout le programme<ArrowRight size={11} /></button></div>
              {[['14:35', 'Demi-finales · Cadets −45 kg', 'Tatami 3'], ['15:10', 'Finales · Seniors féminines −49 kg', 'Tatami 1'], ['16:30', 'Cérémonie de remise des médailles', 'Podium']].map(row => <div className="cd-program-row" key={row[0]}><time>{row[0]}</time><div>{row[1]}</div><span>{row[2]}</span></div>)}
            </section>
            <section className="cd-log"><div className="cd-program-header"><h2>Fil de la compétition</h2><Clock3 size={13} color="#788582" /></div><div className="cd-log-item">Tableau Seniors −68 kg mis à jour<small>14:26 · Direction technique</small></div><div className="cd-log-item">12 pesées validées<small>14:18 · Équipe de pesée</small></div><div className="cd-log-item">Début des phases finales<small>14:00 · Table centrale</small></div></section>
          </div>
          <footer className="cd-foot"><span style={{ display: 'flex', gap: 6, alignItems: 'center' }}><i className="cd-dot" />Tous les systèmes sont opérationnels</span><span>Données de démonstration · TKD365 PRO</span><button className="cd-text-btn" style={{ fontSize: 9 }} onClick={download}><ArrowDownToLine size={11} />Exporter le rapport</button></footer>
        </main>
      </div>
      {dialog && <div className="cd-modal-backdrop" onClick={() => setDialog(null)}><section role="dialog" aria-modal="true" aria-label={dialog === 'task' ? task?.title : dialog} className="cd-modal" onClick={e => e.stopPropagation()}>
        <div className="cd-modal-header"><h2>{dialog === 'task' ? task?.title : dialog}</h2><button className="cd-icon-btn" aria-label="Fermer" onClick={() => setDialog(null)}><X size={18} /></button></div>
        {dialog === 'task' && task ? <><p>{task.detail}. Vérifiez les éléments ci-dessous avant de confirmer votre décision.</p>{(task.id === 1 ? ['Ibrahim Traoré · Médaille d’or', 'Seydou Diomandé · Médaille d’argent', 'Yao Kouassi · Médaille de bronze'] : task.id === 2 ? ['Aminata Koné · Arbitre nationale', 'Moussa Bamba · Arbitre régional'] : ['Abidjan Taekwondo · 3 dossiers', 'Élite Club Bouaké · 2 dossiers', 'Koumassi TKD · 2 dossiers', 'Club des Lagunes · 1 dossier']).map((text, index) => <div className="cd-modal-list" key={text}><span>{text}</span><span style={{ color: '#70835e' }}>{task.id === 2 ? <input aria-label={text} name="referee" type="radio" defaultChecked={index === 0} style={{ width: 'auto', margin: 0 }} /> : <Check size={15} />}</span></div>)}<div className="cd-modal-actions"><button className="cd-btn" onClick={() => setDialog(null)}>Plus tard</button><button className="cd-btn primary" onClick={() => { setTasks(old => old.filter(item => item.id !== task.id)); notify(task.id === 1 ? 'Les résultats ont été homologués.' : task.id === 2 ? 'L’arbitre a été affecté au tatami 3.' : 'Les 8 inscriptions ont été confirmées.'); }}>Confirmer{task.id === 1 ? ' les résultats' : task.id === 2 ? ' l’affectation' : ' les inscriptions'}<Check size={13} /></button></div></> :
        dialog === 'Nouvelle compétition' ? <form onSubmit={e => { e.preventDefault(); setExtraEvents(old => [...old, { name: newName, discipline: 'Kyorugi', date: 'Date à définir', venue: 'Lieu à définir', state: 'BROUILLON', athletes: 0, clubs: 0 }]); notify('Le brouillon de compétition a été créé.'); }}><p>Un nouveau rendez-vous commence ici. Vous pourrez compléter les catégories et le lieu ensuite.</p><label htmlFor="cd-name" className="cd-eyebrow">Nom de la compétition</label><input id="cd-name" autoFocus required value={newName} onChange={e => setNewName(e.target.value)} placeholder="Ex. Open régional de Kyorugi" /><button className="cd-btn primary" type="submit">Créer le brouillon<Plus size={13} /></button></form> :
        dialog === 'Rechercher' || dialog === 'Athlètes & clubs' ? <><p>Retrouvez un athlète de la compétition.</p><input autoFocus aria-label="Rechercher un athlète" value={search} onChange={e => setSearch(e.target.value)} placeholder="Nom d’un athlète…" />{people.filter(name => name.toLowerCase().includes(search.toLowerCase())).map((name, index) => <div className="cd-modal-list" key={name}><span>{name}</span><small>{index % 2 ? 'Élite Club Bouaké' : 'Abidjan Taekwondo'}</small></div>)}{!people.some(name => name.toLowerCase().includes(search.toLowerCase())) && <p>Aucun athlète ne correspond à cette recherche.</p>}</> :
        dialog === 'Salle de contrôle' ? <><p>Quatre aires de combat. Une seule vue pour coordonner les équipes.</p>{[1, 2, 3, 4].map(n => <div className="cd-modal-list" key={n}><span>Tatami {n}<small style={{ display: 'block' }}>Combat #{46 + n} · Seniors Kyorugi</small></span><button className="cd-btn" onClick={() => { setTatami(n); setDialog(null); }}>Suivre<ArrowRight size={12} /></button></div>)}</> :
        dialog === 'Notifications' ? <><p>Les dernières informations de votre compétition.</p>{initialTasks.map(item => <div className="cd-modal-list" key={item.id}><span>{item.title}<small style={{ display: 'block' }}>{item.detail}</small></span><Bell size={14} /></div>)}</> :
        dialog === 'Paramètres' ? <><p>Préférences du poste de pilotage pour {event.name}.</p>{['Alertes de résultats', 'Notifications aux clubs', 'Actualisation en direct'].map(label => <label key={label} className="cd-modal-list"><span>{label}</span><input type="checkbox" defaultChecked style={{ width: 'auto', margin: 0 }} /></label>)}<div className="cd-modal-actions"><button className="cd-btn primary" onClick={() => notify('Vos préférences ont été enregistrées pour cette session.')}>Enregistrer</button></div></> :
        dialog === 'Mon compte' ? <><p>Aminata Koné · Administratrice fédérale</p><div className="cd-modal-list"><span>Organisation</span><strong>Fédération nationale</strong></div><div className="cd-modal-list"><span>Accès</span><span>Administration complète</span></div></> :
        dialog === 'Assistance' ? <><p>Une question pendant la compétition ? L’équipe technique est à votre écoute.</p><div className="cd-modal-list"><span>Assistance compétition</span><span>support@tkd365.pro</span></div><p style={{ marginTop: 20 }}>Pour une urgence sur les tatamis, contactez directement la table centrale.</p></> :
        <><p>{dialog === 'Classements' ? 'Podium provisoire · Championnat national' : dialog === 'Fédération' ? 'Votre organisation, en un regard.' : `${event.name} · ${dialog}`}</p>{(dialog === 'Classements' ? ['01 · Abidjan Taekwondo — 7 or, 4 argent', '02 · Élite Club Bouaké — 5 or, 6 argent', '03 · Club des Lagunes — 3 or, 2 argent'] : dialog === 'Programme complet' || dialog === 'Combats' ? ['14:35 · Demi-finales Cadets −45 kg', '15:10 · Finales Seniors féminines −49 kg', '16:30 · Remise des médailles', '17:40 · Clôture de la première journée'] : dialog === 'Inscriptions' ? [`${event.athletes} athlètes inscrits`, `${event.clubs} clubs représentés`, '8 dossiers à confirmer'] : dialog === 'Fédération' ? ['Saison 2024–2025', '32 clubs affiliés à la compétition', 'Administration nationale · Côte d’Ivoire'] : dialog === 'Résultats' ? ['Seniors −58 kg · 3 résultats à homologuer', 'Seniors −68 kg · Tableau mis à jour', 'Cadets −45 kg · Demi-finales à venir'] : dialog === 'Configuration' ? [event.name, event.discipline, event.venue] : ['231 pesées validées', '17 athlètes attendus', 'Tirages des catégories seniors terminés']).map(text => <div className="cd-modal-list" key={text}>{text}</div>)}{dialog === 'Résultats' && <div className="cd-modal-actions"><button className="cd-btn primary" onClick={download}><ArrowDownToLine size={13} />Exporter les résultats</button></div>}</>}
      </section></div>}
      {toast && <div role="status" className="cd-toast"><Check size={15} />{toast}</div>}
    </div>
  );
}

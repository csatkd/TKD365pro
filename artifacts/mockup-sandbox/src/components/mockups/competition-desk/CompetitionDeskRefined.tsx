import { useEffect, useState, type FormEvent } from 'react';
import { Activity, ArrowDownToLine, ArrowRight, Bell, CalendarDays, Check, ChevronDown, ChevronRight, CircleHelp, Clock3, MapPin, Plus, Radio, Search, Settings2, ShieldCheck, SlidersHorizontal, Trophy, Users, X } from 'lucide-react';
import './CompetitionDeskRefined.css';

type Task = { id: number; title: string; detail: string; action: string; alert?: boolean; note?: string };
type EventItem = { name: string; discipline: string; date: string; venue: string; status: string; athletes: number; clubs: number };
const initialEvents: EventItem[] = [
  { name: 'Championnat national', discipline: 'Kyorugi', date: '24 – 25 mai 2025', venue: 'Palais des Sports, Abidjan', status: 'EN COURS', athletes: 248, clubs: 32 },
  { name: 'Open de la lagune', discipline: 'Poomsae', date: '07 juin 2025', venue: 'Centre sportif, Cocody', status: 'INSCRIPTIONS OUVERTES', athletes: 86, clubs: 14 },
  { name: 'Coupe des espoirs', discipline: 'Kyorugi · Cadets', date: '21 juin 2025', venue: 'Complexe sportif, Yopougon', status: 'EN PRÉPARATION', athletes: 124, clubs: 19 },
];
const startingTasks: Task[] = [
  { id: 1, title: '3 résultats à homologuer', detail: 'Finales · Seniors masculins −58 kg', action: 'Vérifier', alert: true, note: 'Les podiums attendent votre validation' },
  { id: 2, title: 'Un arbitre manque au tatami 3', detail: 'Prochain combat à 14:35 · Cadets −45 kg', action: 'Affecter' },
  { id: 3, title: '8 inscriptions à confirmer', detail: 'Documents reçus · 4 clubs concernés', action: 'Examiner' },
];
const people = ['Aminata Koné', 'Ibrahim Traoré', 'Mariam Diabaté', 'Yao Kouassi'];

export default function CompetitionDeskRefined() {
  const [events, setEvents] = useState(initialEvents);
  const [selected, setSelected] = useState(0);
  const [tasks, setTasks] = useState(startingTasks);
  const [dialog, setDialog] = useState('');
  const [taskId, setTaskId] = useState<number | null>(null);
  const [search, setSearch] = useState('');
  const [newName, setNewName] = useState('');
  const [tatami, setTatami] = useState(1);
  const [toast, setToast] = useState('');
  const event = events[selected] ?? events[0];
  const task = tasks.find(item => item.id === taskId);
  const live = selected === 0;
  const announce = (message: string) => { setToast(message); setDialog(''); };

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(''), 3600);
    return () => window.clearTimeout(timer);
  }, [toast]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setDialog(''); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const exportReport = () => {
    const body = `Compétition;Discipline;Athlètes;Clubs\n${event.name};${event.discipline};${event.athletes};${event.clubs}\n`;
    const link = document.createElement('a');
    const url = URL.createObjectURL(new Blob([body], { type: 'text/csv;charset=utf-8;' }));
    link.href = url; link.download = 'rapport-competition.csv'; link.click(); URL.revokeObjectURL(url);
    announce('Le rapport a été téléchargé.');
  };
  const open = (name: string) => setDialog(name);
  const addEvent = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setEvents(old => [...old, { name: newName.trim(), discipline: 'Kyorugi', date: 'Date à définir', venue: 'Lieu à définir', status: 'BROUILLON', athletes: 0, clubs: 0 }]);
    setSelected(events.length);
    announce('Le brouillon de compétition a été créé.');
  };

  return <div className="cdr">
    <header className="cdr-top">
      <div className="cdr-brand"><span className="cdr-mark">T</span><span className="cdr-brand-name">TKD365<small>PRO</small></span></div>
      <nav className="cdr-nav" aria-label="Navigation principale">
        {['Poste de pilotage', 'Athlètes & clubs', 'Classements', 'Fédération'].map((item, i) => <button key={item} className={i === 0 ? 'active' : ''} onClick={() => i === 0 ? setSelected(0) : open(item)}>{item}</button>)}
      </nav>
      <div className="cdr-tools">
        <button className="cdr-tool" aria-label="Rechercher" onClick={() => { setSearch(''); open('Rechercher'); }}><Search size={16}/></button>
        <button className="cdr-tool" aria-label="Notifications" onClick={() => open('Notifications')}><Bell size={16}/><i className="cdr-unread"/></button>
        <button className="cdr-avatar" aria-label="Mon compte" onClick={() => open('Mon compte')}>AK</button>
      </div>
    </header>
    <div className="cdr-layout">
      <aside className="cdr-side">
        <div className="cdr-side-head"><span className="cdr-kicker">Mes compétitions</span><span className="cdr-count">{String(events.length).padStart(2, '0')}</span></div>
        {events.map((item, index) => <button key={`${item.name}-${index}`} className={`cdr-event ${index === selected ? 'selected' : ''}`} onClick={() => setSelected(index)}>
          <span className="cdr-event-top">{index === 0 && <i className="cdr-live-dot"/>}{item.status}</span>
          <strong>{item.name}<br/>{item.discipline}</strong><p>{item.date}</p>
          {index === selected && <span className="cdr-event-foot"><span>{item.athletes} athlètes</span><ChevronRight size={13}/></span>}
        </button>)}
        <button className="cdr-add" onClick={() => { setNewName(''); open('Nouvelle compétition'); }}><Plus size={14}/>Créer une compétition</button>
        <div className="cdr-side-fill"/>
        <div className="cdr-org"><div className="cdr-org-title"><ShieldCheck size={16}/> Espace fédération</div><p>Administration nationale<br/>Saison sportive 2024 — 2025</p></div>
        <button className="cdr-help" onClick={() => open('Assistance')}><CircleHelp size={13}/>Besoin d’un coup de main ?</button>
      </aside>
      <main className="cdr-main">
        <div className="cdr-crumb"><span>Compétitions</span><ChevronRight size={11}/><b>{event.name}</b><ChevronRight size={11}/><b>Vue d’ensemble</b></div>
        <section className="cdr-heading" key={selected}>
          <div>
            <div className="cdr-live-label"><i className="cdr-live-dot" style={{background:live ? '#71916b' : '#b59359'}}/>{live ? 'LA COMPÉTITION BAT SON PLEIN' : 'PRÉPARONS LE PROCHAIN RENDEZ-VOUS'}</div>
            <h1>{event.name}</h1>
            <div className="cdr-meta"><span><CalendarDays size={12}/>{event.date}</span><span><MapPin size={12}/>{event.venue}</span><span>{event.discipline}</span></div>
          </div>
          <div className="cdr-head-actions"><button className="cdr-btn" aria-label="Paramètres" onClick={() => open('Paramètres')}><Settings2 size={14}/></button><button className="cdr-btn primary" onClick={() => open('Salle de contrôle')}><Radio size={14}/>Salle de contrôle<ArrowRight size={13}/></button></div>
        </section>
        <div className="cdr-phase">
          {['Configuration', 'Inscriptions', 'Pesée & tirages', 'Combats', 'Résultats'].map((name, index) => {
            const active = live ? index === 3 : index === 1;
            const done = index < (live ? 3 : 1);
            return <button key={name} className={active ? 'current' : ''} onClick={() => open(name)}>{done ? <Check className="done" size={15}/> : <span className="cdr-phase-num">{index + 1}</span>}{name}{active && <i className="cdr-live-dot"/>}</button>;
          })}
        </div>
        <div className="cdr-columns">
          <section className="cdr-panel">
            <div className="cdr-panel-head"><h2>À vous de jouer <span className="cdr-pill-count">{tasks.length}</span></h2><button className="cdr-tool" aria-label="Filtrer les tâches" onClick={() => open('Priorités')}><SlidersHorizontal size={14}/></button></div>
            {tasks.length ? tasks.map(item => <div className="cdr-task" key={item.id}>
              <div className={`cdr-task-icon ${item.alert ? 'alert' : ''}`}>{item.id === 1 ? <Trophy size={15}/> : item.id === 2 ? <Users size={15}/> : <ShieldCheck size={15}/>}</div>
              <div className="cdr-task-copy"><strong>{item.title}</strong><p>{item.detail}</p>{item.note && <small>{item.note}</small>}</div>
              <button className="cdr-task-action" onClick={() => { setTaskId(item.id); open('task'); }}>{item.action}</button>
            </div>) : <div className="cdr-empty"><ShieldCheck size={26}/><strong>Tout est sous contrôle.</strong><p>Aucune décision en attente. Place aux combats.</p></div>}
          </section>
          <section className="cdr-panel cdr-live-panel">
            <div className="cdr-panel-head"><h2>Au cœur du tatami</h2><span className="cdr-onair"><i className="cdr-live-dot"/> {live ? 'EN DIRECT' : 'APERÇU'}</span></div>
            <div className="cdr-match-meta"><span>TATAMI {tatami} · COMBAT #{tatami === 1 ? '047' : '052'}</span><span>SENIORS −58 KG</span></div>
            <div className="cdr-scoreboard">
              <div className="cdr-fighter"><div className="cdr-athlete"><span className="cdr-badge">{tatami === 1 ? 'IT' : 'YK'}</span>{tatami === 1 ? 'I. Traoré' : 'Y. Kouassi'}</div><div className="cdr-club">ABIDJAN TAEKWONDO</div><div className="cdr-score">{tatami === 1 ? '12' : '07'}</div></div>
              <span className="cdr-vs">VS</span>
              <div className="cdr-fighter"><div className="cdr-athlete"><span className="cdr-badge red">SD</span>S. Diomandé</div><div className="cdr-club">ÉLITE CLUB BOUAKÉ</div><div className="cdr-score">{tatami === 1 ? '08' : '11'}</div></div>
            </div>
            <div className="cdr-clock"><span>ROUND 2 / 3</span><strong>01:24</strong><span>EN COURS</span></div>
            <div className="cdr-live-foot"><button onClick={() => setTatami(tatami === 1 ? 2 : 1)}>Tatami {tatami} / 4 <ChevronDown size={12}/></button><button onClick={() => open('Salle de contrôle')}>Suivre les combats <ArrowRight size={12}/></button></div>
          </section>
        </div>
        <section>
          <div className="cdr-section-head"><h2>La journée en un regard</h2><span className="cdr-subtle"><Activity size={12}/>Dernière synchro à 14:28</span></div>
          <div className="cdr-lower">
            <div className="cdr-progress-card"><div className="cdr-progress-top"><strong>Avancement des combats</strong><span>JOUR 01 / 02</span></div><div className="cdr-progress-value">47 <small>/ 86 combats disputés</small></div><div className="cdr-track"><i style={{width:'55%'}}/></div><div className="cdr-progress-foot"><span>4 tatamis en activité</span><span>Fin estimée · 17:40</span></div></div>
            <div className="cdr-progress-card"><div className="cdr-progress-top"><strong>Athlètes & accréditations</strong><Users size={15} color="#788582"/></div><div className="cdr-progress-value">{Math.max(0,event.athletes - 17)} <small>/ {event.athletes} athlètes présents</small></div><div className="cdr-track"><i style={{width:`${event.athletes ? Math.max(0,event.athletes - 17) / event.athletes * 100 : 0}%`,background:'#b59359'}}/></div><div className="cdr-progress-foot"><span>{event.clubs} clubs représentés</span><button onClick={() => open('Inscriptions')}>Voir les inscriptions <ArrowRight size={10}/></button></div></div>
          </div>
        </section>
        <div className="cdr-bottom">
          <section><div className="cdr-program-title"><h2>La suite du programme</h2><button onClick={() => open('Programme complet')}>Tout le programme <ArrowRight size={11}/></button></div>
            {[[ '14:35', 'Demi-finales · Cadets −45 kg', 'Tatami 3'], ['15:10', 'Finales · Seniors féminines −49 kg', 'Tatami 1'], ['16:30', 'Cérémonie de remise des médailles', 'Podium']].map(row => <div className="cdr-program-row" key={row[0]}><time>{row[0]}</time><span style={{color:'#52655f',fontSize:9}}>{row[1]}</span><span>{row[2]}</span></div>)}
          </section>
          <section><div className="cdr-program-title"><h2>Fil de la compétition</h2><Clock3 size={13} color="#788582"/></div><div className="cdr-log-item">Tableau Seniors −68 kg mis à jour<small>14:26 · Direction technique</small></div><div className="cdr-log-item">12 pesées validées<small>14:18 · Équipe de pesée</small></div><div className="cdr-log-item">Début des phases finales<small>14:00 · Table centrale</small></div></section>
        </div>
        <footer className="cdr-footer"><span className="cdr-footer-status"><i className="cdr-live-dot"/>Tous les systèmes sont opérationnels</span><span>Données de démonstration · TKD365 PRO</span><button onClick={exportReport}><ArrowDownToLine size={11}/>Exporter le rapport</button></footer>
      </main>
    </div>
    {dialog && <div className="cdr-backdrop" onClick={() => setDialog('')}><section className="cdr-dialog" role="dialog" aria-modal="true" aria-label={dialog === 'task' ? task?.title : dialog} onClick={e => e.stopPropagation()}>
      <div className="cdr-dialog-head"><h2>{dialog === 'task' ? task?.title : dialog}</h2><button className="cdr-dialog-close" aria-label="Fermer" onClick={() => setDialog('')}><X size={16}/></button></div>
      {dialog === 'task' && task ? <><p>{task.detail}. Vérifiez les éléments ci-dessous avant de confirmer votre décision.</p>{(task.id === 1 ? ['Ibrahim Traoré · Médaille d’or', 'Seydou Diomandé · Médaille d’argent', 'Yao Kouassi · Médaille de bronze'] : task.id === 2 ? ['Aminata Koné · Arbitre nationale', 'Moussa Bamba · Arbitre régional'] : ['Abidjan Taekwondo · 3 dossiers', 'Élite Club Bouaké · 2 dossiers', 'Koumassi TKD · 2 dossiers', 'Club des Lagunes · 1 dossier']).map((label, i) => <div className="cdr-dialog-row" key={label}><span>{label}</span>{task.id === 2 ? <input aria-label={label} type="radio" name="official" defaultChecked={i === 0}/> : <Check size={15} color="#718866"/>}</div>)}<div className="cdr-dialog-actions"><button className="cdr-btn" onClick={() => setDialog('')}>Plus tard</button><button className="cdr-btn primary" onClick={() => { setTasks(old => old.filter(item => item.id !== task.id)); announce(task.id === 1 ? 'Les résultats ont été homologués.' : task.id === 2 ? 'L’arbitre a été affecté au tatami 3.' : 'Les 8 inscriptions ont été confirmées.'); }}>Confirmer <Check size={13}/></button></div></> :
      dialog === 'Nouvelle compétition' ? <form onSubmit={addEvent}><p>Un nouveau rendez-vous commence ici. Vous pourrez compléter les catégories et le lieu ensuite.</p><label className="cdr-kicker" htmlFor="cdr-event-name">Nom de la compétition</label><input id="cdr-event-name" type="text" autoFocus required value={newName} onChange={e => setNewName(e.target.value)} placeholder="Ex. Open régional de Kyorugi"/><div className="cdr-dialog-actions"><button type="button" className="cdr-btn" onClick={() => setDialog('')}>Annuler</button><button className="cdr-btn primary" type="submit">Créer le brouillon <Plus size={13}/></button></div></form> :
      dialog === 'Rechercher' || dialog === 'Athlètes & clubs' ? <><p>Retrouvez un athlète de la compétition.</p><input type="text" autoFocus aria-label="Rechercher un athlète" value={search} onChange={e => setSearch(e.target.value)} placeholder="Nom d’un athlète…"/>{people.filter(name => name.toLowerCase().includes(search.toLowerCase())).map((name,i) => <div className="cdr-dialog-row" key={name}><span>{name}</span><small>{i % 2 ? 'Élite Club Bouaké' : 'Abidjan Taekwondo'}</small></div>)}{!people.some(name => name.toLowerCase().includes(search.toLowerCase())) && <p>Aucun athlète ne correspond à cette recherche.</p>}</> :
      dialog === 'Salle de contrôle' ? <><p>Quatre aires de combat. Une seule vue pour coordonner les équipes.</p>{[1,2,3,4].map(n => <div className="cdr-dialog-row" key={n}><span>Tatami {n}<small>Combat #{46+n} · Seniors Kyorugi</small></span><button className="cdr-btn" onClick={() => { setTatami(n); setDialog(''); }}>Suivre <ArrowRight size={12}/></button></div>)}</> :
      dialog === 'Notifications' ? <><p>Les dernières informations de votre compétition.</p>{startingTasks.map(item => <div className="cdr-dialog-row" key={item.id}><span>{item.title}<small>{item.detail}</small></span><Bell size={14}/></div>)}</> :
      dialog === 'Paramètres' ? <><p>Préférences du poste de pilotage pour {event.name}.</p>{['Alertes de résultats','Notifications aux clubs','Actualisation en direct'].map((label,i) => <label className="cdr-dialog-row" key={label}><span>{label}</span><input type="checkbox" defaultChecked={i !== 1}/></label>)}<div className="cdr-dialog-actions"><button className="cdr-btn primary" onClick={() => announce('Vos préférences ont été enregistrées pour cette session.')}>Enregistrer</button></div></> :
      dialog === 'Mon compte' ? <><p>Aminata Koné · Administratrice fédérale</p><div className="cdr-dialog-row"><span>Organisation</span><b>Fédération nationale</b></div><div className="cdr-dialog-row"><span>Accès</span><span>Administration complète</span></div></> :
      dialog === 'Assistance' ? <><p>Une question pendant la compétition ? L’équipe technique est à votre écoute.</p><div className="cdr-dialog-row"><span>Assistance compétition</span><span>support@tkd365.pro</span></div><p>Pour une urgence sur les tatamis, contactez directement la table centrale.</p></> :
      <><p>{dialog === 'Classements' ? 'Podium provisoire · Championnat national' : dialog === 'Fédération' ? 'Votre organisation, en un regard.' : `${event.name} · ${dialog}`}</p>{(dialog === 'Classements' ? ['01 · Abidjan Taekwondo — 7 or, 4 argent','02 · Élite Club Bouaké — 5 or, 6 argent','03 · Club des Lagunes — 3 or, 2 argent'] : dialog === 'Programme complet' || dialog === 'Combats' ? ['14:35 · Demi-finales Cadets −45 kg','15:10 · Finales Seniors féminines −49 kg','16:30 · Remise des médailles','17:40 · Clôture de la première journée'] : dialog === 'Inscriptions' ? [`${event.athletes} athlètes inscrits`,`${event.clubs} clubs représentés`,'8 dossiers à confirmer'] : dialog === 'Fédération' ? ['Saison 2024–2025','32 clubs affiliés à la compétition','Administration nationale · Côte d’Ivoire'] : ['231 pesées validées','17 athlètes attendus','Tirages des catégories seniors terminés']).map(text => <div className="cdr-dialog-row" key={text}>{text}</div>)}</>}
    </section></div>}
    {toast && <div className="cdr-toast" role="status"><Check size={15}/>{toast}</div>}
  </div>;
}

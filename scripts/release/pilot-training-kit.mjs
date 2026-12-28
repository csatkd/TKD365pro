// Offline training material only. No database, imports, account creation,
// personal data, secret, payment, notification or publication.
import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { lstat, open, mkdir, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, join, resolve, sep } from 'node:path';
import { pilotChecks } from './pilot-qualification.mjs';

export const trainingRoles=Object.freeze(['super_admin','federation','ligue','club','arbitre','athlete','public','technical','privacy']);
const disciplines=['KYORUGI','POOMSAE','CASSE'];
const exerciseRows=[
  ['environment-isolation','technical','Confirmer les origines, les comptes fictifs et l’absence d’envoi réel.','Les preuves restent privées et la recette est distincte.'],
  ['hosting-and-proxy','technical','Vérifier HTTPS, accès direct, PWA, API et refus public des métriques.','Proxy et scanner de recette qualifiés ; aucune clé dans le web.'],
  ['auth-federation-admin','federation','Créer une compétition fictive et vérifier deux rôles incompatibles.','Les droits proviennent du rôle autorisé, pas d’une métadonnée éditable.'],
  ['auth-league-organizer','ligue','Gérer un événement de son périmètre puis tenter une action hors périmètre.','L’action hors périmètre est refusée sans modification.'],
  ['auth-two-clubs','club','Comparer les dossiers des clubs A et B avec deux sessions distinctes.','Les lectures et modifications transversales sont refusées.'],
  ['auth-coaches-officials','arbitre','Vérifier l’affectation puis essayer un autre tatami ou juge.','Seules les affectations autorisées permettent une opération sportive.'],
  ['auth-athlete-adult-minor','athlete','Ouvrir son dossier codé et tenter de consulter celui d’un autre athlète fictif.','Le dossier tiers reste privé, adulte ou mineur simulé.'],
  ['auth-spectator-press','public','Consulter les résultats de recette sans connexion et essayer une route privée.','Seules les informations publiques de recette sont consultables.'],
  ['registration-weigh-in-draw','club','Présenter un dossier synthétique incomplet puis valide, suivre validation, pesée et tirage.','Le dossier incomplet ne franchit pas la validation ; états et catégories cohérents.'],
  ['kyorugi-scores-pss','arbitre','Saisir un score manuel, comparer au PSS de recette et rejouer le même événement.','Même événement sans doublon ; divergence bloquée puis arbitrée.'],
  ['poomsae-casse-results','arbitre','Saisir les évaluations attribuées, vérifier classement et refus hors affectation.','Résultats cohérents et aucune évaluation indue.'],
  ['publication-ranking-exports','federation','Approuver, publier en recette, vérifier classement, export et archivage.','Export conforme au rôle ; aucune donnée privée en vue publique.'],
  ['offline-reconnection-conflicts','arbitre','Couper puis rétablir le réseau de recette, changer de compte, provoquer un conflit fictif.','File par compte ; aucune perte silencieuse ni doublon.'],
  ['private-documents-scanner','privacy','Utiliser uniquement des objets de test non personnels et tester un refus et une révocation.','Scan et quarantaine privés ; aucun objet ou URL signée exposés.'],
  ['progressive-load','technical','Mesurer les paliers 25/50/100 avec seuils convenus et comptes fictifs.','Intégrité et isolation sans échec ; taux et latence documentés.'],
  ['sql-storage-restore','technical','Restaurer les métadonnées SQL et les octets fictifs dans une autre recette.','Inventaire et empreintes identiques, ACL/RLS retestés, RPO/RTO mesurés.'],
  ['incident-monitoring-drain','technical','Simuler indisponibilité, restriction de trafic et arrêt contrôlé.','Incident traité selon criticité ; écritures incertaines réconciliées.'],
  ['rollback-reconciliation','technical','Répéter le retour aux artefacts compatibles avec vérification de l’état.','Pas d’écrasement des nouveaux scores ou inscriptions.'],
  ['minor-data-guardrails','privacy','Vérifier les accès, la rétention et les canaux sur un mineur fictif.','Aucun document, identité ou donnée réelle ; règles revues humainement.'],
  ['pilot-scope-training-support','super_admin','Répéter le briefing, la prise en main, le support et la clôture avec les clubs codés.','Décision collégiale documentée, publication bloquée.'],
];
export const trainingExercises=Object.freeze(exerciseRows.map(([check,role,instruction,expected],i)=>Object.freeze({id:'EX-'+String(i+1).padStart(2,'0'),check,role,instruction,expected})));
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const json=value=>JSON.stringify(value,null,2)+'\n';
const validRevision=v=>typeof v==='string'&&/^[a-f0-9]{40}$/.test(v);
const isInt=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
const safeOptions=({revision,target,clubs,participants})=>validRevision(revision)&&['cpanel','vps'].includes(target)&&isInt(clubs,2,3)&&isInt(participants,12,100);
const id=(prefix,n,width=3)=>prefix+'-'+String(n).padStart(width,'0');
const common=(options)=>({schema:1,scope:'synthetic-training-only',revision:options.revision,target:options.target,publication:'blocked',realDataPilot:'blocked'});
export const supportCategories=Object.freeze([
  {category:'ISOLATION',severity:'P1',owner:'privacy',exercise:'EX-05',resolution:'isolated-and-verified'},
  {category:'MINOR_PRIVACY',severity:'P1',owner:'privacy',exercise:'EX-19',resolution:'isolated-and-verified'},
  {category:'SCORE_INTEGRITY',severity:'P1',owner:'functional',exercise:'EX-10',resolution:'reconciled'},
  {category:'OFFLINE_CONFLICT',severity:'P2',owner:'functional',exercise:'EX-13',resolution:'reconciled'},
  {category:'SCANNER',severity:'P2',owner:'technical',exercise:'EX-14',resolution:'service-restored'},
  {category:'AUTH',severity:'P2',owner:'technical',exercise:'EX-03',resolution:'service-restored'},
  {category:'LATENCY',severity:'P3',owner:'technical',exercise:'EX-15',resolution:'diagnostic-complete'},
  {category:'THROTTLE',severity:'P3',owner:'technical',exercise:'EX-17',resolution:'diagnostic-complete'},
].map(Object.freeze));
const roleGuides={
  super_admin:['Ouvrir le briefing avec les responsables technique, métier et protection.','Attribuer les codes pédagogiques ; vérifier les limites et la décision NO-GO.','Suspendre la simulation en cas d’incident critique ; ne jamais approuver un pilote réel via le kit.'],
  federation:['Créer l’événement de recette et vérifier ses catégories et statuts.','Contrôler les droits des ligues et les affectations officielles.','Valider et comparer résultats, classement, exports et archivage en recette.'],
  ligue:['Sélectionner la compétition autorisée.','Organiser catégories, validation, pesée et tirage avec les responsables.','Tester un refus hors périmètre ; consigner le résultat.'],
  club:['Utiliser le tableau de bord club ; créer uniquement les athlètes fictifs autorisés.','Contrôler les inscriptions et statuts des dossiers sans pièces réelles.','Consulter uniquement son club ; remonter une anomalie sans identité personnelle.'],
  arbitre:['Vérifier l’affectation au tatami ou au jury avant de saisir.','Vérifier scores, versions et conflits ; ne pas rejouer une écriture incertaine.','Comparer le résultat final et signaler l’écart avant publication.'],
  athlete:['Utiliser exclusivement le compte de recette affecté.','Consulter son inscription, son planning et ses résultats fictifs.','Ne jamais transmettre de pièce, nom, date de naissance ou numéro réels.'],
  public:['Ouvrir uniquement le site de recette approuvé et les vues publiques.','Vérifier programme et résultats fictifs ; tenter seulement les tests négatifs autorisés.','Signaler une exposition sans copier le contenu confidentiel.'],
  technical:['Vérifier le préflight, l’intégrité des artefacts et les accès locaux.','Observer santé, métriques, PSS, scanner et restauration sur recette.','Appliquer arrêt, sauvegarde et retour arrière uniquement avec autorisation et réconciliation.'],
  privacy:['Former au cloisonnement et à la minimisation des données.','Vérifier droits, objets de test, refus et rétention sur profils fictifs.','Arrêter tout flux touché par une exposition et protéger les preuves privées.'],
};

export function buildTrainingScenario(options){
  if(!safeOptions(options))throw Error('Training options refused');
  const {clubs,participants}=options;
  const clubCodes=Array.from({length:clubs},(_,i)=>id('CLUB',i+1,2));
  const categories=disciplines.map(d=>({code:'CAT-'+d,discipline:d,label:'CATÉGORIE FICTIVE — '+d}));
  // No actual weight/age category, birth date, name, document or contact.
  const roster=Array.from({length:participants},(_,i)=>{
    const discipline=disciplines[Math.floor(i/clubs)%disciplines.length];
    return {code:id('ATH',i+1,4),club:clubCodes[i%clubs],category:'CAT-'+discipline,discipline,ageBand:Math.floor(i/(clubs*3))%2?'MINOR_SIM':'ADULT_SIM'};
  });
  if(pilotChecks.length!==trainingExercises.length||!pilotChecks.every(c=>trainingExercises.filter(e=>e.check===c.id).length===1))throw Error('Exercise inventory differs');
  return {...common(options),event:{code:'EVENT-TRAINING-01',label:'COMPÉTITION STRICTEMENT FICTIVE',events:1},clubs:clubCodes,categories,roster,
    actors:trainingRoles.flatMap(role=>role==='club'?clubCodes.map((club,i)=>({code:id('ACT-CLUB',i+1,2),role,club})):role==='athlete'?roster.map(a=>({code:'ACT-'+a.code,role,athlete:a.code})): [{code:'ACT-'+role.toUpperCase(),role}]),
    exercises:trainingExercises.map(e=>({...e,status:'pending'})),realAccounts:false,realDocuments:false,realNotifications:false,realPayments:false,importable:false};
}

function renderGuides(scenario){
  let out='# Formation TKD365 Pro — simulation uniquement\n\nRévision : '+scenario.revision+' · '+scenario.target+'\n\nLes codes ne sont ni des identifiants de connexion ni un jeu d’import. Créer séparément des comptes fictifs autorisés selon le schéma réel de recette. Les parcours existants de prise en main restent inchangés. Aucune preuve de recette n’est produite automatiquement.\n';
  for(const role of trainingRoles){
    out+='\n## '+role+'\n\n'+roleGuides[role].map(item=>'- '+item).join('\n')+'\n\n';
    for(const e of trainingExercises.filter(e=>e.role===role))out+='- '+e.id+' : '+e.instruction+' Attendu : '+e.expected+'\n';
  }
  return out;
}
const supportTemplate=options=>({...common(options),records:[]});
const exerciseTemplate=options=>({...common(options),results:trainingExercises.map(e=>({exercise:e.id,check:e.check,status:'pending',observedAt:null,reviewerRole:null}))});
const fixedSourceFiles=Object.freeze({
  'deployment/cpanel/htaccess.example':'deploy/cpanel/.htaccess.example',
  'deployment/vps/nginx-staging.conf.example':'deploy/vps/nginx-staging.conf.example',
  'deployment/vps/tkd365-staging.service.example':'deploy/vps/tkd365-staging.service.example',
  'deployment/staging/staging.env.example':'deploy/staging/staging.env.example',
  'deployment/phase28-industrialisation.md':'docs/phase28-industrialisation.md',
  'deployment/phase29-pilot-qualification.md':'docs/phase29-pilot-qualification.md',
  'deployment/pilot-dossier.example.json':'docs/templates/pilot-dossier.example.json',
  'launch-runbook.md':'docs/phase30-pilot-launch.md',
});
async function ordinaryDir(path){
  const stat=await lstat(path);
  if(!stat.isDirectory()||stat.isSymbolicLink())throw Error('Directory refused');
}
async function boundedRead(path,limit){
  const stat=await lstat(path);
  if(!stat.isFile()||stat.isSymbolicLink()||stat.size<1||stat.size>limit)throw Error('File refused');
  const h=await open(path,constants.O_RDONLY|constants.O_NOFOLLOW);
  try{
    const checked=await h.stat();
    if(!checked.isFile()||checked.size!==stat.size||checked.ino!==stat.ino||checked.dev!==stat.dev)throw Error('File changed');
    const b=Buffer.alloc(checked.size);let offset=0;
    while(offset<b.length){const {bytesRead}=await h.read(b,offset,b.length-offset,offset);if(!bytesRead)throw Error('File changed');offset+=bytesRead;}
    if((await h.stat()).size!==b.length)throw Error('File changed');return b;
  }finally{await h.close();}
}
export async function trainingKitFiles(sourceRoot,options){
  const s=buildTrainingScenario(options);
  const files=new Map([
    ['scenario.json',Buffer.from(json(s))],['guides-by-role.md',Buffer.from(renderGuides(s))],
    ['exercise-results.example.json',Buffer.from(json(exerciseTemplate(options)))],
    ['support-log.example.json',Buffer.from(json(supportTemplate(options)))],
    ['support-categories.json',Buffer.from(json(supportCategories))],
  ]);
  for(const [name,path] of Object.entries(fixedSourceFiles))files.set(name,await boundedRead(join(sourceRoot,path),262144));
  const inventory=[...files].sort(([a],[b])=>a.localeCompare(b,'en')).map(([path,bytes])=>({path,bytes:bytes.length,sha256:sha(bytes)}));
  files.set('manifest.json',Buffer.from(json({...common(options),clubs:options.clubs,participants:options.participants,kind:'training-material-not-release-artifacts',files:inventory})));
  return files;
}
async function outputLocation(sourceRoot,requested){
  const absolute=resolve(requested),parent=dirname(absolute);
  await ordinaryDir(parent);
  const trusted=await realpath(sourceRoot),realParent=await realpath(parent);
  if(realParent===trusted||realParent.startsWith(trusted+sep))throw Error('Outside checkout required');
  return join(realParent,basename(absolute));
}
const summary=(options,files)=>({...common(options),clubs:options.clubs,participants:options.participants,exercises:trainingExercises.length,files:files.size,status:'training-kit-verified'});

/** A new directory only. No overwrite, no live keys, no deployed artefacts. */
export async function createTrainingKit(sourceRoot,requested,options){
  const files=await trainingKitFiles(sourceRoot,options),output=await outputLocation(sourceRoot,requested);
  await mkdir(output,{mode:0o700});
  try{
    for(const [name,bytes] of files){
      const file=join(output,name);await mkdir(dirname(file),{recursive:true,mode:0o700});
      await writeFile(file,bytes,{mode:0o600,flag:'wx'});
    }
    return await verifyTrainingKit(sourceRoot,output,options);
  }catch(err){await rm(output,{recursive:true,force:true});throw err;}
}

/** Compare every byte against the trusted checkout, not the included manifest. */
export async function verifyTrainingKit(sourceRoot,requested,options){
  const expected=await trainingKitFiles(sourceRoot,options),root=await outputLocation(sourceRoot,requested);
  await ordinaryDir(root);
  const remaining=new Set(expected.keys()),prefixes=new Set();
  for(const path of expected.keys()){const parts=path.split('/');for(let i=1;i<parts.length;i++)prefixes.add(parts.slice(0,i).join('/'));}
  async function scan(dir,prefix=''){
    for(const entry of await readdir(dir)){
      const key=prefix+entry,full=join(dir,entry),stat=await lstat(full);
      if(stat.isSymbolicLink())throw Error('Link refused');
      if(stat.isDirectory()){if(!prefixes.has(key))throw Error('Unexpected directory');await scan(full,key+'/');}
      else{
        if(!remaining.has(key)||!stat.isFile())throw Error('Unexpected file');
        const bytes=await boundedRead(full,262144);
        if(!bytes.equals(expected.get(key)))throw Error('Training file differs');
        remaining.delete(key);
      }
    }
  }
  await scan(root);if(remaining.size)throw Error('Missing training files');
  return summary(options,expected);
}

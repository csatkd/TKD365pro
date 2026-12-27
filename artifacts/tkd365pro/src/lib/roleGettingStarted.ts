export interface GettingStartedStep {
  id: string;
  title: string;
  description: string;
  href: string;
  tip: string;
}

export interface RoleGettingStartedGuide {
  label: string;
  introduction: string;
  steps: GettingStartedStep[];
}

export const ROLE_GETTING_STARTED: Partial<Record<string, RoleGettingStartedGuide>> = {
  federation: {
    label: 'Fédération',
    introduction: 'Les premières actions pour préparer et superviser les activités fédérales.',
    steps: [
      {
        id: 'staff',
        title: 'Vérifier les accès du staff',
        description: 'Invitez les collaborateurs et attribuez les rôles nécessaires.',
        href: '/federation-staff-management',
        tip: 'Attribuez uniquement les permissions nécessaires à chaque fonction.',
      },
      {
        id: 'competition',
        title: 'Préparer une compétition',
        description: 'Définissez les dates, catégories et règles avant l’ouverture des inscriptions.',
        href: '/competition-definition',
        tip: 'Relisez les catégories et les délais avant de publier une compétition.',
      },
      {
        id: 'results',
        title: 'Contrôler les résultats',
        description: 'Vérifiez les résultats avant leur publication officielle.',
        href: '/results-publication-gate',
        tip: 'Une publication ne doit intervenir qu’après validation des résultats.',
      },
    ],
  },
  ligue: {
    label: 'Ligue',
    introduction: 'Les étapes utiles pour suivre les clubs et organiser les activités régionales.',
    steps: [
      {
        id: 'clubs',
        title: 'Vérifier les clubs affiliés',
        description: 'Consultez les fiches et repérez les dossiers à actualiser.',
        href: '/clubs-directory',
        tip: 'Confirmez l’affiliation avant de rattacher des athlètes ou d’accorder des accès.',
      },
      {
        id: 'events',
        title: 'Consulter les compétitions',
        description: 'Vérifiez le calendrier et les échéances régionales.',
        href: '/competitions',
        tip: 'Vérifiez les dates et les catégories avant de communiquer le calendrier aux clubs.',
      },
      {
        id: 'officials',
        title: 'Suivre les désignations',
        description: 'Affectez les arbitres aux compétitions de votre ligue.',
        href: '/referee-assignment',
        tip: 'Confirmez la disponibilité des officiels avant de finaliser les affectations.',
      },
    ],
  },
  club: {
    label: 'Club',
    introduction: 'Un parcours rapide pour tenir à jour vos membres et leurs inscriptions.',
    steps: [
      {
        id: 'club-record',
        title: 'Vérifier la fiche du club',
        description: 'Contrôlez les informations et le compte du club.',
        href: '/club-manager',
        tip: 'Une fiche à jour facilite les affiliations, les badges et les inscriptions.',
      },
      {
        id: 'members',
        title: 'Mettre à jour les membres',
        description: 'Ajoutez les athlètes et vérifiez leurs licences.',
        href: '/club-members-management',
        tip: 'Vérifiez l’identité, la licence et le statut du membre avant une inscription.',
      },
      {
        id: 'registrations',
        title: 'Inscrire les athlètes',
        description: 'Consultez les compétitions ouvertes et inscrivez les participants.',
        href: '/club-competition-registration',
        tip: 'Respectez les dates limites et confirmez la catégorie de chaque athlète.',
      },
    ],
  },
  arbitre: {
    label: 'Arbitre',
    introduction: 'Les étapes essentielles avant, pendant et après une désignation.',
    steps: [
      {
        id: 'assignments',
        title: 'Consulter vos désignations',
        description: 'Vérifiez les compétitions, horaires et tatamis attribués.',
        href: '/referee-dashboard',
        tip: 'Signalez toute indisponibilité avant la validation définitive du planning.',
      },
      {
        id: 'scores',
        title: 'Saisir un score',
        description: 'Ouvrez le match affecté et consignez le résultat.',
        href: '/arbitre-live-scoring',
        tip: 'En cas de réseau faible, la file de scores indique clairement l’état de synchronisation.',
      },
      {
        id: 'results',
        title: 'Vérifier la transmission',
        description: 'Contrôlez que le résultat apparaît après sa saisie.',
        href: '/match-results',
        tip: 'Un conflit reste à examiner; ne ressaisissez pas un résultat déjà signalé en conflit.',
      },
    ],
  },
  athlete: {
    label: 'Athlète',
    introduction: 'Les premières vérifications pour participer et suivre votre progression.',
    steps: [
      {
        id: 'profile',
        title: 'Vérifier votre profil',
        description: 'Contrôlez votre identité, votre licence et votre club.',
        href: '/athlete-my-profile',
        tip: 'Signalez rapidement toute erreur de nom, de club ou de licence à votre club.',
      },
      {
        id: 'competitions',
        title: 'Trouver une compétition',
        description: 'Consultez les compétitions ouvertes et leurs catégories.',
        href: '/athlete-competition-browser',
        tip: 'Vérifiez les conditions d’âge, de poids et la date limite avant de vous inscrire.',
      },
      {
        id: 'progress',
        title: 'Suivre votre parcours',
        description: 'Retrouvez vos inscriptions, résultats et grades.',
        href: '/athlete-dashboard',
        tip: 'Vérifiez les informations après chaque compétition ou passage de grade.',
      },
    ],
  },
};

export function getRoleGettingStartedTip(
  role: string,
  pathname: string,
): {
  guide: RoleGettingStartedGuide;
  step: GettingStartedStep;
  nextStep: GettingStartedStep | null;
} | null {
  const guide = ROLE_GETTING_STARTED[role];
  if (!guide) return null;

  const currentPath = pathname.replace(/\/+$/, '') || '/';
  const index = guide.steps.findIndex(
    (step) => (step.href.replace(/\/+$/, '') || '/') === currentPath,
  );
  if (index < 0) return null;

  return {
    guide,
    step: guide.steps[index],
    nextStep: guide.steps[index + 1] ?? null,
  };
}

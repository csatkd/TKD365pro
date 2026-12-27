# Phase 12 — intégrité transactionnelle et continuité de la saisie PSS

## Développement contrôlé

Cette phase dépend de la PR #18 (phase 11 validée en CI). Elle ne change ni
le lockfile ni les protections existantes et n'applique aucun SQL à une instance.
Le protocole historique reste disponible ; il n'offre pas les garanties v2.

### Nouveau contrat PSS v2 (opt-in)

Un adaptateur peut proposer un score actif avec `event_id` UUID stable et
`expected_session_version` (valeur exacte du `updated_at` vérifié, y compris
pour un dispositif matériel). Il doit conserver l'identifiant et la totalité des
champs normalisés jusqu'à obtention d'un verdict. Changer d'identifiant après une
réponse perdue peut dupliquer une opération : ne jamais le faire automatiquement.
Un événement hors ordre est refusé lorsque la version, le match ou le round ne
correspond plus. Il ne suffit pas de relire une version récente pour réétiqueter
un ancien événement.

| Résultat | Action de l'opérateur |
|---|---|
| 200, replayed=false | Transaction appliquée ; relire le tableau |
| 200, replayed=true | Même opération déjà appliquée ; ne pas renvoyer ; lire l'état courant |
| 409 | Conflit sans nouvelle écriture confirmée ; relire et faire vérifier |
| 400/403 | Entrée invalide ou droits insuffisants |
| 503, délai dépassé ou réponse illisible | Résultat non confirmé, conserver l'identifiant ; pas de repli legacy |

Le fichier [SQL proposé](sql/phase12-pss-atomic-proposal.sql) est volontairement
**hors des migrations et workflows d'application**. Il propose une RPC invoker
sur le même utilisateur, avec contrôle de rôle actif en base, verrou de la session,
comparaison de version, identifiant de flux unique et insertion/mise à jour
dans une même transaction. Un résultat rejoué confirme la transaction passée,
pas l'état instantané du tableau. Le script de recette charge le SQL uniquement
dans un cluster PostgreSQL local jetable, sur des données fabriquées.

Le protocole existant continue sans event_id ; un appel avec event_id ne bascule
jamais vers les deux écritures historiques, y compris si la RPC est absente.
La saisie manuelle existante reste volontairement sur le protocole historique
jusqu'à la validation du SQL réel et des adaptateurs.

### Journal de reprise manuelle

Avant le POST, conserver localement un marqueur avec le compte, la cible
compétition/tatami/combat/round, la version et les valeurs de la saisie. Une
réponse perdue ou une propagation non confirmée bloque une nouvelle saisie
même après fermeture de la fenêtre ou rechargement. Aucun secret ni token
n'est conservé. Les autres comptes ne lisent pas ce journal via l'interface.
Un journal illisible ou un stockage indisponible interdit le POST.
Le délai de 20 secondes ne signifie jamais que le serveur n'a rien écrit.
Le verrou Web Locks est utilisé quand disponible ; sans cette API, le contrôle
local est une protection au mieux et ne constitue pas un verrou distribué.
Le navigateur, l'administrateur de l'appareil et l'effacement du stockage
peuvent altérer/effacer ce journal ; il ne remplace pas un journal serveur.

La confirmation explicite « J'ai vérifié le flux et le tableau » est une
déclaration de l'opérateur, pas une preuve de synchronisation. Elle conserve
l'état reviewed après une nouvelle lecture accessible et unique de la session, puis oblige à refaire une lecture du combat. Le marqueur local
conserve la dernière tentative, pas un historique illimité. Pas de réémission
automatique. Les files hors ligne des autres disciplines restent inchangées.

## Recette préalable à toute activation du v2

- Relever les types réels, les contraintes, les triggers et les RLS des tables
  `pss_data_feeds`, `tatami_sessions` et `user_profiles` dans un environnement
  de recette autorisé. Le prototype suppose des UUID pour les id, une version
  timestamptz, une colonne raw_payload jsonb et les valeurs de source compatibles.
  Vérifier une contrainte UNIQUE (competition_id,tatami_number) et PK de flux.
- Vérifier SELECT/INSERT/UPDATE existants pour chaque rôle, les affects réelles
  compétition/tatami et les gardes de clôture. Aucun GRANT de table ni politique
  permissive n'est ajouté. Ne pas activer si les utilisateurs peuvent fabriquer
  ou réécrire les reçus via un chemin direct ; examiner séparément la restriction
  de ces chemins et la visibilité du raw_payload/actor_id. La recette fictive
  ne prouve pas ces droits sur une instance réelle.
- Tester l'horodatage sous les triggers réels (précision, progression stricte),
  deux sessions simultanées, deux opérateurs, déconnexion après commit,
  replay de l'identifiant avant et après changement de combat, clôture et
  rollback après tentative d'insertion.
- Tester les adaptateurs Daedo/KPNP avec un numéro d'événement stable et
  une version vérifiée avant envoi, sans réétiquetage ni retour automatique
  au protocole historique. Vérifier la charge et la latence sur réseau local.
- Vérifier en recette le parcours après rechargement, changement de compte,
  deux onglets, stockage plein/endommagé et perte de connexion. Les données
  existantes ne doivent pas être modifiées pour la recette.
- Sauvegarde, validation des habilitations par responsable, autorisation
  explicite d'installation, activation de clients compatibles et procédure de
  retour arrière contrôlée. Retirer le RPC uniquement après arrêt des
  adaptateurs v2 et rapprochement des événements incertains.

Aucun changement de schéma, de configuration ou de données de production
n'est autorisé par cette phase seule.

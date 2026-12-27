# Vérification du mode hors ligne sur appareils de compétition

## Périmètre

La validation physique doit couvrir les navigateurs communiqués :

| Appareil | Navigateur |
| --- | --- |
| Android | Chrome, Firefox, Edge, Opera |
| iPhone | Safari, Opera |
| iPad | Safari, Opera |

Sur iPhone et iPad, Opera utilise le moteur WebKit d’iOS. Le test reste utile pour vérifier son interface et son comportement propre.

## Préparation sûre

1. Utiliser uniquement le projet Supabase de développement et une compétition de test jetable.
2. Préparer un compte de pointage et un compte arbitre autorisés sur cette compétition.
3. Noter le modèle de l’appareil, la version du système et la version exacte du navigateur.
4. Charger les données de la compétition pendant que le réseau fonctionne et vérifier l’heure de la dernière copie.
5. Ne pas utiliser une compétition réelle et ne pas effacer le stockage d’un profil personnel pour simuler une panne.

## Scénarios par navigateur

### A. Copie hors ligne et rechargement

1. Ouvrir la gestion de la journée de compétition avec le réseau actif.
2. Vérifier que les inscrits, les combats et les horaires se chargent.
3. Couper le réseau, recharger la page, puis vérifier que la dernière copie reste visible.
4. Vérifier que l’écran indique clairement si les données sont anciennes.
5. Avec un profil de test sans copie enregistrée, vérifier que l’écran signale l’absence de données fiables au lieu d’afficher une liste vide comme si elle était à jour.

### B. Pointage et pesée

1. Dans le contrôle des inscrits, couper le réseau et enregistrer un pointage.
2. Dans le contrôle des pesées, enregistrer une pesée de test hors ligne.
3. Vérifier que les deux actions apparaissent comme en attente.
4. Recharger la page et vérifier que les actions restent en attente.
5. Rétablir le réseau; vérifier qu’elles passent à synchronisées uniquement après confirmation du serveur et qu’aucune action en double n’apparaît.

### C. Scores

1. Dans la saisie en direct, mettre hors ligne une saisie de test Kyorugi, Poomsae ou Casse.
2. Dans la saisie par créneau Kyorugi, mettre hors ligne un score de test.
3. Recharger chaque page et vérifier que le score et son état en attente sont conservés.
4. Rétablir le réseau et vérifier la synchronisation sans doublon.

### D. Conflit serveur

1. Sur un appareil, mettre en attente un pointage ou un score hors ligne.
2. Sur un second navigateur, modifier la même donnée dans la compétition de test.
3. Rétablir le réseau sur le premier appareil.
4. Vérifier que l’application signale un conflit, conserve l’action locale pour examen et ne remplace pas la valeur du serveur.

### E. Reprise après interruption

1. Pendant une action de test, couper puis rétablir le réseau.
2. Mettre l’application en arrière-plan ou verrouiller brièvement l’écran, puis revenir.
3. Vérifier que l’état en attente reste visible et que la synchronisation reprend sans double envoi.

Le stockage plein ou illisible est couvert par les tests automatisés; ne pas remplir ni corrompre manuellement le profil de navigateur d’un appareil réel.

## Résultats à consigner

Pour chaque combinaison appareil/navigateur, noter la version du système, les scénarios exécutés, le résultat (réussi/échec/non exécuté) et le message affiché. En cas d’échec, noter l’heure, l’étape et l’identifiant de la compétition de test; ne pas inclure de données personnelles d’athlètes.

## Tests automatisés du projet

Exécuter avant les essais physiques :

```sh
pnpm --filter @workspace/scripts run test:competition-offline
```


### F. Centre de préparation terrain (/offline)

1. Créer des actions fictives dans chacun des parcours hors ligne et ouvrir `/offline` avec le même compte. Vérifier les compteurs, le nombre de compétitions concernées et la date de l’action ouverte la plus ancienne.
2. Vérifier le filtre « À traiter uniquement » : les files illisibles, conflits, échecs et actions en cours restent visibles; les files vides sont masquées.
3. Ouvrir le centre dans un deuxième onglet du même profil de test. Modifier une file depuis le premier onglet; le centre doit se réactualiser. Vérifier aussi le bouton d’actualisation.
4. Se déconnecter et se connecter avec un deuxième compte de test. Les compteurs du premier compte ne doivent jamais apparaître pour le second.
5. Vérifier qu’une file illisible est signalée comme inconnue, pas comme un zéro; le total des files lisibles reste partiel. Cette situation est simulée par les tests automatisés : ne pas corrompre un profil réel.

Les cinq clés de stockage existantes et le format des actions sont conservés. La validation refuse une file entière contenant une entrée invalide ou appartenant à un autre compte, sans la filtrer ni l’écraser. Cette protection ne répare pas les données corrompues : conserver le profil de test et remonter le problème à l’administrateur. Le centre ne déclenche ni synchronisation ni écriture Supabase, et n’autorise pas le démarrage d’une compétition.

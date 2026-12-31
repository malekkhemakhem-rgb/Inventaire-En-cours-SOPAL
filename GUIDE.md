# Inventaire des encours SOPAL — v4.4.0 : guide de mise en service

La v2.1 garde l'interface de la v1 (connexion, fiche d'inventaire, page Suivi) avec les améliorations du cahier des charges v2.

Le site est un ensemble de pages HTML statiques, à déposer tel quel sur un hébergement web (GitHub Pages comme la v1, ou un serveur interne). Il fonctionne dans deux modes, réglés dans `config.js` :

| Mode | Où sont les données | Usage |
| --- | --- | --- |
| `demo` (par défaut) | Dans le navigateur de chaque poste | Essai, formation, recette |
| `firebase` | Dans la base Firebase, partagée par tous | Production |

## 1. Essayer en mode démonstration

1. Ouvrir `index.html` dans Chrome ou Edge (ou publier le dossier sur GitHub Pages).
2. Écran « Initialisation » : identifiant `admin` et le mot de passe de la ligne admin du fichier `comptes_utilisateurs.xlsx`.
3. Administration > Utilisateurs > Importer des comptes : choisir le fichier des comptes (colonnes identifiant, nom, role, Designation atelier, N°ateliers, mot_de_passe). Il crée les comptes et remplace la liste des ateliers : un atelier = une désignation regroupant un ou plusieurs centres de charge YListOFFerm, avec un seul superviseur. Réimporter un nouveau fichier met à jour les comptes existants : nom, rôle, atelier, e-mail et mot de passe (celui du fichier remplace l'ancien) ; les comptes absents du fichier sont désactivés (case cochée par défaut, liste affichée avant l'import). Une colonne « email » facultative donne l'adresse du mail d'accès.
4. Administration > Campagnes : créer une campagne, puis « Ouvrir à la saisie ».
5. Se déconnecter et se connecter avec un compte responsable : la fiche d'inventaire s'ouvre directement.

En mode démonstration, chaque navigateur a sa propre base : deux postes ne voient pas les mêmes données.

## 2. Mise en production : Firebase + GitHub Pages

La version livrée pour GitHub est déjà réglée en `MODE: "firebase"` sur le projet Firebase de la v1 (`inventaire-10c24`). Elle ne contient aucune donnée SOPAL : les articles, OF et stocks sont importés dans la base Firebase, protégée par les comptes.

### 2.1 Firebase (une seule fois)

1. Console Firebase (console.firebase.google.com) > projet `inventaire-10c24` > Realtime Database > ⋮ > **Exporter en JSON** : sauvegarde des saisies 2025 de la v1 (`fiches`, `ArticlesSansOF`, `OFManquants`). Ces données restent dans la base mais ne sont plus lisibles une fois les nouvelles règles publiées : la v1 cesse de fonctionner.
2. Authentication > Commencer (si besoin) > Méthode de connexion : activer **Adresse e-mail/Mot de passe**.
3. Realtime Database > **Règles** : remplacer tout le contenu par celui de `database.rules.json`, puis **Publier**.
4. Authentication > Paramètres > Domaines autorisés : ajouter `<votre-compte>.github.io`.

### 2.2 GitHub Pages

1. Sur github.com, créer un dépôt (ex. `inventaire-encours-sopal`). GitHub Pages gratuit demande un dépôt **public** (le code est visible, pas les données) ; un dépôt privé demande un abonnement GitHub payant.
2. Dans le dépôt : Add file > Upload files > « choose your files » > sélectionner **tous les fichiers** du dossier du site (Ctrl+A, 23 fichiers : pages .html, scripts .js, style.css, logo.png, fond.jpg, database.rules.json, GUIDE.md, README.md), puis Commit changes. Le site n'a aucun sous-dossier : tous les fichiers sont au même niveau.
3. Settings > Pages > Build and deployment > Source : « Deploy from a branch », branche `main`, dossier `/ (root)` > Save. Après 1 à 2 minutes, le site est à l'adresse `https://<votre-compte>.github.io/inventaire-encours-sopal/`.
4. **Immédiatement** après la mise en ligne, ouvrir l'adresse et faire l'initialisation (§1, étapes 2 à 4) : tant qu'elle n'est pas faite, la première personne connectée devient administrateur.
5. Importer les référentiels X3 en une fois (§3) : YListOFFerm, YITMMASTER et une gamme par site.

Mettre à jour le site : modifier ou redéposer les fichiers dans le dépôt GitHub ; la nouvelle version est en ligne en 1 à 2 minutes (recharger avec Ctrl+F5).

### 2.3 Où sont les données dans Firebase

- Saisies 2025 de la v1 : nœuds `fiches`, `ArticlesSansOF`, `OFManquants` à la racine. Le nouveau site ne les lit ni ne les modifie ; une fois les nouvelles règles publiées, elles ne sont plus lisibles depuis le web (seulement depuis la console Firebase). Après sauvegarde (⋮ > Exporter en JSON), elles peuvent être supprimées depuis la console.
- Nouveau site : `campagnes/<campagne>/` (`meta`, `fiches` = en-têtes des fiches, `lignes` = lignes saisies, `justifs` = OF manquants justifiés, `clotures`), `utilisateurs`, `motsDePasse`, `ateliers`, `referentiels` (états X3 importés) et `referentielsHistorique`, `journal`, `config`.

### 2.4 Comptes et mots de passe

- Les identifiants sont convertis en adresses `identifiant@inventaire-sopal.local` (aucun e-mail n'est envoyé).
- Réinitialiser les mots de passe : Administration > Utilisateurs > « 🔑 Réinitialiser les mots de passe » génère un nouveau mot de passe pour chaque compte coché (tous par défaut, sauf le vôtre), puis « ✉ Mails d'accès » ou « Exporter les comptes » pour les transmettre.
- Import du fichier des comptes : le compte administrateur connecté n'est jamais modifié par l'import (ni mot de passe, ni rôle) et un administrateur absent du fichier n'est jamais désactivé.
- Repartir de zéro (comptes perdus) : console Firebase > Realtime Database : supprimer les nœuds `utilisateurs`, `motsDePasse` et `config > initialise` ; Authentication > Users : supprimer les comptes (ou les garder : un compte dont le mot de passe Firebase est celui du fichier est repris tel quel à l'import). Ouvrir le site : la page d'initialisation revient ; créer l'administrateur, puis importer le fichier des comptes. Les campagnes, saisies et référentiels sont conservés.
- Mail d'accès : Administration > Utilisateurs > « ✉ Mail » sur une ligne, ou « ✉ Mails d'accès aux superviseurs » pour tous. Chaque bouton ouvre un mail prêt dans Outlook (messagerie par défaut du poste) avec le lien du site, l'identifiant, le mot de passe et l'atelier ; il reste à cliquer sur Envoyer. L'adresse e-mail se saisit dans « Modifier » ou vient du fichier des comptes ; le lien (SITE_URL), l'objet (MAIL_OBJET) et le texte du mail (MAIL_CORPS, avec {lien}, {identifiant}, {mot_de_passe}, {atelier}) se modifient dans config.js.
- Les mots de passe sont donnés par l'administrateur (fichier des comptes ou « Créer un compte ») et ce sont eux qui servent : les utilisateurs ne peuvent pas choisir ni changer leur mot de passe (pas de changement à la première connexion, pas de lien « Mot de passe »). Seul l'administrateur peut changer le sien (lien « Mot de passe » en haut de page) et celui des autres.
- Coffre des mots de passe : le mot de passe de chaque compte est enregistré à sa création et à chaque changement (`motsDePasse` dans la base). Seul l'administrateur peut le lire : Administration > Utilisateurs, colonne « Mot de passe » (« voir » par compte, « Afficher les mots de passe » pour tous) et « Exporter les comptes » (Excel). Chaque affichage et chaque export est tracé au journal. Les mots de passe y sont en clair : ne pas y mettre un mot de passe utilisé ailleurs.
- Nouveau mot de passe : Administration > Utilisateurs > « Nouveau mot de passe ». Le mot de passe est changé directement. Pour un compte dont le mot de passe n'est pas dans le coffre (« inconnu »), le site indique l'adresse à supprimer d'abord dans la console Firebase (Authentication > Users > ⋮ > Supprimer le compte), puis recrée l'accès avec le même identifiant et le même profil ; les saisies déjà faites restent au nom de la personne.
- Les référentiels (plusieurs Mo) sont gardés dans le navigateur de chaque poste et ne sont retéléchargés qu'après un nouvel import.
- Offre Firebase gratuite (Spark) : 1 Go stocké, 10 Go téléchargés par mois, 100 connexions simultanées, largement suffisant pour une campagne d'inventaire.

## 3. Mettre à jour les données X3

Administration > Référentiels X3 > **Import en masse** : choisissez tous les fichiers à la fois (ou déposez-les). Le site reconnaît chaque fichier, son site et sa date d'extraction ; corrigez si besoin, puis « Importer les N fichiers prêts ». Un fichier à compléter ou non reconnu reste dans la liste sans bloquer les autres. Trois états :

- **YListOFFerm** : un seul fichier pour tous les sites (colonne G « Site de prod. »). Il remplace les OF de tous les sites ; une confirmation est demandée si un site actuel n'y est plus.
- **YITMMASTER** : codes et désignations des articles, et articles exclus, par site. Il remplace les référentiels Articles et Articles exclus.
- **Gamme de fabrication (GAMMEFAB)** : un fichier par site.

Le bouton « Importer » de chaque référentiel reste utile pour associer les colonnes à la main (fichier d'un autre format).

- Formats acceptés : Excel `.xls` (export X3 / Crystal) ou `.xlsx`, ou CSV (séparateur `;` ou `,`). Une ligne de titre au-dessus des en-têtes est ignorée.
- Plusieurs fichiers peuvent être choisis en une fois (Ctrl+clic dans la fenêtre de choix, par exemple l'encours de charge extrait en plusieurs fois) : leurs lignes sont mises bout à bout, les colonnes des fichiers suivants sont recalées sur les en-têtes du premier, et une ligne identique présente dans deux fichiers n'est gardée qu'une fois. L'import remplace tout le référentiel : choisir tous les fichiers ensemble.
- Toutes les feuilles du classeur sont lues et mises bout à bout : une feuille qui reprend les mêmes en-têtes (même dans un autre ordre) ou une feuille de suite sans en-têtes est ajoutée ; une feuille vide ou aux en-têtes différents est ignorée. L'écran d'import indique, feuille par feuille, le nombre de lignes retenues, et les lignes rejetées sont désignées par « feuille + ligne ».
- YListOFFerm : toutes les lignes sont importées, et la situation (colonne Flag Suivi) décide de l'usage :
  - « En cours » : OF proposés dans la liste déroulante de la colonne OF, comptés comme OF attendus des ateliers, composants de la fenêtre des composants ;
  - « Soldé », « Prix de revient calculé » : OF absents de la liste mais acceptés si le superviseur les tape ; la ligne est enregistrée avec la remarque « OF soldé » ou « OF clos » (libellés modifiables dans config.js, REMARQUES_SITUATION_OF), filtrable dans Suivi > Alertes ;
  - « En attente », « Edité » (et toute autre situation) ou OF absent de YListOFFerm : remarque « OF inexistant » puis la ligne est supprimée automatiquement (une ligne déjà enregistrée est supprimée et l'opération est tracée au journal).
- Les OF d'un centre de charge sont rattachés à l'atelier qui le regroupe ; les centres rattachés à aucun atelier sont ajoutés comme ateliers « à compléter » (à ajouter au N° d'un atelier existant, ou à désactiver pour les masquer du Suivi).
- Le bouton « Modèle Excel » donne les colonnes attendues. Les colonnes d'un export X3 sont associées automatiquement quand leur nom est reconnu, sinon à la main.
- La version GitHub ne contient aucune donnée intégrée : tant qu'un référentiel n'est pas importé, il est vide (la version de démonstration utilise encore les données de la v1 du 8 janvier 2026).

## 3 ter. Flux de fabrication (gamme GAMMEFAB) et recoupement par flux

Référentiels X3 > « Gamme de fabrication (GAMMEFAB) » > Importer l'état X3 de la gamme de fabrication (XGAMMEFAB). Colonnes utilisées : **article = colonne A**, **atelier = colonne F** (code atelier), n° d'opération (colonne E, pour l'ordre des ateliers) et date de fin de validité (colonne C) ; dans cet export les en-têtes ne sont pas au-dessus de leurs données, l'écran d'import affiche donc la lettre et un exemple de valeur de chaque colonne pour vérifier.

- **Flux d'un article** : ateliers de sa gamme, dans l'ordre des opérations (ex. Polissage 1 → Chaine de traitement de Surface). Les lignes de gamme dont la date de fin de validité est passée sont écartées. Un OF prend le flux de son article ; un article absent de la gamme garde le seul centre de charge de l'OF (YListOFFerm). Les flux viennent uniquement de la gamme.
- **Ateliers non concernés par l'inventaire** : Administration > Ateliers, case « Concerné par l'inventaire ». Un atelier décoché (ou désactivé) est retiré de tous les flux : il n'est ni attendu, ni bloquant pour le recoupement (ex. TRGR → Estempage (03) → Usinage 1 (05) devient Estempage (03) si 05 est décoché). Un OF dont aucun atelier du flux n'est concerné n'est plus à recouper. Par défaut, les ateliers créés par le fichier des utilisateurs sont concernés ; les centres de charge sans atelier (TRGR, S/T…) et les ateliers ajoutés automatiquement « à compléter » ne le sont pas, tant que la case n'est pas cochée. La page Recoupement rappelle la liste des ateliers retirés.
- **OF à recouper** : OF en cours de YListOFFerm dont la **qté prévue** est positive. Qté prévue = qté consommée − qté réalisée : la consommation de chaque composant est ramenée en pièces de l'OF (consommée ÷ lien, lien = besoin ÷ qté prévue de l'OF) et le composant le plus avancé est retenu. Un OF fini (consommé = réalisé) ou pas encore lancé (rien de consommé) n'est pas attendu.
- **OF compté** : saisi dans l'un des ateliers de son flux. Il n'est pas « manquant » parce qu'il n'est pas dans un atelier donné ; les OF de flux différents ne sont jamais mélangés.
- **Terminer saisie** (fiche d'inventaire) : après confirmation, l'atelier est clôturé (fiches en lecture seule) et la page **Recoupement** s'ouvre. La fiche reste consultable (lien « Fiche d'inventaire (consultation) » et menu). Réouverture par l'administrateur ou la planification.
- **Page Recoupement** (menu « Recoupement ») : un seul tableau regroupe tous les flux de l'atelier choisi (« Tous les ateliers » pour l'administration et la planification). Colonnes : Article, Flux, OF, Remarque, Remarques des superviseurs (saisie, bouton Enregistrer et remarques des autres superviseurs dans la même colonne).
  - Rien n'est calculé pour un flux tant que **tous** ses ateliers concernés n'ont pas terminé : le flux occupe une ligne grisée en bas du tableau, avec l'état de chaque atelier. La page se met à jour en direct.
  - « OF non compté – À vérifier ! » : OF attendu, saisi dans aucun atelier de son flux.
  - « Dépassement » : pour le même article et le même OF, le **cumul** des quantités saisies dans tous les ateliers dépasse la qté prévue. La quantité totale et la quantité de chaque atelier du flux sont affichées ; une saisie faite dans un atelier hors du flux est ajoutée au total et signalée « (hors flux) ». Un OF en cours sans qté prévue (consommé = réalisé) mais saisi est aussi un dépassement.
  - « Écart de x % par rapport à la quantité prévue » : la quantité totale saisie est inférieure à la qté prévue.
  - Filtres : article ou OF, type de remarque, flux, lignes sans remarque.
- **Remarques** : désactivées tant que le flux n'est pas terminé. Ensuite, chaque superviseur d'un atelier du flux (et l'administrateur) saisit sa remarque et clique sur Enregistrer. Elle est gardée avec son nom, son atelier et la date, visible par tous sur la ligne ; enregistrer à nouveau remplace sa propre remarque, l'ancienne version restant au journal. Si un atelier est rouvert, le flux repasse en attente et les remarques déjà enregistrées sont conservées.
- **Valider toute la liste** (page Recoupement, atelier choisi) : bouton du superviseur de l'atelier et de l'administrateur, actif quand l'atelier et tous ses flux sont terminés. En une fois : toutes les lignes sont validées avec le nom, l'atelier et la date ; les remarques tapées sont enregistrées ; les lignes sans aucune remarque reçoivent « Écart non argumenté et validé » (REMARQUE_AUTO dans config.js) ; la liste passe « En attente de validation manager ». Les remarques sont ensuite figées et l'atelier ne peut plus être rouvert.
- **Mail au manager** : le site télécharge un brouillon de mail (.eml) avec l'objet, le texte et le récapitulatif Excel joint. L'ouvrir dans Outlook, cliquer sur Envoyer, puis « Confirmer l'envoi du mail » sur le site pour enregistrer la date. Destinataires : comptes actifs de rôle Manager ayant une adresse e-mail (Administration > Utilisateurs), pour leurs ateliers, ou pour tous si aucun atelier n'est coché. Objet et texte : MAIL_VALIDATION_OBJET et MAIL_VALIDATION_CORPS dans config.js.
- **Rôle Manager** : consulte le Recoupement et le Suivi, ne saisit rien. « Valider le recoupement » donne le statut final « Validé par le manager » ; « Renvoyer au superviseur » (motif demandé) rend la liste modifiable. L'administrateur peut enregistrer la validation d'un manager sans compte, et annuler une validation, même finale.
- **Historique** : chaque validation, mail généré, envoi, renvoi et annulation est gardé, avec la liste validée du moment. « Tous les ateliers » affiche le tableau de suivi de tous les ateliers. Si la liste change après la validation (autre atelier rouvert, nouvel import), un message le signale.

### Deuxième recoupement (menu « 2e recoupement », administrateur et planification)

- **Lecture seule** : la page lit les saisies, les clôtures et les remarques dans Firebase et n'y écrit rien. Les fichiers importés restent dans le navigateur ; ils sont à recharger si la page est fermée. Le premier recoupement et les référentiels ne changent pas.
- **Fichiers** : YListOFFerm (un ou plusieurs fichiers) et un encours de charge par site, déposés ensemble. Le site d'un encours est proposé d'après ses OF communs avec YListOFFerm ; il reste modifiable.
- **Flux** : ateliers des opérations restantes de l'OF dans l'encours de charge, dans l'ordre des opérations. OF absent de l'encours : tous ses centres de charge de YListOFFerm, signalé dans Anomalies. Les ateliers non concernés par l'inventaire sont retirés.
- **Calcul** : mêmes règles que le premier (quantité prévue, matières premières et tolérance, lien, cumul article et composant, exclusions YITMMASTER, exception des articles en 17). Tous les ateliers sont considérés comme terminés.
- **Comparaison** : une ligne par OF et article, avec les flux, quantités, écarts et valeurs des deux calculs, la cause et les remarques des superviseurs (lecture seule). Filtres : site, atelier (dans l'un des flux ou lieu de saisie), résultat. Chaque onglet a son bouton « Télécharger Excel » : il exporte toutes les lignes, quels que soient les filtres.
- **Prix** : fichier avec les colonnes Site, Article et PMP (la dernière colonne PMP s'il y en a plusieurs), un ou plusieurs sites. Valeur de l'écart = écart × PMP de l'article dans le site de l'OF. Les articles sans PMP sont listés dans Anomalies.
- **OF absent de YListOFFerm** : s'il est « En cours » dans un encours de charge, il est repris avec son article, son site (celui du fichier), son flux et sa quantité restante (reste de la dernière opération). Les OF « En attente », « Edité » et les suggestions ne sont pas repris.
- **Composants sans OF** : pour chaque composant saisi sans OF, les OF en cours du même article restés « Non compté ». Un OF dont le flux est hors des ateliers de l'inventaire est alors ajouté au deuxième recoupement. La quantité n'est affectée à aucun OF.
- L'encours de charge (YENC-CHARG) n'est plus utilisé et a été retiré des référentiels.
## 3 bis-a. Gestion multi-sites

- **Site d'un OF** : colonne G « Site de prod. » de YListOFFerm. Il décide des ateliers, de la gamme, des quantités et des exclusions appliquées à l'OF.
- **Un référentiel par site** : les données sont rangées site par site. Un import de YITMMASTER ou de gamme ne modifie que les sites qu'il contient.
  - YListOFFerm et YITMMASTER contiennent une colonne Site : un seul fichier suffit pour tous les sites.
  - Gamme : un fichier par site. Le site annoncé dans le fichier (« Borne de site du : SO1 au : SO1 ») est proposé ; un choix différent est refusé.
  - Importer depuis la ligne d'un site ne garde que les lignes de ce site.
- **YITMMASTER** : A = article, B = désignation, C = site, S = type. « Post-consommation » : refusé sur ce site. « Immédiat » : à inventorier. Tout autre type (« Pas de gestion ») est traité comme à inventorier. Sur une ligne sans OF, le site est celui de l'atelier.
- **OF dont l'article est « Post-consommation »** sur son site : il n'est ni attendu ni signalé « non compté » au recoupement.
- **Codes commençant par V** : ni pris en compte ni affichés (recherche, OF, composants, recoupement, suivi) ; leur saisie est refusée. Les débuts de code à ignorer se règlent dans `config.js` (`PREFIXES_IGNORES`).
- **Article absent de YITMMASTER** : accepté s'il figure dans YListOFFerm pour ce site, mais sans désignation ni exclusion. L'export YITMMASTER doit donc couvrir tous les sites inventoriés.
- **Unité** : YITMMASTER n'a pas de colonne unité ; la saisie propose UN, à changer si besoin (BA, KG, M pour la matière première). Une colonne unité ajoutée à l'état peut être associée avec le bouton « Importer ».
- **Ateliers** : un numéro de centre (13, 16, 22…) existe sur plusieurs sites. Il ne vaut que pour les sites écrits dans Administration > Ateliers > Site(s) X3 (« SO1 » ou « SO1, SO2 » ; vide = tous). Pour les autres sites, l'import de YListOFFerm crée un atelier à part, par exemple « 13-DZ1 », « à compléter » et non concerné par l'inventaire tant que la case n'est pas cochée. Un code propre à un site (SGUSI, APASS…) désigne toujours le même atelier.
- **À la saisie, chaque atelier reste sur son site** : la recherche d'articles et la liste des OF ne proposent que son site (« Site(s) X3 » de l'atelier). Un article ou un OF d'un autre site est refusé, avec les sites où l'article existe. Exception : un OF d'un autre site dont le parcours passe par l'atelier (ex. OF SO1 au centre SGUSI) y reste saisissable.
- **Site sans gamme** : ses OF gardent le centre de charge de YListOFFerm.
- **Anciens imports** : utilisés tant que le nouveau fichier correspondant n'est pas importé (l'ancienne gamme : pour SO1). Ensuite, le bouton « Les supprimer de la base » efface ceux qui ne servent plus.
- **Stock encours X3** : supprimé, avec la comparaison physique / informatique du Suivi et l'alerte « manque saisie MAG » qui en dépendaient.

## 3 ter-a. Matières premières (composants commençant par M)

- **Composant M** : qté prévue dans l'atelier = qté prévue − qté réalisée de l'OF, sans multiplier par le lien. Les autres composants gardent consommée − réalisée × lien.
- **Article dont tous les composants, hors post-consommation, commencent par M** : qté prévue = qté prévue − qté réalisée de l'OF. Un OF sans consommation déclarée est donc attendu lui aussi.
- **Tolérance** : Administration > Campagnes > « Matières premières et cumul des quantités » (1,5 % par défaut, modifiable par l'administrateur seulement). Jusqu'à la tolérance incluse, la saisie est acceptée sans remarque ; au-delà, « Dépassement de x % sur OF » à la saisie et « Dépassement » au recoupement. Le même encadré permet d'étendre la règle aux articles ayant **au moins un** composant M. Le réglage appartient à la campagne affichée et s'applique au prochain chargement des pages ; le recoupement et le suivi sont alors recalculés, mais la remarque des lignes déjà enregistrées ne change pas.
- **Suivi > Détail des quantités prévues par atelier** : une ligne par article, OF et atelier du flux, avec ses composants dans la même ligne quand leurs quantités sont identiques (un composant a sa propre ligne si ses quantités diffèrent ou s'il a été saisi). Les composants post-consommation (référentiel Articles exclus) n'y figurent pas. Colonnes : prévue, réalisée, prévue restante, saisie de l'atelier, total du flux, écart et statut. Par défaut, seules les matières premières sont affichées. Filtres et export Excel.

## 3 ter-b. Cumul composant / article transformé, dépassements et écarts

- **Cumul** : dans un même OF, l'article de l'OF et son composant avant transformation (codes différents) forment une seule quantité, tous ateliers confondus. Le composant concerné est le seul composant de l'OF hors post-consommation, sinon le seul composant de même racine (4 premiers caractères) que l'article. Les autres composants d'un assemblage ne sont pas additionnés : chacun est comparé à sa propre quantité prévue.
- **Unités** : même unité (celle des lignes saisies) = addition directe. Unités différentes = quantité du composant **÷ lien** (lien = qté besoin ÷ qté prévue de l'OF, soit la quantité de composant pour une pièce) avant l'addition. Exemple : 1,5 barre ÷ 0,015 = 100 pièces.
- **Dépassement** : « Dépassement de 3,2 % sur OF », calculé par rapport à la qté prévue après cumul et conversion ; affiché à la saisie et au recoupement. La remarque d'une ligne enregistrée garde le pourcentage du moment de la saisie ; le recoupement recalcule toujours.
- **Écart en moins** : « Écart de 8 % par rapport à la quantité prévue », affiché au recoupement quand tous les ateliers du flux ont terminé, et dans le Suivi.

## 3 quater. Saisie : liste des OF, composants, dépassements

- **Liste déroulante de l'OF** : dans tous les ateliers, les OF en cours de l'article saisi, puis ceux de ses articles parents (rubrique « OF de l'article parent … »). Seul le numéro d'OF est affiché. Le site vient de la colonne G de YListOFFerm : un OF de parent d'un autre site n'est jamais proposé, et les sites ne sont jamais mélangés. Si un atelier travaille pour plusieurs sites, un bouton par site affiche une liste à la fois.
- **Article parent** (article dont l'OF a des composants dans YListOFFerm) : dans tous les ateliers, le choix de l'OF ouvre automatiquement la fenêtre des composants (bouton « 🧩 Composants de l'OF » pour la rouvrir). Colonnes : Composant, Désignation, Qté présente dans l'atelier, Écart, Unité, Retirer. Aucune quantité de l'OF n'est affichée.
- **Dépassement** : si la quantité saisie (cumul de toutes les fiches pour le même article et le même OF) dépasse la quantité prévue — qté consommée − qté réalisée pour l'article de l'OF, qté consommée − qté réalisée × lien pour un composant — « Dépassement de x % sur OF » s'affiche en rouge (dans la remarque de la ligne, ou dans la colonne Écart de la fenêtre des composants). Le détail des quantités n'est pas affiché et le commentaire n'est pas obligatoire ; la ligne s'enregistre normalement.
- **Mes saisies précédentes** : une seule fiche avec tous les enregistrements de toutes vos fiches. Elle a la même présentation que la fiche d'inventaire et que son impression : en-tête, natures, lignes, composants sans OF, signatures. Il y a une fiche par atelier, tous postes réunis. Un champ filtre les deux tableaux, « Imprimer la fiche » et « Télécharger Excel » sortent ce qui est affiché, et « Ouvrir » rouvre la fiche d'origine pour la corriger. L'administrateur et la planification peuvent choisir un atelier ou « Tous les ateliers ».
- Le contrôle final des dépassements se fait sur la page **Recoupement**, sur le cumul de tous les ateliers.

- Une saisie dans un atelier hors du flux de l'OF porte la remarque « OF attendu à l'atelier … (hors flux de l'atelier) » ; un OF sans qté prévue porte « OF sans quantité prévue restante ».
- Sans gamme, les OF attendus restent ceux de YListOFFerm, avec l'ancien fonctionnement de Terminer saisie (OF manquants de l'atelier à justifier).

## 3 bis. Saisie par l'administrateur

L'administrateur peut saisir pour le compte de n'importe quel atelier : Fiche d'inventaire > choisir l'atelier dans la liste (toutes les désignations), ou cliquer sur le nom d'un atelier dans Suivi > Tableau d'avancement. Le champ « Responsable d'inventaire » est alors modifiable et pré-rempli avec le superviseur de l'atelier ; c'est ce nom qui figure sur la fiche imprimée. Chaque ligne garde l'auteur réel de la saisie (« Saisie par » dans le Suivi et le journal). L'administrateur voit et peut compléter les fiches déjà saisies par les superviseurs ; un atelier clôturé doit d'abord être rouvert.

## 4. Ce qu'il reste à compléter

- **Sites X3 des ateliers** (Administration > Ateliers) : SO1 pour les ateliers 05 à 19 et Estampage, SG1 pour Sopal Gaz, AP1, SA1, SS1 et WN1 pour Aquaplast, Sana, Sgass et Winox. Ces sites sont proposés par défaut et doivent être vérifiés.
- **Ateliers sans responsable** présents dans les OF attendus : 02, 10, 20, DZ1, S/T, S3, SANISTONE, SOPAL THYNA, TICAD, QUIVEM, CPNU, « SO1 A verifier ».
- **Rôle planification** : consulte et saisit les fiches d'inventaire de tous les ateliers (les lignes gardent son nom comme auteur), et peut mettre une remarque au recoupement après avoir choisi un atelier. « Terminer saisie » reste au superviseur et à l'administrateur. Pas d'accès à la page Administration (campagnes, utilisateurs, ateliers, référentiels, journal), réservée à l'administrateur ; les règles Firebase de la v4.1.4 le refusent aussi côté base.
- **Compte planification** : compte de service à remplacer par des comptes nominatifs.
- **Compteurs** : à créer au besoin (rôle « Compteur »), depuis Administration > Utilisateurs.

## 5. Fichiers

| Fichier | Rôle |
| --- | --- |
| `index.html` | Connexion, initialisation, changement de mot de passe |
| `inventaire.html`, `inventaire.js` | Fiche d'inventaire (format v1) : saisie contrôlée, composants sans OF, Enregistrer, Terminer saisie (OF manquants, justification, clôture), Mes saisies précédentes, impression, Excel |
| `recoupement.html`, `recoupement.js` | Recoupement centralisé : tableau unique des OF non comptés et des dépassements (cumul des ateliers du flux), remarques des superviseurs |
| `suivi.html`, `suivi.js` | Suivi (format v1) : lignes par atelier, OF prévus vs saisis, OF manquants, composants sans OF, fichiers par atelier, détails de saisie, alertes |
| `admin.html`, `admin.js` | Campagnes, utilisateurs, ateliers, imports X3, journal |
| `config.js` | Mode, projet Firebase, seuils paramétrables |
| `ref.js` | Référentiels et règles de gestion RG01 à RG14 |
| `store.js` | Stockage (démonstration ou Firebase) |
| `xlsx.js`, `xls.js`, `charts.js` | Excel (.xlsx, .xls) et graphiques, sans bibliothèque externe |
| `ref_v1.js` | Données X3 intégrées : vide dans la version GitHub (données de la v1 en démonstration) |
| `database.rules.json` | Règles d'accès à publier dans Firebase |

Le fichier `comptes_utilisateurs` (CSV et Excel) contient des mots de passe : il est fourni à part, et ne doit jamais être déposé avec le site.

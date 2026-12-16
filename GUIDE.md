# Inventaire des encours SOPAL — v2.9.7 : guide de mise en service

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
2. Dans le dépôt : Add file > Upload files > « choose your files » > sélectionner **tous les fichiers** du dossier du site (Ctrl+A, 21 fichiers : pages .html, scripts .js, style.css, logo.png, fond.jpg, database.rules.json, GUIDE.md, README.md), puis Commit changes. Le site n'a aucun sous-dossier : tous les fichiers sont au même niveau.
3. Settings > Pages > Build and deployment > Source : « Deploy from a branch », branche `main`, dossier `/ (root)` > Save. Après 1 à 2 minutes, le site est à l'adresse `https://<votre-compte>.github.io/inventaire-encours-sopal/`.
4. **Immédiatement** après la mise en ligne, ouvrir l'adresse et faire l'initialisation (§1, étapes 2 à 4) : tant qu'elle n'est pas faite, la première personne connectée devient administrateur.
5. Importer les référentiels X3 (§3), y compris les articles exclus (fichier `Articles_exclus_v1.xlsx` fourni si vous n'avez pas d'extraction plus récente).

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

Administration > Référentiels X3 > Importer, pour chacun des référentiels : articles, OF en cours (état X3 YListOFFerm, qui fournit les liens article / OF et les composants), encours de charge (OF attendus par atelier), stock encours, articles exclus.

- Formats acceptés : Excel `.xls` (export X3 / Crystal) ou `.xlsx`, ou CSV (séparateur `;` ou `,`). Une ligne de titre au-dessus des en-têtes est ignorée.
- Plusieurs fichiers peuvent être choisis en une fois (Ctrl+clic dans la fenêtre de choix, par exemple l'encours de charge extrait en plusieurs fois) : leurs lignes sont mises bout à bout, les colonnes des fichiers suivants sont recalées sur les en-têtes du premier, et une ligne identique présente dans deux fichiers n'est gardée qu'une fois. L'import remplace tout le référentiel : choisir tous les fichiers ensemble.
- Toutes les feuilles du classeur sont lues et mises bout à bout : une feuille qui reprend les mêmes en-têtes (même dans un autre ordre) ou une feuille de suite sans en-têtes est ajoutée ; une feuille vide ou aux en-têtes différents est ignorée. L'écran d'import indique, feuille par feuille, le nombre de lignes retenues, et les lignes rejetées sont désignées par « feuille + ligne ».
- YListOFFerm : toutes les lignes sont importées, et la situation (colonne Flag Suivi) décide de l'usage :
  - « En cours » : OF proposés dans la liste déroulante de la colonne OF, comptés comme OF attendus des ateliers, composants de la fenêtre d'assemblage ;
  - « Soldé », « Prix de revient calculé » : OF absents de la liste mais acceptés si le superviseur les tape ; la ligne est enregistrée avec la remarque « OF soldé » ou « OF clos » (libellés modifiables dans config.js, REMARQUES_SITUATION_OF), filtrable dans Suivi > Alertes ;
  - « En attente », « Edité » (et toute autre situation) ou OF absent de YListOFFerm : remarque « OF inexistant » puis la ligne est supprimée automatiquement (une ligne déjà enregistrée est supprimée et l'opération est tracée au journal).
- Les OF d'un centre de charge sont rattachés à l'atelier qui le regroupe ; les centres rattachés à aucun atelier sont ajoutés comme ateliers « à compléter » (à ajouter au N° d'un atelier existant, ou à désactiver pour les masquer du Suivi).
- Le bouton « Modèle Excel » donne les colonnes attendues. Les colonnes d'un export X3 sont associées automatiquement quand leur nom est reconnu, sinon à la main.
- La version GitHub ne contient aucune donnée intégrée : tant qu'un référentiel n'est pas importé, il est vide (la version de démonstration utilise encore les données de la v1 du 8 janvier 2026).
- Le stock encours doit être figé à la date de l'inventaire : son import est bloqué une fois les comptages commencés, sauf confirmation explicite.

## 3 ter. Encours de charge (YENC-CHARG) : OF attendus par atelier

Référentiels X3 > « Encours de charge (YENC-CHARG) » > Importer l'état X3 « Encours de charge » (colonnes N° Ordre, Article, SituationOF, Atl, N°Op, Post.P, Qté Prv., QtéRest). Seuls les OF « En cours » sont gardés.

- Une ligne = une opération restante d'un OF. Les opérations se suivent de 5 en 5 (5, 10, 15…, réglable : PAS_OPERATIONS dans config.js). Une opération absente du fichier est soldée : les pièces sont à l'opération suivante.
- Quantité présente à une opération = reste de l'opération − reste de l'opération précédente (0 avant la première opération ou après une opération soldée). Une quantité déclarée faite à une opération est forcément passée par les précédentes : le reste retenu à une opération est le plus petit reste de cette opération et des suivantes. Le total présent d'un OF est donc le reste de sa dernière opération.
- Un OF est attendu dans chaque atelier où il a une quantité présente (un même OF peut être attendu dans plusieurs ateliers) ; il doit y être compté ou justifié : compter l'OF dans un atelier ne le valide plus dans les autres.
- Terminer saisie affiche pour chaque OF manquant la quantité attendue dans l'atelier et les opérations / postes ; l'Excel ajoute la quantité comptée et l'écart.
- Liste déroulante de l'OF : dans un atelier sans assemblage, seuls les OF dont l'article saisi est le produit sont proposés ; sont masqués les OF des produits finis dont il est composant (même connus seulement par le stock encours X3) et les OF attendus uniquement dans un atelier d'assemblage (13, 17…). Dans un atelier d'assemblage, tous restent proposés.
- Liste déroulante de l'OF : quantité présente par atelier ; une saisie dans un atelier où l'OF n'a pas de quantité présente porte la remarque « OF attendu à l'atelier … ».
- Sans cet import (ou après « Supprimer l'import »), les OF attendus restent ceux de YListOFFerm.

## 3 bis. Saisie par l'administrateur

L'administrateur peut saisir pour le compte de n'importe quel atelier : Fiche d'inventaire > choisir l'atelier dans la liste (toutes les désignations), ou cliquer sur le nom d'un atelier dans Suivi > Tableau d'avancement. Le champ « Responsable d'inventaire » est alors modifiable et pré-rempli avec le superviseur de l'atelier ; c'est ce nom qui figure sur la fiche imprimée. Chaque ligne garde l'auteur réel de la saisie (« Saisie par » dans le Suivi et le journal). L'administrateur voit et peut compléter les fiches déjà saisies par les superviseurs ; un atelier clôturé doit d'abord être rouvert.

## 4. Ce qu'il reste à compléter

- **Sites X3 des ateliers** (Administration > Ateliers) : SO1 pour les ateliers 05 à 19 et Estampage, SG1 pour Sopal Gaz, AP1, SA1, SS1 et WN1 pour Aquaplast, Sana, Sgass et Winox. Ces sites sont proposés par défaut et doivent être vérifiés.
- **Ateliers sans responsable** présents dans les OF attendus : 02, 10, 20, DZ1, S/T, S3, SANISTONE, SOPAL THYNA, TICAD, QUIVEM, CPNU, « SO1 A verifier ».
- **Compte planification** : compte de service à remplacer par des comptes nominatifs.
- **Compteurs** : à créer au besoin (rôle « Compteur »), depuis Administration > Utilisateurs.

## 5. Fichiers

| Fichier | Rôle |
| --- | --- |
| `index.html` | Connexion, initialisation, changement de mot de passe |
| `inventaire.html`, `inventaire.js` | Fiche d'inventaire (format v1) : saisie contrôlée, composants sans OF, Enregistrer, Terminer saisie (OF manquants, justification, clôture), Mes saisies précédentes, impression, Excel |
| `suivi.html`, `suivi.js` | Suivi (format v1) : lignes par atelier, OF prévus vs saisis, OF manquants, composants sans OF, fichiers par atelier, comparaison physique / informatique, détails de saisie, alertes |
| `admin.html`, `admin.js` | Campagnes, utilisateurs, ateliers, imports X3, journal |
| `config.js` | Mode, projet Firebase, seuils paramétrables |
| `ref.js` | Référentiels et règles de gestion RG01 à RG14 |
| `store.js` | Stockage (démonstration ou Firebase) |
| `xlsx.js`, `xls.js`, `charts.js` | Excel (.xlsx, .xls) et graphiques, sans bibliothèque externe |
| `ref_v1.js` | Données X3 intégrées : vide dans la version GitHub (données de la v1 en démonstration) |
| `database.rules.json` | Règles d'accès à publier dans Firebase |

Le fichier `comptes_utilisateurs` (CSV et Excel) contient des mots de passe : il est fourni à part, et ne doit jamais être déposé avec le site.

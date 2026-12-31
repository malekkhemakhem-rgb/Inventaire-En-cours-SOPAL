/* =====================================================================
   Configuration du site d'inventaire des encours SOPAL — v2
   ---------------------------------------------------------------------
   MODE "demo"     : tout est stocké dans ce navigateur (essai, formation).
   MODE "firebase" : données partagées dans Firebase (production).
                     Voir GUIDE.md avant de basculer.
   ===================================================================== */
window.APP_CONFIG = {
  VERSION: "4.4.0",
  MODE: "firebase",

  // Projet Firebase (repris de la v1). Activer "Authentication > E-mail/Mot de passe"
  // et publier database.rules.json avant de passer MODE à "firebase".
  FIREBASE: {
    apiKey: "AIzaSyA8SzyPTo8ISVyQF3w6vzDJ2eBF-AR5H3k",
    authDomain: "inventaire-10c24.firebaseapp.com",
    databaseURL: "https://inventaire-10c24-default-rtdb.europe-west1.firebasedatabase.app",
    projectId: "inventaire-10c24",
    storageBucket: "inventaire-10c24.firebasestorage.app",
    messagingSenderId: "859292964342",
    appId: "1:859292964342:web:ab2ac3bb6f4b4d44df23d7"
  },

  // Les identifiants (ex. "achraf.akrout") sont transformés en adresse
  // "identifiant@<domaine>" pour Firebase. Aucun e-mail n'est envoyé.
  EMAIL_DOMAIN: "inventaire-sopal.local",

  // Règles de gestion paramétrables
  SESSION_INACTIVITE_HEURES: 12,          // EF02
  PREFIXES_IGNORES: ["V"],                // codes articles commençant ainsi : ni pris en compte ni affichés
  SITE_PRINCIPAL: "SO1",                  // site des gammes importées avant la gestion multi-sites
  UNITES: ["UN", "KG", "M", "L", "BA"],
  UNITES_DECIMALES: ["KG", "M", "L"],     // RG05
  MOTIFS_OF_NON_COMPTE: ["OF soldé", "Aucun encours physique", "À recompter", "Autre"],
  NATURES: ["Produit semi-fini", "Produit fini", "Composants", "MP", "Emballage", "Consommable"],
  FORMULAIRE: "INT51FE13.2",

  // Import YListOFFerm (colonne Flag Suivi) :
  //  - situations « en cours » : OF proposés dans la liste déroulante et attendus dans les ateliers
  //  - situations de REMARQUES_SITUATION_OF : OF acceptés en saisie manuelle, ligne enregistrée avec la remarque
  //  - toute autre situation (En attente, Edité…) et OF absent de YListOFFerm : remarque « OF inexistant »,
  //    la ligne est supprimée automatiquement
  // Mail d'accès envoyé aux utilisateurs (Administration > Utilisateurs > ✉).
  // SITE_URL : lien mis dans le mail (vide = adresse de la page ouverte par l'administrateur).
  // MAIL_OBJET / MAIL_CORPS : texte du mail ; {lien}, {identifiant}, {mot_de_passe}, {atelier}, {nom} sont remplacés.
  SITE_URL: "https://malekkhemakhem-rgb.github.io/Inventaire-En-cours-SOPAL/",
  MAIL_OBJET: "Accès au site Inventaire des encours SOPAL 2026 – Phase de test",
  MAIL_CORPS: [
    "Bonjour,",
    "",
    "Dans le cadre de la préparation de l’inventaire de fin d’année, nous vous communiquons ci-dessous vos accès au site Inventaire des encours SOPAL 2026 pour la phase de test.",
    "",
    "Le site a fait l’objet de plusieurs améliorations. Les remarques et suggestions formulées lors de l’inventaire de l’année dernière ont été prises en compte et intégrées.",
    "",
    "Lien du site : {lien}",
    "",
    "Vos identifiants de connexion :",
    "",
    "Identifiant : {identifiant}",
    "",
    "Mot de passe : {mot_de_passe}",
    "",
    "Atelier : {atelier}",
    "",
    "Date limite des tests : mardi 22/12/2026.",
    "",
    "Nous vous invitons à tester le site et à nous faire parvenir vos éventuelles remarques avant cette date.",
    "",
    "À l’issue de cette phase de test, le site sera hébergé sur le serveur afin d’être utilisé pour l’inventaire officiel de fin d’année.",
    "",
    "Cordialement,"
  ],
  // Validation globale du recoupement : remarque automatique et mail au manager ({atelier} est remplacé)
  REMARQUE_AUTO: "Écart non argumenté et validé",
  MAIL_VALIDATION_OBJET: "Validation du recoupement – Atelier {atelier}",
  MAIL_VALIDATION_CORPS: ["Bonjour,", "", "Merci de valider la liste ci-jointe contenant le recoupement de l'atelier {atelier}.", "", "Cordialement."],
  SITUATIONS_OF: ["En cours"],
  // Encours de charge (YENC-CHARG) : pas entre deux opérations d'un OF (5, 10, 15…) ; un numéro absent = opération soldée
  PAS_OPERATIONS: 5,
  REMARQUES_SITUATION_OF: { "Soldé": "OF soldé", "Prix de revient calculé": "OF clos" },
  // Ateliers d'assemblage (fenêtre des composants à la saisie d'un article PF) quand l'atelier
  // n'a pas de réglage propre dans Administration > Ateliers : codes listés + codes finissant par "ASS"
  ATELIERS_ASSEMBLAGE: ["13", "17"]
};

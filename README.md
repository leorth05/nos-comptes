# Nos comptes

Suivi des comptes perso et du compte commun, pour deux. Appli web à ajouter à l'écran d'accueil.

- Pas d'étape de construction : les fichiers sont servis tels quels par GitHub Pages.
- Connexion : Firebase Authentication. Données : Cloud Firestore. Les règles sont dans `firestore.rules.modele` ; les deux identifiants ne vont que dans la console Firebase.
- Ne jamais ajouter ici un classeur, un montant réel, une adresse mail ou un mot de passe.
- À chaque mise en ligne, changer `VERSION` dans `sw.js`, sinon les téléphones gardent l'ancienne version.
- Tests des calculs et de l'import : `npm test` (données inventées).

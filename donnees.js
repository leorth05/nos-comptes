// Connexion et données (Firebase). Chaque personne ne lit que comptes/{son identifiant}.
import * as f from './vendor/firebase.js';
const PARTIES = ['lignes', 'modeles', 'reglages', 'soldes'];
let app, auth, db, reglage;

export function demarrer(config, emulateur, surSession) {
  reglage = emulateur;
  app = f.initializeApp(config);
  auth = f.initializeAuth(app, { persistence: [f.indexedDBLocalPersistence, f.browserLocalPersistence] });
  auth.languageCode = 'fr';
  if (emulateur) f.connectAuthEmulator(auth, emulateur.auth, { disableWarnings: true });
  f.onAuthStateChanged(auth, surSession);
}
function base() {
  if (db) return db;
  db = f.initializeFirestore(app, { localCache: f.persistentLocalCache({ tabManager: f.persistentMultipleTabManager() }) });
  if (reglage) f.connectFirestoreEmulator(db, reglage.hote, reglage.port);
  return db;
}
export const connecter = (mail, mdp) => f.signInWithEmailAndPassword(auth, mail, mdp);
export const choisirMotDePasse = mail => f.sendPasswordResetEmail(auth, mail);
export async function deconnecter() {
  await f.signOut(auth);
  // Efface aussi la copie gardée sur le téléphone.
  if (db) { await f.terminate(db); await f.clearIndexedDbPersistence(db).catch(() => {}); }
  location.reload();
}

export function ouvrir(uid, recevoir, erreur) {
  const data = {}, etat = {};
  const chemin = p => f.collection(base(), 'comptes', uid, p);
  const arrets = PARTIES.map(p => f.onSnapshot(chemin(p), { includeMetadataChanges: true }, snap => {
    if (!data[p] || snap.docChanges().length) data[p] = Object.fromEntries(snap.docs.map(d => [d.id, d.data()]));
    etat[p] = snap.metadata;
    const e = Object.values(etat);
    if (e.length === PARTIES.length) recevoir({ ...data }, { horsLigne: e.some(m => m.fromCache), enAttente: e.some(m => m.hasPendingWrites) });
  }, erreur));
  return {
    fermer: () => arrets.forEach(a => a()),
    // ops : { doc: [partie, id], valeur } ; valeur null = supprimer. La promesse attend le serveur.
    async ecrire(ops) {
      for (let i = 0; i < ops.length; i += 450) {
        const lot = f.writeBatch(base());
        for (const { doc: [p, id], valeur } of ops.slice(i, i + 450)) valeur === null ? lot.delete(f.doc(chemin(p), id)) : lot.set(f.doc(chemin(p), id), valeur);
        await lot.commit();
      }
    },
  };
}

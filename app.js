import { firebaseConfig, emulateur } from './config.js';
import * as D from './donnees.js';
import * as C from './calculs.js';
import * as I from './importation.js';
import { h, icone, point, pastille, CROIX, PLUS } from './dom.js';
import { creerBilans } from './bilans.js';
import { THEMES, themeDe, appliquerTheme, estSombre, choisirMode } from './themes.js';

const $ = id => document.getElementById(id);
// Deux espaces : « perso » (les comptes de la personne connectée) et « commun ». data = celui qu'on regarde.
const tout = { perso: null, commun: null };
let espace = 'perso', data = null, uid = null, vue = 'mois', texteCherche = '';
let courant = C.moisDe(new Date()), mois = courant, aujourdhui = C.jourIso(new Date());
const cats = (esp = espace) => tout[esp].reglages.categories?.liste || (esp === 'commun' ? C.CATEGORIES_COMMUN : C.CATEGORIES);
const passer = esp => { espace = esp; data = tout[esp]; };
const moi = () => C.membreDe(tout.commun, uid), prenom = u => C.membreDe(tout.commun, u)?.prenom || '';
const nomCat = id => cats().find(c => c.id === id)?.nom || '';
const prevu = m => C.estPrevu(m, courant);

/* ---------- Écriture, message et annulation ---------- */
function ecrire(ops, texte) {
  ops = completer(ops);
  const retour = ops.map(({ esp, doc: [p, id] }) => ({ esp, doc: [p, id], valeur: tout[esp][p][id] ?? null }));
  const envoi = D.ecrire(uid, ops);
  envoi.catch(e => { console.error(e.code || e.message); annoncer("Ce changement n'a pas pu être enregistré."); });
  if (texte) annoncer(texte, () => D.ecrire(uid, retour).then(() => {}, () => annoncer("L'annulation n'a pas pu être enregistrée.")));
  return envoi;
}
// Un virement vers le commun est saisi une fois : son versement part dans le même envoi.
function completer(ops) {
  ops = ops.map(o => ({ esp: espace, ...o }));
  if (!tout.commun) return ops;
  const de = esp => I.appliquer(tout[esp], ops.filter(o => o.esp === esp));
  return [...ops, ...C.miroir(de('perso'), de('commun'), uid)];
}
// Rattrape un versement manquant, par exemple après une saisie faite avec le commun pas encore chargé.
let rattrapage = false;
function rattraper() {
  if (rattrapage || !tout.perso || !tout.commun || Object.values(etats).some(e => e.horsLigne || e.enAttente)) return;
  const ops = C.miroir(tout.perso, tout.commun, uid);
  if (!ops.length) return;
  rattrapage = true;
  D.ecrire(uid, ops).then(() => { rattrapage = false; }, e => console.error(e.code || e.message));
}
let minuterie;
function annoncer(texte, annuler) {
  clearTimeout(minuterie);
  $('message').replaceChildren(h('span', {}, texte), annuler ? h('button', { onclick() { $('message').hidden = true; annuler(); } }, 'Annuler') : '');
  $('message').hidden = false;
  minuterie = setTimeout(() => { $('message').hidden = true; }, annuler ? 8000 : 5000);
}

/* ---------- Affichage ---------- */
function afficher() {
  if (!tout.perso) return;
  data = tout[espace];
  dessinerHaut();
  document.querySelectorAll('[data-vue]').forEach(b => (vue === 'mois' ? b.dataset.espace === espace : b.dataset.vue === (vue === 'recherche' ? 'reglages' : vue)) ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  if (vue !== 'reglages' && espace === 'commun' && !(data && moi())) { $('vue').className = 'reglages'; if (!$('prenom')) $('vue').replaceChildren(...voirAccueil()); return; }
  if (vue === 'recherche' && $('cherche')) return resultats();
  $('vue').className = vue;
  if (vue === 'mois') return afficherRuban();
  if (vue === 'bilans') return bilans.afficher($('vue'));
  $('vue').replaceChildren(...{ recherche: voirRecherche, reglages: voirReglages }[vue]());
  if (vue === 'recherche') resultats();
}
// En haut : ce qu'on regarde, et le bouton jour ou nuit.
const SOLEIL = 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.4 1.4M17.6 17.6L19 19M19 5l-1.4 1.4M6.4 17.6L5 19', LUNE = 'M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z';
const deux = (choix, actuel, action, nom) => h('div', { className: 'choix deux', role: 'group', 'aria-label': nom }, choix.map(([v, t]) => h('button', { type: 'button', 'aria-pressed': String(v === actuel), onclick: () => action(v) }, t)));
const ESPACES = [['perso', 'Perso'], ['commun', 'Commun']];
function dessinerHaut() {
  const garde = $('haut').contains(document.activeElement) && document.activeElement.textContent, sombre = estSombre();
  $('haut').replaceChildren(
    vue === 'bilans' || vue === 'recherche' ? deux(ESPACES, espace, e => { if (e === espace) return; passer(e); $('vue').replaceChildren(); afficher(); }, 'Comptes affichés') : h('p', {}, vue === 'reglages' ? 'Nos comptes' : espace === 'commun' ? 'Compte commun' : 'Mes comptes'),
    h('button', { className: 'jour', 'aria-label': sombre ? 'Passer en mode jour' : 'Passer en mode nuit', onclick() { choisirMode(sombre ? 'clair' : 'sombre'); dessinerHaut(); $('haut').lastChild.focus(); } }, icone(sombre ? SOLEIL : LUNE)));
  if (garde) [...$('haut').querySelectorAll('button')].find(b => b.textContent === garde)?.focus();
}
const bilans = creerBilans({
  get commun() { return espace === 'commun'; },
  get data() { return data; }, get courant() { return courant; }, get mois() { return mois; }, set mois(m) { mois = m; },
  cats, prevu, ecrire, ouvrirFeuille, fermer: () => fermer(), refuser: (...x) => refuser(...x), erreur: () => erreur(), moisPossible: m => moisAu(rang(m)) === m,
  aller: v => aller(v), voirMois(m) { mois = m; aller('mois'); }, ligneTransaction, ligneFixe,
});
const aller = v => { vue = v; if (v !== 'recherche') texteCherche = ''; $('vue').replaceChildren(); afficher(); $('vue').scrollTop = 0; };
const jour = d => new Date(d + 'T12:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
// Jours d'arrivée : chacun les active pour soi, dans son propre compte. Sans ça, rien n'en est montré, même dans le commun.
const avecJours = () => !!tout.perso?.reglages.jours?.actif;
const jourLong = d => new Date(d + 'T12:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric' });
const montantDe = x => h('span', { className: `montant ${x.type === 'R' ? 'recu' : x.montant ? 'paye' : ''}` }, x.type === 'R' ? C.euros(x.montant, '+') : C.euros(-x.montant));

function ligneTransaction(l, enPlus = '', ticket = false) {
  const infos = [enPlus, l.date && jour(l.date), !ticket && nomCat(l.categorie), l.remb && 'remboursé par le commun', espace === 'commun' && prenom(l.par)].filter(Boolean).join(' · ');
  return h('li', {}, h('button', { className: `ligne${ticket ? ' ticket' : ''}`, 'data-id': l.id, onclick: () => feuilleLigne(l) }, !ticket && pastille(l), h('span', {}, l.libelle, infos && h('small', {}, infos)), montantDe(l)));
}
function ligneFixe(x, m) {
  const n = x.tickets.length, le = avecJours() && m >= courant && C.dateFixe(m, x), infos = [nomCat(x.categorie), le && `${le <= aujourdhui ? '' : x.type === 'R' ? 'attendu ' : 'prévu '}le ${jourLong(le)}`, espace === 'commun' && prenom(data.modeles[x.id]?.par),
    n ? `${n} ticket${n > 1 ? 's' : ''}${x.reel ? `, en plus de ${C.euros(x.prevu || 0)}` : x.prevu != null ? `, prévu ${C.euros(x.prevu)}` : ''}` : x.avecTickets && !x.reel && x.prevu != null && 'montant prévu'].filter(Boolean).join(' · ');
  return [h('li', {}, h('button', { className: 'ligne', 'data-id': x.id, onclick: () => feuilleFixe(x.id, m, x.type) }, pastille(x), h('span', {}, x.libelle, infos && h('small', {}, infos)), x.vide ? h('span', { className: 'montant' }, 'vide') : montantDe(x))),
    ...x.tickets.map(t => ligneTransaction(t, '', true))];
}
function pageMois(mois) {
  const { fixes, transactions } = C.detailMois(data, mois), t = C.totauxMois(data, mois), report = C.reportDe(data, mois);
  const partie = (titre, type, total) => h('section', {}, h('h2', {}, titre, h('span', { className: type === 'R' ? 'recu' : 'paye' }, C.euros(total))),
    h('ul', { className: 'liste' }, fixes.filter(f => f.type === type).map(f => ligneFixe(f, mois)),
      h('li', {}, h('button', { className: 'ligne ajout', onclick: () => feuilleFixe(null, mois, type) }, h('i', { className: 'pastille' }, icone(PLUS)), h('span', {}, type === 'R' ? 'Ajouter un revenu fixe' : 'Ajouter une dépense fixe')))));
  // Ce qui reste vraiment : le mois et ce qui vient des mois d'avant. Sans report (avant janvier 2027), c'est le bilan du mois.
  const reste = t.bilan + (report ?? 0);
  const part = t.revenus ? Math.min(100, Math.round(t.depenses * 100 / t.revenus)) : t.depenses ? 100 : 0;
  return [
    h('div', { className: 'resume' },
      h('div', { className: `hero ${prevu(mois) ? 'futur' : reste < 0 ? 'rouge' : 'vert'}` },
        h('p', { className: 'sur' }, report != null ? (prevu(mois) ? 'Reste prévu, report compris' : 'Reste, report compris') : prevu(mois) ? 'Bilan net prévu' : 'Bilan net'),
        h('p', { className: 'grand' }, C.euros(reste)),
        h('div', { className: 'jauge', 'aria-hidden': 'true' }, h('i', { style: `width:${part}%` })),
        h('p', { className: 'sous' }, t.revenus ? `${Math.round(t.depenses * 100 / t.revenus)} % des revenus ${prevu(mois) ? 'à dépenser' : 'dépensés'}` : 'Aucun revenu ce mois-ci'),
        report != null && h('div', { className: 'reports' },
          h('p', { className: 'bilan' }, h('span', {}, prevu(mois) ? 'Bilan prévu du mois seul' : 'Bilan du mois seul'), h('b', {}, C.euros(t.bilan))),
          h('p', { className: 'report' }, h('span', {}, "Report du mois d'avant"), h('b', {}, C.euros(report, report > 0 ? '+' : ''))))),
      h('div', { className: 'tuiles' },
        h('p', { className: 'tuile entre' }, icone('M7 17L17 7M9 7h8v8'), h('span', {}, 'Revenus'), h('b', {}, C.euros(t.revenus))),
        h('p', { className: 'tuile sort' }, icone('M17 7L7 17M7 9v8h8'), h('span', {}, 'Dépenses'), h('b', {}, C.euros(t.depenses))))),
    avecJours() && mois === courant && carteAttente(), espace === 'commun' && cartesCommun(mois), bilans.alerte(mois), partie('Revenus fixes', 'R', t.revenusFixes), partie('Dépenses fixes', 'D', t.depensesFixes),
    h('section', {}, h('h2', {}, 'Transactions', h('span', {}, String(transactions.length))),
      transactions.length > 0 && h('p', { className: 'soustotal' }, h('span', {}, 'Revenus ', h('b', { className: 'recu' }, C.euros(t.revenusPonctuels, t.revenusPonctuels ? '+' : ''))), h('span', {}, 'Dépenses ', h('b', { className: 'paye' }, C.euros(0 - t.depensesVariables || 0)))),
      h('ul', { className: 'liste' }, transactions.length ? transactions.map(l => ligneTransaction(l)) : h('li', { className: 'vide' }, 'Aucune transaction pour ce mois.'))),
  ];
}
// L'argent compté dans le mois mais pas encore arrivé.
function carteAttente() {
  const d = C.disponible(data, courant, aujourdhui);
  return d && h('div', { className: 'carte attente' },
    h('p', { className: 'sommes' }, h('span', {}, h('b', {}, d.montant < 0 ? "Il manque aujourd'hui" : "Dépensable aujourd'hui")), h('b', { className: `gros ${d.montant < 0 ? 'neg' : ''}` }, C.euros(Math.abs(d.montant)))),
    h('p', { className: 'aide' }, "Pas encore arrivé :"),
    d.attendus.map(f => h('p', { className: 'sommes' }, h('span', {}, `${f.libelle.trim()}, ${jourLong(f.le)}`), h('b', { className: 'recu' }, C.euros(f.montant, '+')))));
}
/* ---------- Compte commun ---------- */
const carte = (titre, texte, bouton, action) => h('div', { className: 'carte info' }, h('p', {}, h('b', {}, titre)), h('p', {}, texte), bouton && h('button', { className: 'principal', onclick: action }, bouton));
function cartesCommun(m) {
  const vide = [...Object.values(data.lignes), ...Object.values(data.modeles)].every(x => x.lien), classer = C.aClasser(data), v = C.versements(data, m);
  return h('div', {},
    vide && carte('Rien ici pour le moment', 'Importe le fichier Excel de votre compte commun, ou ajoute vos lignes avec le bouton +.', 'Importer le fichier', choisirFichier),
    C.aRelier(data, uid).length > 0 && carte('Quel versement est le tien ?', `À partir de ${C.nomMois(C.DEBUT_REPORT).toLowerCase()}, tu le saisiras une seule fois, dans tes comptes.`, 'Choisir mon versement', feuilleRelier),
    classer.length > 0 && carte(`${classer.length} libellé${classer.length > 1 ? 's' : ''} à classer`, "Le fichier commun n'avait pas de catégories. J'en propose une pour chacun, à vérifier.", 'Vérifier les catégories', feuilleClasser),
    v.length > 0 && h('section', {}, h('h2', {}, 'Versements'), h('ul', { className: 'liste simple' }, v.map(x => h('li', { className: 'sommes' }, h('span', {}, x.prenom), h('b', { className: x.montant ? 'recu' : '' }, C.euros(x.montant)))))));
}
// Commun pas encore ouvert côté serveur, pas chargé, ou première visite : on demande juste un prénom.
function voirAccueil() {
  const titre = h('h1', {}, 'Compte commun');
  if (communRefuse) return [titre, carte("Il n'est pas encore ouvert", "Il manque une autorisation dans Firebase. Tes comptes perso marchent normalement.", 'Réessayer', () => location.reload())];
  if (!data || etats.commun?.horsLigne) return [titre, h('p', { className: 'aide' }, navigator.onLine ? 'Chargement…' : 'Il faut du réseau pour la première ouverture.')];
  const champ = h('input', { id: 'prenom', autocomplete: 'given-name', maxLength: 30 });
  return [titre, h('p', { className: 'aide' }, 'Vous le voyez et le modifiez tous les deux. De tes comptes perso, seuls tes versements y apparaissent.'),
    h('form', { onsubmit(e) { e.preventDefault(); const p = champ.value.trim(); if (!p) return champ.focus(); champ.id = ''; ecrire(C.relier(tout.perso, tout.commun, uid, p)); } },
      h('label', { htmlFor: 'prenom' }, 'Ton prénom, pour savoir qui ajoute quoi'), champ, h('button', { className: 'principal' }, 'Continuer'))];
}
function feuilleRelier() {
  const l = C.aRelier(tout.commun, uid), p = C.virementPerso(tout.perso), debut = C.nomMois(C.DEBUT_REPORT).toLowerCase();
  const choisir = (ancien, aucun) => { fermer(); ecrire(C.relier(tout.perso, tout.commun, uid, moi().prenom, ancien, aucun), ancien ? 'Versement relié à tes comptes.' : 'Noté.'); };
  ouvrirFeuille('Mon versement', [
    h('p', {}, `Touche la ligne qui est ton virement. À partir de ${debut}, elle suivra toute seule la dépense « Compte commun » de tes comptes. Les mois d'avant ne changent pas.`),
    h('p', { className: 'aide' }, p ? `Dans tes comptes : ${p.libelle.trim()}, ${C.euros(p.montant || 0)}. C'est ce montant qui comptera.` : 'Cette dépense sera créée dans tes comptes, avec le même montant.'),
    h('ul', { className: 'liste simple' }, l.map(f => h('li', {}, h('button', { type: 'button', className: 'ligne', onclick: () => choisir(f.id) }, h('span', {}, f.libelle.trim()), h('span', { className: 'montant' }, C.euros(f.montant))))))],
  [h('button', { type: 'button', className: 'second', onclick: () => choisir('', true) }, "Aucune n'est à moi")]);
}
function feuilleClasser() {
  const l = C.aClasser(tout.commun).map(g => ({ g, champ: h('select', { 'aria-label': `Catégorie de ${g.nom}` }, cats('commun').map(c => h('option', { value: c.id, selected: c.id === g.propose }, c.nom))) }));
  ouvrirFeuille('Catégories proposées', [h('p', { className: 'aide' }, 'Change celles qui ne vont pas, puis valide. Aucun montant ne change.'),
    l.map(({ g, champ }) => h('div', { className: 'classe' }, h('span', {}, g.nom, h('small', {}, g.modeles.length ? 'ligne fixe' : `${g.lignes.length > 1 ? `${g.lignes.length} lignes, ` : ''}${C.euros(g.montant)}`)), champ))],
  [h('button', { className: 'principal' }, 'Valider')], () => { fermer(); ecrire(C.classement(tout.commun, l.map(({ g, champ }) => ({ groupe: g, categorie: champ.value }))), 'Catégories enregistrées.'); });
}
// Un versement se modifie dans les comptes de la personne qui l'a fait.
function ouvrirVersement(x, partie, m) {
  const id = x.lien === uid && C.sourceDe(tout.perso, partie, x.id, uid);
  if (!id) return annoncer(x.lien === uid ? 'Ce versement est en cours de mise à jour.' : `Versement de ${prenom(x.lien)}, à modifier depuis son compte.`);
  passer('perso'); mois = m; aller('mois');
  partie === 'modeles' ? feuilleFixe(id, m, 'D') : feuilleLigne({ id, ...tout.perso.lignes[id] });
}
/* Le ruban des mois : on glisse du doigt, l'iPhone gère l'élan et l'arrêt. 3 ans en arrière, 2 ans en avant.
   Seuls les mois proches sont remplis. */
const AVANT = 36, APRES = 24, origine = courant, calme = matchMedia('(prefers-reduced-motion: reduce)');
const moisAu = i => C.decaler(origine, i - AVANT);
const rang = m => Math.max(0, Math.min(AVANT + APRES, AVANT + (Number(m.slice(0, 4)) - Number(origine.slice(0, 4))) * 12 + Number(m.slice(5)) - Number(origine.slice(5))));
const pages = Array.from({ length: AVANT + APRES + 1 }, () => h('div', { className: 'page' }));
const ruban = h('div', { id: 'ruban' }, pages), entete = h('div', { className: 'entete' });
let repos;
function afficherRuban() {
  const neuf = ruban.parentNode !== $('vue');
  if (neuf) $('vue').replaceChildren(entete, ruban);
  remplir(true); dessinerEntete();
  if (neuf) placer();
}
function remplir(tout) {
  const i = rang(mois);
  pages.forEach((p, k) => {
    p.inert = k !== i;
    if (Math.abs(k - i) <= 2) { if (tout || !p.firstChild) p.replaceChildren(...pageMois(moisAu(k)).filter(Boolean)); }
    else if (p.firstChild) p.replaceChildren();
  });
}
function dessinerEntete() {
  const i = rang(mois), bouton = (nom, n, d) => h('button', { className: 'rond', 'aria-label': nom, disabled: !pages[i + n], onclick: () => allerMois(moisAu(rang(mois) + n), true) }, icone(d));
  const garde = document.activeElement?.closest?.('.entete') && document.activeElement.getAttribute('aria-label');
  entete.replaceChildren(bouton('Mois précédent', -1, 'M15 5l-7 7 7 7'),
    h('div', { className: 'titre' }, h('h1', { 'aria-live': 'polite' }, C.nomMois(mois)),
      mois === courant ? h('p', { className: 'statut reel' }, 'Réel · en cours')
        : h('button', { className: `statut ${prevu(mois) ? 'futur' : 'reel'}`, 'aria-label': `${prevu(mois) ? 'Prévisionnel' : 'Réel'}, revenir au mois en cours`, onclick: () => allerMois(courant, true) }, `${prevu(mois) ? 'Prévisionnel' : 'Réel'} · revenir`)),
    bouton('Mois suivant', 1, 'M9 5l7 7-7 7'));
  if (garde) entete.querySelector(`[aria-label="${garde}"]`)?.focus();
}
const placer = doux => ruban.scrollTo({ left: rang(mois) * ruban.clientWidth, behavior: doux && !calme.matches ? 'smooth' : 'instant' });
function allerMois(m, doux) {
  const loin = Math.abs(rang(m) - rang(mois)) > 2;
  if (doux && !loin && !calme.matches) return ruban.scrollTo({ left: rang(m) * ruban.clientWidth, behavior: 'smooth' });
  mois = m; remplir(); dessinerEntete(); placer();
}
ruban.addEventListener('scroll', () => {
  if (!ruban.clientWidth || !data) return;
  const m = moisAu(Math.max(0, Math.min(pages.length - 1, Math.round(ruban.scrollLeft / ruban.clientWidth))));
  if (m !== mois && rang(mois) !== rang(m)) { mois = m; remplir(); dessinerEntete(); }
  clearTimeout(repos);
  repos = setTimeout(() => pages.forEach((p, k) => { if (k !== rang(mois) && p.firstChild) p.scrollTop = 0; }), 250);
}, { passive: true });
let largeur = 0;
new ResizeObserver(() => { if (ruban.clientWidth && ruban.clientWidth !== largeur) { largeur = ruban.clientWidth; placer(); } }).observe(ruban);

/* ---------- Recherche ---------- */
function voirRecherche() {
  return [h('button', { className: 'lien', onclick: () => aller('reglages') }, 'Retour aux réglages'), h('h1', {}, 'Chercher'),
    h('input', { id: 'cherche', type: 'search', placeholder: 'Libellé, catégorie ou montant', 'aria-label': 'Chercher une ligne', autocomplete: 'off', value: texteCherche, oninput() { texteCherche = this.value; resultats(); } }),
    h('div', { id: 'trouve' })];
}
function resultats() {
  const r = C.chercher(data, texteCherche, cats(), courant), max = 80;
  const parMois = Map.groupBy ? Map.groupBy(r.slice(0, max), l => l.mois) : r.slice(0, max).reduce((m, l) => m.set(l.mois, [...(m.get(l.mois) || []), l]), new Map());
  $('trouve').replaceChildren(
    texteCherche.trim() ? h('p', { className: 'aide' }, r.length ? `${r.length} ligne${r.length > 1 ? 's' : ''}${r.length > max ? `, les ${max} plus récentes sont affichées` : ''}` : 'Rien trouvé.') : '',
    ...[...parMois].map(([m, ls]) => h('section', {}, h('h2', {}, C.nomMois(m)), h('ul', { className: 'liste' }, ls.map(l => l.fixe ? ligneFixe({ ...l, tickets: [] }, m) : ligneTransaction(l))))));
}

/* ---------- Réglages ---------- */
const champFichier = h('input', { id: 'fichier', type: 'file', accept: '.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', hidden: true, onchange() { if (this.files[0]) lireFichier(this.files[0]); this.value = ''; } });
document.body.append(champFichier);
const choisirFichier = () => champFichier.click();
function voirReglages() {
  const bouton = (nom, aide, action) => h('li', {}, h('button', { className: 'ligne', onclick: action }, h('span', {}, nom, h('small', {}, aide)), icone('M9 5l7 7-7 7')));
  const partie = (titre, ...l) => h('section', {}, h('h2', {}, titre), h('ul', { className: 'liste simple' }, l));
  const dans = (esp, action) => () => { passer(esp); action(); };
  const commun = tout.commun && moi(), import_ = esp => tout[esp].reglages.import;
  const reglagesDe = esp => [
    import_(esp) && bouton('Contrôle avec le Dashboard', `Fichier importé le ${new Date(import_(esp).le).toLocaleDateString('fr-FR')}`, dans(esp, feuilleControle)),
    bouton('Catégories et budgets', 'Noms et montants par mois', dans(esp, bilans.feuilleCategories)),
    esp === 'perso' ? bouton('Comptes du patrimoine', 'Livret A, PEL, crypto…', dans(esp, bilans.feuilleComptes)) : bouton('Comptes communs', 'Pour noter le solde chaque mois', dans(esp, bilans.feuilleComptes)),
    bouton('Exporter en Excel', 'Une copie de tous les mois', dans(esp, exporter))];
  return [h('h1', {}, 'Réglages'),
    h('ul', { className: 'liste simple' }, bouton('Chercher une ligne', 'Libellé, catégorie ou montant', () => aller('recherche')), bouton('Importer un fichier Excel', 'Perso ou commun, reconnu tout seul', choisirFichier)),
    partie('Mes comptes', ...reglagesDe('perso')), commun && partie('Compte commun', ...reglagesDe('commun')),
    partie('Appli', bouton('Couleurs', themeDe(tout.perso.reglages).nom, feuilleCouleurs), bouton("Jours d'arrivée", avecJours() ? 'Activés, seulement pour toi' : 'Désactivés', changerJours), bouton('Se déconnecter', 'Efface aussi la copie gardée sur ce téléphone', sortir))].filter(Boolean);
}
const changerJours = () => { const actif = !avecJours(); ecrire([{ esp: 'perso', doc: ['reglages', 'jours'], valeur: { actif } }], actif ? "Jours d'arrivée activés." : "Jours d'arrivée désactivés."); };
// Chacun choisit ses couleurs : le choix est rangé dans son propre compte.
function feuilleCouleurs() {
  const actuel = themeDe(tout.perso.reglages).id;
  ouvrirFeuille('Couleurs', [h('p', { className: 'aide' }, 'Seulement pour ton compte, sur tous tes appareils.'),
    ...THEMES.map(t => h('button', { type: 'button', className: 'theme', 'aria-pressed': String(t.id === actuel), onclick() { fermer(); if (t.id !== actuel) ecrire([{ esp: 'perso', doc: ['reglages', 'apparence'], valeur: { theme: t.id } }], 'Couleurs changées.'); } },
      h('span', { className: 'echantillons', 'aria-hidden': 'true' }, t.apercu.map(c => h('i', { style: `background:${c}` }))), h('b', {}, t.nom), h('small', {}, t.aide)))],
  [h('button', { type: 'button', className: 'principal', onclick: fermer }, 'Fermer')]);
}
function sortir() {
  const attend = Object.values(etats).some(e => e.enAttente);
  ouvrirFeuille('Se déconnecter ?', [h('p', {}, attend ? "Attention : des lignes n'ont pas encore été envoyées et seraient perdues. Attends d'avoir du réseau." : 'Tes comptes restent enregistrés. Il faudra ton mail et ton mot de passe pour revenir.')],
    [h('button', { className: 'second danger', type: 'button', disabled: attend, onclick: () => D.deconnecter() }, 'Se déconnecter')]);
}
async function exporter() {
  const commun = espace === 'commun', reglages = { ...data.reglages, categories: { liste: cats() }, patrimoine: data.reglages.patrimoine || { comptes: commun ? C.COMPTES_COMMUN : C.COMPTES } };
  const onglets = I.pourExport({ ...data, reglages }, courant, C.reportDe, commun && prenom);
  if (!onglets) return annoncer("Il n'y a encore rien à exporter.");
  const { ecrireXlsx } = await import('./classeur.js');
  const f = new File([ecrireXlsx(onglets)], `${commun ? 'Compte commun' : 'Nos comptes'} ${C.jourIso(new Date())}.xlsx`, { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [f] })) {
    try { await navigator.share({ files: [f] }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = h('a', { href: URL.createObjectURL(f), download: f.name });
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}

/* ---------- Feuille (ajout, modification, import) ---------- */
function ouvrirFeuille(titre, corps, pied, envoyer) {
  const d = $('feuille');
  d.replaceChildren(h('form', { noValidate: true, onsubmit(e) { e.preventDefault(); envoyer?.(e.submitter); } },
    h('div', { className: 'barre' }, h('h2', { id: 'feuille-titre' }, titre), h('button', { type: 'button', className: 'rond', 'aria-label': 'Fermer', onclick: fermer }, icone(CROIX))),
    h('div', { className: 'corps' }, corps), h('div', { className: 'pied' }, pied)));
  taille();
  if (!d.open) d.showModal();
}
const fermer = () => $('feuille').close();
// Le clavier de l'iPhone recouvre la page : la feuille suit la hauteur vraiment visible.
function taille() { const v = window.visualViewport; if (innerWidth < 640 && v) { $('feuille').style.setProperty('--haut', `${v.height}px`); $('feuille').style.top = `${v.offsetTop}px`; } }
window.visualViewport?.addEventListener('resize', taille);
window.visualViewport?.addEventListener('scroll', taille);

const champMontant = v => h('input', { id: 's-montant', inputMode: 'decimal', autocomplete: 'off', placeholder: '0,00', 'aria-label': 'Montant en euros', value: C.pourSaisie(v), enterKeyHint: 'next' });
const erreur = () => h('p', { id: 's-erreur', className: 'erreur', role: 'alert' });
const refuser = (texte, champ) => { $('s-erreur').textContent = texte; champ?.focus(); return null; };

// Ajouter ou modifier une transaction. l absent = nouvelle ligne, datée d'aujourd'hui.
function feuilleLigne(l) {
  courant = C.moisDe(new Date());
  const communOuvert = !!(tout.commun && moi());
  let ou = espace === 'commun' && communOuvert ? 'commun' : 'perso';
  if (l?.lien) return ouvrirVersement(l, 'lignes', l.mois);
  if (l?.remb && ou === 'perso') {
    if (!communOuvert) return annoncer("Cette ligne est liée au compte commun, qui n'est pas chargé.");
    const id = l.id.slice(0, -2);
    if (tout.commun.lignes[id]) { l = { id, ...tout.commun.lignes[id] }; ou = 'commun'; } else { const { remb, ...reste } = l; l = reste; }
  }
  if (l?.remb && l.par !== uid) return annoncer(`Payé par ${prenom(l.par)} puis remboursé, à modifier depuis son compte.`);
  let remb = !!l?.remb;
  let type = l?.type || 'D', categorie = l?.categorie || '', modele = l?.modele || '', choisi = !!l;
  const montant = champMontant(l?.montant), date = h('input', { id: 's-date', type: 'date', value: l ? l.date || '' : C.jourIso(new Date()), onchange: () => dessiner() });
  const proches = h('div', { className: 'puces proches' }), choixType = h('div', { className: 'choix glisse' }), choixCat = h('div', { className: 'puces' }), choixOu = h('div', {}), zoneRemb = h('div', {});
  const libelle = h('input', { id: 's-libelle', autocomplete: 'off', placeholder: 'Ex. : Pizza', enterKeyHint: 'done', value: l?.libelle || '', oninput: proposerCat });
  const moisVise = () => date.value.slice(0, 7) || l?.mois || courant;
  function proposerCat() {
    if (!choisi) { const p = C.proposer(tout[ou], libelle.value, type), devine = ou === 'commun' && type === 'D' && libelle.value.trim() && C.classer(libelle.value); categorie = p?.categorie || (devine && devine !== 'autres' && cats(ou).some(c => c.id === devine) ? devine : ''); modele = p?.modele && actifs().some(f => f.id === p.modele) ? p.modele : ''; }
    dessiner();
  }
  function changerType(t) { if (t !== type) { type = t; modele = ''; } proposerCat(); }
  const actifs = () => C.detailMois(tout[ou], moisVise()).fixes.filter(f => f.type === type && (f.avecTickets || f.id === modele));
  function dessiner() {
    montant.className = type === 'R' ? 'recu' : 'paye';
    choixType.replaceChildren(...[['D', 'Dépense'], ['R', 'Revenu']].map(([t, nom]) => h('button', { type: 'button', className: t === 'R' ? 'entre' : 'sort', 'aria-pressed': String(type === t), onclick: () => changerType(t) }, nom)));
    choixType.style.setProperty('--p', type === 'R' ? 1 : 0); choixType.classList.toggle('revenu', type === 'R');
    if (!l && communOuvert) choixOu.replaceChildren(deux(ESPACES, ou, e => { if (e === ou) return; ou = e; choisi = false; modele = ''; proposerCat(); }, 'Où ajouter la ligne'));
    const vire = ou === 'perso' && communOuvert && type === 'D' && categorie === C.VIREMENT && moisVise() >= C.DEBUT_REPORT;
    zoneRemb.replaceChildren(...(ou === 'commun' && type === 'D' ? [h('button', { type: 'button', className: 'puce rembourse', 'aria-pressed': String(remb), onclick() { remb = !remb; dessiner(); } }, 'Payé par moi, remboursé par le commun'), remb && h('p', { className: 'aide' }, 'La dépense et son remboursement seront aussi notés dans tes comptes.')]
      : ou === 'commun' ? [h('p', { className: 'aide' }, `Ton virement se saisit dans Perso, en dépense « Compte commun ».`)] : [vire && h('p', { className: 'aide' }, 'Ajouté aussi comme versement dans le compte commun.')]).filter(Boolean));
    proches.replaceChildren(...C.libellesProches(tout[ou], libelle.value, type).map(n => h('button', { type: 'button', className: 'puce', onclick() { libelle.value = n; proposerCat(); } }, n)));
    const puce = (nom, cat, actif, action) => h('button', { type: 'button', className: 'puce', 'aria-pressed': String(actif), onclick() { choisi = true; action(); dessiner(); } }, point(cat), nom);
    choixCat.replaceChildren(
      ...actifs().map(f => puce(`Ticket ${f.libelle.trim()}`, f.categorie, modele === f.id, () => { modele = f.id; categorie = f.categorie; })),
      ...cats(ou).map(c => puce(c.nom, c.id, !modele && categorie === c.id, () => { modele = ''; categorie = c.id; })),
      puce(type === 'D' ? C.SANS_CATEGORIE : 'Sans catégorie', '', !modele && !categorie, () => { modele = ''; categorie = ''; }));
  }
  dessiner();
  ouvrirFeuille(l ? 'Modifier la ligne' : 'Ajouter', [choixOu, montant, erreur(), choixType, zoneRemb,
    h('label', { htmlFor: 's-libelle' }, 'Libellé'), libelle, proches,
    h('label', {}, 'Catégorie'), choixCat,
    h('label', { htmlFor: 's-date' }, 'Date'), date, l && !l.date && h('p', { className: 'aide' }, `Sans date dans ton fichier. La ligne reste en ${C.nomMois(l.mois).toLowerCase()}.`)],
  [h('button', { className: 'principal' }, 'Enregistrer'), l && h('button', { type: 'button', className: 'second danger', onclick() { fermer(); ecrire(l.remb ? C.rembourse(l.id, null, uid) : [{ esp: ou, doc: ['lignes', l.id], valeur: null }], `« ${l.libelle} » supprimé.`); } }, 'Supprimer')],
  () => {
    const c = C.lireMontant(montant.value), nom = libelle.value.trim(), m = moisVise();
    if (!c) return refuser('Écris un montant, par exemple 12,50.', montant);
    if (!nom) return refuser('Écris un libellé.', libelle);
    if (!l && !/^\d{4}-\d{2}-\d{2}$/.test(date.value)) return refuser('Choisis une date.', date);
    if (modele && !actifs().some(f => f.id === modele)) modele = '';
    const { id: ancien, remb: avantRemb, ...avant } = l || {}, id = ancien || crypto.randomUUID();
    const valeur = { ...avant, mois: m, type, libelle: nom, montant: c, categorie, date: date.value, ordre: l?.ordre ?? Date.now() };
    if (ou === 'commun' && !l) valeur.par = uid;
    if (modele) valeur.modele = modele; else delete valeur.modele;
    fermer();
    // Si la ligne n'est plus « remboursée », ses deux lignes perso s'en vont.
    const ops = ou === 'commun' && type === 'D' && remb ? C.rembourse(id, valeur, uid, cats('perso')) : [{ esp: ou, doc: ['lignes', id], valeur }, ...(avantRemb ? C.rembourse(id, null, uid).slice(1) : [])];
    const depasse = type === 'D' && C.budgetsMois(I.appliquer(tout[ou], ops.filter(o => o.esp === ou)), m, cats(ou)).find(b => b.id === categorie && b.depasse);
    ecrire(ops, (l ? 'Ligne modifiée.' : `${C.euros(c)} ajoutés ${ou === 'commun' ? 'au commun ' : ''}en ${C.nomMois(m).toLowerCase()}.`) + (depasse ? ` Budget ${depasse.nom} dépassé de ${C.euros(-depasse.reste)}.` : ''));
    if (vue === 'mois' && ou !== espace && !l) { passer(ou); mois = m; aller('mois'); } else if (vue === 'mois' && m !== mois) allerMois(m);
  });
  glisserType($('feuille').querySelector('.corps'), choixType, () => type, changerType);
  if (!l) montant.focus();
}
// Glisser pour passer de Dépense à Revenu. Dans la feuille, comme des photos ; sur le bouton, le curseur suit le doigt.
function glisserType(zone, bouton, lire, changer) {
  let d = null;
  const suivre = e => {
    const dx = e.clientX - d.x, sens = d.surBouton ? 1 : -1, large = d.surBouton ? bouton.clientWidth / 2 : zone.clientWidth / 2;
    return Math.max(0, Math.min(1, d.p + sens * dx / large));
  };
  const finir = (e, garder) => {
    if (!d || e.pointerId !== d.id) return;
    const { p, actif } = d, q = suivre(e); d = null; bouton.classList.remove('suit');
    if (actif) changer(garder && Math.abs(q - p) > .25 ? (p ? 'D' : 'R') : p ? 'R' : 'D');
  };
  zone.addEventListener('pointerdown', e => { if (e.pointerType === 'touch' && e.isPrimary) d = { id: e.pointerId, x: e.clientX, y: e.clientY, p: lire() === 'R' ? 1 : 0, surBouton: bouton.contains(e.target), actif: false }; });
  zone.addEventListener('pointermove', e => {
    if (!d || e.pointerId !== d.id) return;
    if (!d.actif) { if (Math.abs(e.clientX - d.x) < 10 || Math.abs(e.clientX - d.x) < Math.abs(e.clientY - d.y) * 1.3) return; d.actif = true; bouton.classList.add('suit'); }
    const p = suivre(e); bouton.style.setProperty('--p', p); bouton.classList.toggle('revenu', p > .5);
  });
  zone.addEventListener('pointerup', e => finir(e, true));
  zone.addEventListener('pointercancel', e => finir(e, false));
}

// Ligne fixe : pour un seul mois, ou pour ce mois et les suivants. Un mois passé ne se change que seul.
function feuilleFixe(id, m, type) {
  if (id && data.modeles[id].lien) return ouvrirVersement({ id, lien: data.modeles[id].lien }, 'modeles', m);
  const modele = id ? data.modeles[id] : null, f = modele && C.ficheFixe(modele, m), passe = m < courant, nom = C.nomMois(m).toLowerCase();
  let categorie = f?.categorie || '';
  const montant = champMontant(f?.montant); montant.className = type === 'R' ? 'recu' : 'paye';
  const libelle = h('input', { id: 's-libelle', autocomplete: 'off', placeholder: type === 'R' ? 'Ex. : Salaire' : 'Ex. : Assurance', value: f?.libelle || '' });
  const jour = h('input', { id: 's-jour', inputMode: 'numeric', autocomplete: 'off', maxLength: 2, placeholder: 'Ex. : 5', value: f?.jour ? String(f.jour) : '' });
  const choixCat = h('div', { className: 'puces' }), tickets = h('input', { type: 'checkbox', checked: !!modele?.tickets });
  const dessiner = () => choixCat.replaceChildren(...[...cats(), { id: '', nom: C.SANS_CATEGORIE }].map(c => h('button', { type: 'button', className: 'puce', 'aria-pressed': String(categorie === c.id), onclick() { categorie = c.id; dessiner(); } }, point(c.id), c.nom)));
  dessiner();
  const enregistrer = (fiche, suivants, texte) => { fermer(); ecrire([{ doc: ['modeles', id || crypto.randomUUID()], valeur: { ...C.changerFixe(modele, m, fiche, suivants), tickets: tickets.checked, ...(!id && espace === 'commun' ? { par: uid } : {}) } }], texte); };
  const retirer = suivants => enregistrer({ ...f, actif: false }, suivants, `« ${f.libelle} » retiré${suivants ? ` à partir de ${nom}` : ` de ${nom}`}.`);
  const boutons = passe ? [h('button', { className: 'principal', value: 'un' }, `Enregistrer pour ${nom} seulement`)]
    : [h('button', { className: 'principal', value: 'un' }, 'Ce mois seulement'), h('button', { className: 'principal', value: 'suite' }, 'Ce mois et les suivants')];
  ouvrirFeuille(f ? 'Ligne fixe' : type === 'R' ? 'Nouveau revenu fixe' : 'Nouvelle dépense fixe', [
    h('p', { className: 'aide' }, C.nomMois(m)), montant, erreur(), h('label', { htmlFor: 's-libelle' }, 'Libellé'), libelle,
    avecJours() && [h('label', { htmlFor: 's-jour' }, type === 'R' ? 'Jour où il arrive (facultatif)' : 'Jour où elle est prélevée (facultatif)'), jour,
    h('p', { className: 'aide' }, type === 'R' ? "Avant ce jour, l'appli ne le compte pas dans ce que tu peux dépenser. Si ça varie, mets le jour le plus tardif." : 'De 1 à 31. Sans jour, elle est comptée comme déjà payée.')],
    type === 'D' && [h('label', {}, 'Catégorie'), choixCat, h('label', { className: 'bascule' }, tickets, "J'y ajoute des tickets (comme l'essence)"), h('p', { className: 'aide' }, 'Le montant est alors une prévision, remplacée par le total des tickets dès le premier.')],
    f && h('div', {}, h('button', { type: 'button', className: 'second danger', onclick: () => retirer(false) }, `Retirer de ${nom} seulement`), !passe && h('button', { type: 'button', className: 'second danger', onclick: () => retirer(true) }, 'Retirer de ce mois et des suivants'))],
  boutons, bouton => {
    const vide = !montant.value.trim(), c = vide ? null : C.lireMontant(montant.value), l = libelle.value.trim(), suite = bouton?.value === 'suite';
    if (c === null && !vide) return refuser('Montant illisible. Écris par exemple 12,50.', montant);
    if (vide && !f) return refuser('Écris un montant, par exemple 12,50.', montant);
    if (!l) return refuser('Écris un libellé.', libelle);
    const j = jour.value.trim(), n = Number(j);
    if (j && !(Number.isInteger(n) && n >= 1 && n <= 31)) return refuser('Le jour doit être entre 1 et 31.', jour);
    enregistrer({ ...(j ? { jour: n } : {}), libelle: l, type, montant: c, categorie: type === 'D' ? categorie : '', ordre: f?.ordre ?? Date.now() }, suite, suite ? `« ${l} » enregistré à partir de ${nom}.` : `« ${l} » enregistré pour ${nom}.`);
  });
}

/* ---------- Import et contrôle ---------- */
async function lireFichier(fichier) {
  let lu;
  try {
    const { lireXlsx } = await import('./classeur.js');
    lu = I.lireClasseur(lireXlsx(new Uint8Array(await fichier.arrayBuffer())));
  } catch (e) { return ouvrirFeuille('Import impossible', [h('p', {}, e.message)], [h('button', { type: 'button', className: 'principal', onclick: fermer }, 'Fermer')]); }
  courant = C.moisDe(new Date());
  const commun = lu.espace === 'commun';
  if (commun && !(tout.commun && moi())) { passer('commun'); aller('mois'); return annoncer("C'est le fichier commun. Ouvre d'abord le compte commun, puis recommence."); }
  passer(lu.espace);
  if (etats[espace]?.horsLigne) return annoncer("Il faut du réseau pour importer. Réessaie dans un instant.");
  const { bilan } = I.preparerImport(lu, data, courant), retirer = h('input', { type: 'checkbox' });
  const liste = (titre, l) => l.length > 0 && h('details', {}, h('summary', {}, `${titre} (${l.length})`), h('ul', { className: 'points' }, l.map(x => h('li', {}, x))));
  const s = (n, un, des) => `${n} ${n > 1 ? des : un}`;
  ouvrirFeuille('Vérifie avant d’importer', [
    h('p', {}, h('b', {}, commun ? 'Fichier du compte commun' : 'Fichier de tes comptes perso')),
    h('p', {}, `De ${C.nomMois(lu.mois[0].mois).toLowerCase()} à ${C.nomMois(lu.mois.at(-1).mois).toLowerCase()} :`),
    h('ul', { className: 'points' }, h('li', {}, s(bilan.nouvelles, 'transaction à ajouter', 'transactions à ajouter')), h('li', {}, s(bilan.fixes, 'montant fixe à ajouter', 'montants fixes à ajouter')), bilan.deja > 0 && h('li', {}, `${s(bilan.deja, 'valeur déjà importée, laissée telle quelle', 'valeurs déjà importées, laissées telles quelles')}`)),
    liste('À vérifier dans le fichier', lu.alertes), liste("Modifiées dans l'appli, gardées", bilan.gardees), liste('Plus dans le fichier', bilan.disparues),
    bilan.disparues.length > 0 && h('label', { className: 'bascule' }, retirer, 'Retirer aussi ces lignes de l’appli'),
    h('p', { className: 'aide' }, 'Le fichier reste sur ton téléphone. ' + (commun ? 'Les lignes iront dans le compte commun, visible par vous deux.' : 'Seules les lignes vont dans ton espace privé.'))],
  [h('button', { className: 'principal', id: 'lancer' }, 'Importer')], async () => {
    $('lancer').disabled = true; $('lancer').textContent = 'Import en cours…';
    try { await D.ecrire(uid, completer(I.preparerImport(lu, data, courant, retirer.checked).ops)); afficher(); feuilleControle(); }
    catch (e) { console.error(e.code || e.message); fermer(); annoncer("L'import a échoué. Relance-le : rien ne sera en double."); }
  });
}
function feuilleControle() {
  const { reference, alertes = [], le } = data.reglages.import, r = I.comparer(data, reference), n = r.reduce((s, m) => s + m.ecarts.length, 0), total = r.reduce((s, m) => s + m.points.length, 0);
  const tableau = points => h('table', { className: 'tableau' }, h('thead', {}, h('tr', {}, ['', 'Appli', 'Dashboard', 'Écart'].map(t => h('th', { scope: 'col' }, t)))),
    h('tbody', {}, points.map(p => h('tr', {}, h('td', {}, p.nom), h('td', {}, C.euros(p.appli)), h('td', {}, p.fichier == null ? 'absent' : C.euros(p.fichier)), h('td', { className: p.ecart === 0 ? '' : 'neg' }, p.ecart == null ? '?' : C.euros(p.ecart, p.ecart > 0 ? '+' : ''))))));
  ouvrirFeuille('Contrôle avec le Dashboard', [
    h('p', { className: `verdict${n ? ' mal' : ''}` }, n ? `${n} écart${n > 1 ? 's' : ''} sur ${total} montants comparés. Rien n'a été corrigé.` : `Aucun écart sur ${total} montants comparés, au centime près.`),
    h('p', { className: 'aide' }, `Comparé au fichier importé le ${new Date(le).toLocaleDateString('fr-FR')}. Si tu modifies une ligne dans l'appli, l'écart apparaît ici.`),
    alertes.length > 0 && h('details', { open: true }, h('summary', {}, `À vérifier dans le fichier (${alertes.length})`), h('ul', { className: 'points' }, alertes.map(a => h('li', {}, a)))),
    ...r.map(m => h('details', { open: m.ecarts.length > 0 }, h('summary', {}, C.nomMois(m.mois), h('span', { className: m.ecarts.length ? 'neg' : 'pos' }, m.ecarts.length ? `${m.ecarts.length} écart${m.ecarts.length > 1 ? 's' : ''}` : 'OK')), tableau(m.points)))],
  [h('button', { type: 'button', className: 'principal', onclick: fermer }, 'Fermer')]);
}

/* ---------- Connexion ---------- */
const etats = {};
let ouverts = [], communRefuse = false;
function montrer(quoi) { for (const id of ['attente', 'acces', 'appli']) $(id).hidden = id !== quoi; }
function surSession(utilisateur) {
  ouverts.forEach(o => o.fermer()); ouverts = []; uid = utilisateur?.uid || null;
  tout.perso = tout.commun = data = null; communRefuse = rattrapage = false; for (const k in etats) delete etats[k];
  if (!utilisateur) return montrer('acces');
  montrer('attente');
  const recu = esp => (d, etat) => {
    const premiere = !tout.perso;
    tout[esp] = d; etats[esp] = etat;
    if (!tout.perso) return;
    appliquerTheme(themeDe(tout.perso.reglages));
    if (premiere) montrer('appli');
    const l = Object.values(etats);
    $('etat').hidden = !(l.some(e => e.horsLigne) && !navigator.onLine);
    $('etat').textContent = l.some(e => e.enAttente) ? 'Hors connexion. Tes ajouts partiront au retour du réseau.' : 'Hors connexion. Tu vois la dernière copie.';
    afficher(); rattraper();
  };
  const perso = D.ouvrir('perso', uid, recu('perso'), e => {
    console.error(e.code);
    ouverts.forEach(o => o.fermer()); tout.perso = data = null; montrer('attente');
    $('attente').replaceChildren(e.code === 'permission-denied' ? "Ce compte n'a pas accès à l'appli." : 'Impossible de charger les comptes. Vérifie le réseau, puis rouvre l’appli.', h('button', { className: 'second', onclick: () => D.deconnecter() }, 'Se déconnecter'));
  });
  // Un souci avec le commun ne bloque jamais les comptes perso.
  const commun = D.ouvrir('commun', uid, recu('commun'), e => {
    if (communRefuse) return;
    console.warn('commun', e.code); communRefuse = true; commun.fermer(); tout.commun = null; delete etats.commun; afficher();
  });
  ouverts = [perso, commun];
}
const PANNES = { 'auth/network-request-failed': 'Pas de réseau. Réessaie.', 'auth/too-many-requests': 'Trop d’essais. Attends quelques minutes.', 'auth/invalid-email': 'Cette adresse mail est incomplète.' };
$('form-acces').addEventListener('submit', async e => {
  e.preventDefault();
  const info = $('acces-info'), b = e.submitter || $('form-acces').querySelector('.principal');
  if (!$('mdp').value) { info.textContent = 'Écris ton mot de passe.'; return $('mdp').focus(); }
  info.textContent = ''; b.disabled = true;
  try { await D.connecter($('mail').value.trim(), $('mdp').value); $('mdp').value = ''; }
  catch (x) { info.textContent = PANNES[x.code] || 'Mail ou mot de passe incorrect.'; }
  b.disabled = false;
});
$('oubli').addEventListener('click', async () => {
  const info = $('acces-info'), mail = $('mail').value.trim();
  if (!mail) { info.textContent = "Écris d'abord ton adresse mail."; return $('mail').focus(); }
  $('oubli').disabled = true;
  try { await D.choisirMotDePasse(mail); info.textContent = 'Si cette adresse a un compte, un mail vient de partir. Regarde aussi dans les indésirables.'; }
  catch (x) { info.textContent = PANNES[x.code] || (x.code === 'auth/user-not-found' ? 'Si cette adresse a un compte, un mail vient de partir. Regarde aussi dans les indésirables.' : 'Le mail n’a pas pu partir. Réessaie.'); }
  $('oubli').disabled = false;
});

document.querySelectorAll('[data-vue]').forEach(b => b.addEventListener('click', () => { const { vue: v, espace: e } = b.dataset; if (v === 'mois' && vue === 'mois' && e === espace && $('ruban')) return allerMois(courant, true); if (e) passer(e); aller(v); }));
$('ajouter').addEventListener('click', () => feuilleLigne());
// Au retour dans l'appli, le mois en cours a pu changer (« Prévisionnel » devient « Réel » le 1er).
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  const m = C.moisDe(new Date()), j = C.jourIso(new Date());
  dessinerHaut();
  if (j !== aujourdhui) { courant = m; aujourdhui = j; if (!$('feuille').open) afficher(); }
});
appliquerTheme();
if (firebaseConfig) D.demarrer(firebaseConfig, emulateur, surSession);
else $('attente').textContent = "L'appli n'est pas encore reliée à Firebase.";
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js');

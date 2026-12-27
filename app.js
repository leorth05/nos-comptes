import { firebaseConfig, emulateur } from './config.js';
import * as D from './donnees.js';
import * as C from './calculs.js';
import * as I from './importation.js';

const $ = id => document.getElementById(id);
// Le texte est toujours posé comme du texte, jamais comme du HTML.
function h(tag, props = {}, ...enfants) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k in e && !k.includes('-') && k !== 'list') e[k] = v;
    else e.setAttribute(k, v);
  }
  e.append(...enfants.flat(2).filter(x => x != null && x !== false && x !== ''));
  return e;
}
const icone = d => { const t = document.createElement('template'); t.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`; return t.content.firstChild; };
// Une couleur et un dessin par catégorie. Le vert et le rouge purs restent réservés aux revenus et aux dépenses.
const STYLES = {
  'compte-commun': ['#7a5af0', 'M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6M16 11a3 3 0 1 0 0-6M3 19c0-3 2-5 5-5s5 2 5 5M16 14c3 0 5 2 5 5'],
  voiture: ['#2f6fe4', 'M4 16v-4l2-5h12l2 5v4zM4 12h16M7 16v2M17 16v2'],
  courses: ['#c26a00', 'M3 5h2l2 10h10l2-7H6M9 19v.01M16 19v.01'],
  'sorties-resto': ['#d9482b', 'M5 4v4a2 2 0 0 0 4 0V4M7 4v16M16 20V4c-2 2-3 6 0 9'],
  cadeaux: ['#d13c8b', 'M5 11v9h14v-9M3 8h18v3H3zM12 8v12M12 8c-4 0-5-4-2-4 1 0 2 2 2 4 0-2 1-4 2-4 3 0 2 4-2 4'],
  shopping: ['#a63fc4', 'M5 8h14l1 12H4zM9 8a3 3 0 0 1 6 0'],
  'sante-beaute': ['#c93a5e', 'M12 20C5 15 3 12 3 9a4.5 4.5 0 0 1 9-1 4.5 4.5 0 0 1 9 1c0 3-2 6-9 11z'],
  transport: ['#0c829c', 'M5 4h14v13H5zM5 11h14M8 17v3M16 17v3M8 14v.01M16 14v.01'],
  'abonnements-banque': ['#596579', 'M3 6h18v12H3zM3 10h18M6 15h4'],
  'sport-loisirs': ['#a07400', 'M4 9v6M7 7v10M17 7v10M20 9v6M7 12h10'],
  voyages: ['#1583b5', 'M3 12l18-8-6 17-4-7z'],
  autres: ['#7b6f66', 'M6 12v.01M12 12v.01M18 12v.01'],
  '': ['#3a52b4', 'M4 20h16M4 10h16l-8-6zM7 10v7M12 10v7M17 10v7'],
  revenu: ['#0b8457', 'M12 5v14M6 13l6 6 6-6'],
};
const point = id => h('i', { className: 'point', style: `--c:${styleDe(id)[0]}` });
const styleDe = id => STYLES[id] || ['#7b6f66', STYLES.autres[1]];
const pastille = x => { const [c, d] = styleDe(x.type === 'R' ? 'revenu' : x.categorie || ''); return h('i', { className: 'pastille', style: `--c:${c}` }, icone(d)); };
const CROIX = 'M6 6l12 12M18 6L6 18', PLUS = 'M12 5v14M5 12h14';

let data = null, base = null, vue = 'mois', texteCherche = '';
let courant = C.moisDe(new Date()), mois = courant;
const cats = () => data.reglages.categories?.liste || C.CATEGORIES;
const nomCat = id => cats().find(c => c.id === id)?.nom || '';
const prevu = m => C.estPrevu(m, courant);

/* ---------- Écriture, message et annulation ---------- */
function ecrire(ops, texte) {
  const retour = ops.map(({ doc: [p, id] }) => ({ doc: [p, id], valeur: data[p][id] ?? null }));
  const envoi = base.ecrire(ops);
  envoi.catch(e => { console.error(e.code || e.message); annoncer("Ce changement n'a pas pu être enregistré."); });
  if (texte) annoncer(texte, () => base.ecrire(retour).then(() => {}, () => annoncer("L'annulation n'a pas pu être enregistrée.")));
  return envoi;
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
  if (!data) return;
  document.querySelectorAll('[data-vue]').forEach(b => b.dataset.vue === vue ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  if (vue === 'recherche' && $('cherche')) return resultats();
  $('vue').className = vue;
  if (vue === 'mois') return afficherRuban();
  $('vue').replaceChildren(...{ recherche: voirRecherche, reglages: voirReglages }[vue]());
  if (vue === 'recherche') resultats();
}
const aller = v => { vue = v; if (v !== 'recherche') texteCherche = ''; $('vue').replaceChildren(); afficher(); $('vue').scrollTop = 0; };
const couleur = c => (c < 0 ? 'neg' : 'pos');
const jour = d => new Date(d + 'T12:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
const montantDe = x => h('span', { className: `montant ${x.type === 'R' ? 'pos' : x.montant ? 'neg' : ''}` }, x.type === 'R' ? C.euros(x.montant, '+') : C.euros(-x.montant));

function ligneTransaction(l, enPlus = '', ticket = false) {
  const infos = [enPlus, l.date && jour(l.date), !ticket && nomCat(l.categorie)].filter(Boolean).join(' · ');
  return h('li', {}, h('button', { className: `ligne${ticket ? ' ticket' : ''}`, 'data-id': l.id, onclick: () => feuilleLigne(l) }, !ticket && pastille(l), h('span', {}, l.libelle, infos && h('small', {}, infos)), montantDe(l)));
}
function ligneFixe(x, m) {
  const n = x.tickets.length, infos = [nomCat(x.categorie),
    n ? `${n} ticket${n > 1 ? 's' : ''}${x.reel ? `, en plus de ${C.euros(x.prevu || 0)}` : x.prevu != null ? `, prévu ${C.euros(x.prevu)}` : ''}` : x.avecTickets && !x.reel && x.prevu != null && 'montant prévu'].filter(Boolean).join(' · ');
  return [h('li', {}, h('button', { className: 'ligne', 'data-id': x.id, onclick: () => feuilleFixe(x.id, m, x.type) }, pastille(x), h('span', {}, x.libelle, infos && h('small', {}, infos)), x.vide ? h('span', { className: 'montant' }, 'vide') : montantDe(x))),
    ...x.tickets.map(t => ligneTransaction(t, '', true))];
}
function pageMois(mois) {
  const { fixes, transactions } = C.detailMois(data, mois), t = C.totauxMois(data, mois), report = C.reportDe(data, mois);
  const partie = (titre, type, total) => h('section', {}, h('h2', {}, titre, h('span', { className: type === 'R' ? 'pos' : 'neg' }, C.euros(total))),
    h('ul', { className: 'liste' }, fixes.filter(f => f.type === type).map(f => ligneFixe(f, mois)),
      h('li', {}, h('button', { className: 'ligne ajout', onclick: () => feuilleFixe(null, mois, type) }, h('i', { className: 'pastille' }, icone(PLUS)), h('span', {}, type === 'R' ? 'Ajouter un revenu fixe' : 'Ajouter une dépense fixe')))));
  const part = t.revenus ? Math.min(100, Math.round(t.depenses * 100 / t.revenus)) : t.depenses ? 100 : 0;
  return [
    h('div', { className: 'resume' },
      h('div', { className: `hero ${prevu(mois) ? 'futur' : t.bilan < 0 ? 'rouge' : 'vert'}` },
        h('p', { className: 'sur' }, prevu(mois) ? 'Bilan net prévu' : 'Bilan net'),
        h('p', { className: 'grand' }, C.euros(t.bilan)),
        h('div', { className: 'jauge', 'aria-hidden': 'true' }, h('i', { style: `width:${part}%` })),
        h('p', { className: 'sous' }, t.revenus ? `${Math.round(t.depenses * 100 / t.revenus)} % des revenus ${prevu(mois) ? 'à dépenser' : 'dépensés'}` : 'Aucun revenu ce mois-ci'),
        report != null && h('div', { className: 'reports' },
          h('p', { className: 'report' }, h('span', {}, "Report du mois d'avant"), h('b', {}, C.euros(report))),
          h('p', { className: 'reste' }, h('span', {}, 'Reste avec le report'), h('b', {}, C.euros(t.bilan + report))))),
      h('div', { className: 'tuiles' },
        h('p', { className: 'tuile entre' }, icone('M17 7L7 17M7 9v8h8'), h('span', {}, 'Revenus'), h('b', {}, C.euros(t.revenus))),
        h('p', { className: 'tuile sort' }, icone('M7 17L17 7M9 7h8v8'), h('span', {}, 'Dépenses'), h('b', {}, C.euros(t.depenses))))),
    partie('Revenus fixes', 'R', t.revenusFixes), partie('Dépenses fixes', 'D', t.depensesFixes),
    h('section', {}, h('h2', {}, 'Transactions', h('span', {}, String(transactions.length))),
      h('ul', { className: 'liste' }, transactions.length ? transactions.map(l => ligneTransaction(l)) : h('li', { className: 'vide' }, 'Aucune transaction pour ce mois.'))),
  ];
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
    if (Math.abs(k - i) <= 2) { if (tout || !p.firstChild) p.replaceChildren(...pageMois(moisAu(k))); }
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
  return [h('h1', {}, 'Chercher'),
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
function voirReglages() {
  const suivi = data.reglages.import;
  const bouton = (nom, aide, action) => h('li', {}, h('button', { className: 'ligne', onclick: action }, h('span', {}, nom, h('small', {}, aide)), icone('M9 5l7 7-7 7')));
  const fichier = h('input', { id: 'fichier', type: 'file', accept: '.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', hidden: true, onchange() { if (this.files[0]) lireFichier(this.files[0]); this.value = ''; } });
  return [h('h1', {}, 'Réglages'), fichier, h('ul', { className: 'liste' },
    bouton('Importer mon fichier Excel', suivi ? `Dernier import le ${new Date(suivi.le).toLocaleDateString('fr-FR')}` : 'Le fichier est lu sur ton téléphone', () => fichier.click()),
    suivi && bouton('Contrôle avec le Dashboard', 'Appli et fichier, mois par mois', () => feuilleControle()),
    bouton('Exporter en Excel', 'Une copie de tous tes mois', exporter),
    bouton('Se déconnecter', 'Efface aussi la copie gardée sur ce téléphone', sortir))];
}
function sortir() {
  const attend = etatBase.enAttente;
  ouvrirFeuille('Se déconnecter ?', [h('p', {}, attend ? "Attention : des lignes n'ont pas encore été envoyées et seraient perdues. Attends d'avoir du réseau." : 'Tes comptes restent enregistrés. Il faudra ton mail et ton mot de passe pour revenir.')],
    [h('button', { className: 'second danger', type: 'button', disabled: attend, onclick: () => D.deconnecter() }, 'Se déconnecter')]);
}
async function exporter() {
  const onglets = I.pourExport(data, courant, C.reportDe);
  if (!onglets) return annoncer("Il n'y a encore rien à exporter.");
  const { ecrireXlsx } = await import('./classeur.js');
  const f = new File([ecrireXlsx(onglets)], `Nos comptes ${C.jourIso(new Date())}.xlsx`, { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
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
  let type = l?.type || 'D', categorie = l?.categorie || '', modele = l?.modele || '', choisi = !!l;
  const montant = champMontant(l?.montant), date = h('input', { id: 's-date', type: 'date', value: l ? l.date || '' : C.jourIso(new Date()), onchange: () => dessiner() });
  const proches = h('div', { className: 'puces proches' }), choixType = h('div', { className: 'choix glisse' }), choixCat = h('div', { className: 'puces' });
  const libelle = h('input', { id: 's-libelle', autocomplete: 'off', placeholder: 'Ex. : Pizza', enterKeyHint: 'done', value: l?.libelle || '', oninput: proposerCat });
  const moisVise = () => date.value.slice(0, 7) || l?.mois || courant;
  function proposerCat() {
    if (!choisi) { const p = C.proposer(data, libelle.value, type); categorie = p?.categorie || ''; modele = p?.modele && actifs().some(f => f.id === p.modele) ? p.modele : ''; }
    dessiner();
  }
  function changerType(t) { if (t !== type) { type = t; modele = ''; } proposerCat(); }
  const actifs = () => C.detailMois(data, moisVise()).fixes.filter(f => f.type === type && (f.avecTickets || f.id === modele));
  function dessiner() {
    montant.className = type === 'R' ? 'pos' : 'neg';
    choixType.replaceChildren(...[['D', 'Dépense'], ['R', 'Revenu']].map(([t, nom]) => h('button', { type: 'button', className: t === 'R' ? 'entre' : 'sort', 'aria-pressed': String(type === t), onclick: () => changerType(t) }, nom)));
    choixType.style.setProperty('--p', type === 'R' ? 1 : 0); choixType.classList.toggle('revenu', type === 'R');
    proches.replaceChildren(...C.libellesProches(data, libelle.value, type).map(n => h('button', { type: 'button', className: 'puce', onclick() { libelle.value = n; proposerCat(); } }, n)));
    const puce = (nom, cat, actif, action) => h('button', { type: 'button', className: 'puce', 'aria-pressed': String(actif), onclick() { choisi = true; action(); dessiner(); } }, point(cat), nom);
    choixCat.replaceChildren(
      ...actifs().map(f => puce(`Ticket ${f.libelle.trim()}`, f.categorie, modele === f.id, () => { modele = f.id; categorie = f.categorie; })),
      ...cats().map(c => puce(c.nom, c.id, !modele && categorie === c.id, () => { modele = ''; categorie = c.id; })),
      puce(type === 'D' ? C.SANS_CATEGORIE : 'Sans catégorie', '', !modele && !categorie, () => { modele = ''; categorie = ''; }));
  }
  dessiner();
  ouvrirFeuille(l ? 'Modifier la ligne' : 'Ajouter', [montant, erreur(), choixType,
    h('label', { htmlFor: 's-libelle' }, 'Libellé'), libelle, proches,
    h('label', {}, 'Catégorie'), choixCat,
    h('label', { htmlFor: 's-date' }, 'Date'), date, l && !l.date && h('p', { className: 'aide' }, `Sans date dans ton fichier. La ligne reste en ${C.nomMois(l.mois).toLowerCase()}.`)],
  [h('button', { className: 'principal' }, 'Enregistrer'), l && h('button', { type: 'button', className: 'second danger', onclick() { fermer(); ecrire([{ doc: ['lignes', l.id], valeur: null }], `« ${l.libelle} » supprimé.`); } }, 'Supprimer')],
  () => {
    const c = C.lireMontant(montant.value), nom = libelle.value.trim(), m = moisVise();
    if (!c) return refuser('Écris un montant, par exemple 12,50.', montant);
    if (!nom) return refuser('Écris un libellé.', libelle);
    if (!l && !/^\d{4}-\d{2}-\d{2}$/.test(date.value)) return refuser('Choisis une date.', date);
    if (modele && !actifs().some(f => f.id === modele)) modele = '';
    const { id, ...avant } = l || {};
    const valeur = { ...avant, mois: m, type, libelle: nom, montant: c, categorie, date: date.value, ordre: l?.ordre ?? Date.now() };
    if (modele) valeur.modele = modele; else delete valeur.modele;
    fermer();
    ecrire([{ doc: ['lignes', id || crypto.randomUUID()], valeur }], l ? 'Ligne modifiée.' : `${C.euros(c)} ajoutés en ${C.nomMois(m).toLowerCase()}.`);
    if (vue === 'mois' && m !== mois) allerMois(m);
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
  const modele = id ? data.modeles[id] : null, f = modele && C.ficheFixe(modele, m), passe = m < courant, nom = C.nomMois(m).toLowerCase();
  let categorie = f?.categorie || '';
  const montant = champMontant(f?.montant); montant.className = type === 'R' ? 'pos' : 'neg';
  const libelle = h('input', { id: 's-libelle', autocomplete: 'off', placeholder: type === 'R' ? 'Ex. : Salaire' : 'Ex. : Assurance', value: f?.libelle || '' });
  const choixCat = h('div', { className: 'puces' }), tickets = h('input', { type: 'checkbox', checked: !!modele?.tickets });
  const dessiner = () => choixCat.replaceChildren(...[...cats(), { id: '', nom: C.SANS_CATEGORIE }].map(c => h('button', { type: 'button', className: 'puce', 'aria-pressed': String(categorie === c.id), onclick() { categorie = c.id; dessiner(); } }, point(c.id), c.nom)));
  dessiner();
  const enregistrer = (fiche, suivants, texte) => { fermer(); ecrire([{ doc: ['modeles', id || crypto.randomUUID()], valeur: { ...C.changerFixe(modele, m, fiche, suivants), tickets: tickets.checked } }], texte); };
  const retirer = suivants => enregistrer({ ...f, actif: false }, suivants, `« ${f.libelle} » retiré${suivants ? ` à partir de ${nom}` : ` de ${nom}`}.`);
  const boutons = passe ? [h('button', { className: 'principal', value: 'un' }, `Enregistrer pour ${nom} seulement`)]
    : [h('button', { className: 'principal', value: 'un' }, 'Ce mois seulement'), h('button', { className: 'principal', value: 'suite' }, 'Ce mois et les suivants')];
  ouvrirFeuille(f ? 'Ligne fixe' : type === 'R' ? 'Nouveau revenu fixe' : 'Nouvelle dépense fixe', [
    h('p', { className: 'aide' }, C.nomMois(m)), montant, erreur(), h('label', { htmlFor: 's-libelle' }, 'Libellé'), libelle,
    type === 'D' && [h('label', {}, 'Catégorie'), choixCat, h('label', { className: 'bascule' }, tickets, "J'y ajoute des tickets (comme l'essence)"), h('p', { className: 'aide' }, 'Le montant est alors une prévision, remplacée par le total des tickets dès le premier.')],
    f && h('div', {}, h('button', { type: 'button', className: 'second danger', onclick: () => retirer(false) }, `Retirer de ${nom} seulement`), !passe && h('button', { type: 'button', className: 'second danger', onclick: () => retirer(true) }, 'Retirer de ce mois et des suivants'))],
  boutons, bouton => {
    const vide = !montant.value.trim(), c = vide ? null : C.lireMontant(montant.value), l = libelle.value.trim(), suite = bouton?.value === 'suite';
    if (c === null && !vide) return refuser('Montant illisible. Écris par exemple 12,50.', montant);
    if (vide && !f) return refuser('Écris un montant, par exemple 12,50.', montant);
    if (!l) return refuser('Écris un libellé.', libelle);
    enregistrer({ libelle: l, type, montant: c, categorie: type === 'D' ? categorie : '', ordre: f?.ordre ?? Date.now() }, suite, suite ? `« ${l} » enregistré à partir de ${nom}.` : `« ${l} » enregistré pour ${nom}.`);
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
  if (etatBase.horsLigne) return annoncer("Il faut du réseau pour importer. Réessaie dans un instant.");
  const { bilan } = I.preparerImport(lu, data, courant), retirer = h('input', { type: 'checkbox' });
  const liste = (titre, l) => l.length > 0 && h('details', {}, h('summary', {}, `${titre} (${l.length})`), h('ul', { className: 'points' }, l.map(x => h('li', {}, x))));
  const s = (n, un, des) => `${n} ${n > 1 ? des : un}`;
  ouvrirFeuille('Vérifie avant d’importer', [
    h('p', {}, `De ${C.nomMois(lu.mois[0].mois).toLowerCase()} à ${C.nomMois(lu.mois.at(-1).mois).toLowerCase()} :`),
    h('ul', { className: 'points' }, h('li', {}, s(bilan.nouvelles, 'transaction à ajouter', 'transactions à ajouter')), h('li', {}, s(bilan.fixes, 'montant fixe à ajouter', 'montants fixes à ajouter')), bilan.deja > 0 && h('li', {}, `${s(bilan.deja, 'valeur déjà importée, laissée telle quelle', 'valeurs déjà importées, laissées telles quelles')}`)),
    liste('À vérifier dans le fichier', lu.alertes), liste("Modifiées dans l'appli, gardées", bilan.gardees), liste('Plus dans le fichier', bilan.disparues),
    bilan.disparues.length > 0 && h('label', { className: 'bascule' }, retirer, 'Retirer aussi ces lignes de mes comptes'),
    h('p', { className: 'aide' }, 'Le fichier reste sur ton téléphone. Seules les lignes vont dans ton espace privé.')],
  [h('button', { className: 'principal', id: 'lancer' }, 'Importer')], async () => {
    $('lancer').disabled = true; $('lancer').textContent = 'Import en cours…';
    try { await base.ecrire(I.preparerImport(lu, data, courant, retirer.checked).ops); feuilleControle(); }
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
let etatBase = { horsLigne: true, enAttente: false };
function montrer(quoi) { for (const id of ['attente', 'acces', 'appli']) $(id).hidden = id !== quoi; }
function surSession(utilisateur) {
  base?.fermer(); base = data = null;
  if (!utilisateur) return montrer('acces');
  montrer('attente');
  base = D.ouvrir(utilisateur.uid, (d, etat) => {
    const premiere = !data;
    data = d; etatBase = etat;
    if (premiere) montrer('appli');
    $('etat').hidden = !(etat.horsLigne && !navigator.onLine);
    $('etat').textContent = etat.enAttente ? 'Hors connexion. Tes ajouts partiront au retour du réseau.' : 'Hors connexion. Tu vois la dernière copie.';
    afficher();
  }, e => {
    console.error(e.code);
    base?.fermer(); data = null; montrer('attente');
    $('attente').replaceChildren(e.code === 'permission-denied' ? "Ce compte n'a pas accès à l'appli." : 'Impossible de charger les comptes. Vérifie le réseau, puis rouvre l’appli.', h('button', { className: 'second', onclick: () => D.deconnecter() }, 'Se déconnecter'));
  });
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

document.querySelectorAll('[data-vue]').forEach(b => b.addEventListener('click', () => { if (b.dataset.vue === 'mois' && vue === 'mois') return allerMois(courant, true); aller(b.dataset.vue); }));
$('ajouter').addEventListener('click', () => feuilleLigne());
// Au retour dans l'appli, le mois en cours a pu changer (« Prévisionnel » devient « Réel » le 1er).
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  const m = C.moisDe(new Date());
  if (m !== courant) { courant = m; if (!$('feuille').open) afficher(); }
});
if (firebaseConfig) D.demarrer(firebaseConfig, emulateur, surSession);
else $('attente').textContent = "L'appli n'est pas encore reliée à Firebase.";
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js');

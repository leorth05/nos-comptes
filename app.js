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
  $('vue').className = vue === 'mois' && prevu(mois) ? 'prevu' : '';
  $('vue').replaceChildren(...{ mois: voirMois, recherche: voirRecherche, reglages: voirReglages }[vue]());
  if (vue === 'recherche') resultats();
}
const aller = v => { vue = v; if (v !== 'recherche') texteCherche = ''; $('vue').replaceChildren(); afficher(); scrollTo(0, 0); };
const couleur = c => (c < 0 ? 'neg' : 'pos');
const jour = d => new Date(d + 'T12:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
const montantDe = x => h('span', { className: `montant${x.type === 'R' ? ' pos' : ''}` }, C.euros(x.montant, x.type === 'R' ? '+' : ''));

function ligneTransaction(l, enPlus = '', ticket = false) {
  const infos = [enPlus, l.date && jour(l.date), !ticket && nomCat(l.categorie)].filter(Boolean).join(' · ');
  return h('li', {}, h('button', { className: `ligne${ticket ? ' ticket' : ''}`, 'data-id': l.id, onclick: () => feuilleLigne(l) }, h('span', {}, l.libelle, infos && h('small', {}, infos)), montantDe(l)));
}
function ligneFixe(x, m) {
  const n = x.tickets.length, infos = [nomCat(x.categorie),
    n ? `${n} ticket${n > 1 ? 's' : ''}${x.reel ? `, en plus de ${C.euros(x.prevu || 0)}` : x.prevu != null ? `, prévu ${C.euros(x.prevu)}` : ''}` : x.avecTickets && !x.reel && x.prevu != null && 'montant prévu'].filter(Boolean).join(' · ');
  return [h('li', {}, h('button', { className: 'ligne', 'data-id': x.id, onclick: () => feuilleFixe(x.id, m, x.type) }, h('span', {}, x.libelle, infos && h('small', {}, infos)), x.vide ? h('span', { className: 'montant' }, 'vide') : montantDe(x))),
    ...x.tickets.map(t => ligneTransaction(t, '', true))];
}
function voirMois() {
  const { fixes, transactions } = C.detailMois(data, mois), t = C.totauxMois(data, mois), report = C.reportDe(data, mois);
  const bouge = n => { mois = C.decaler(mois, n); afficher(); scrollTo(0, 0); };
  const partie = (titre, type, total) => h('section', {}, h('h2', {}, titre, h('span', {}, C.euros(total))),
    h('ul', { className: 'liste' }, fixes.filter(f => f.type === type).map(f => ligneFixe(f, mois))),
    h('button', { className: 'ajout', onclick: () => feuilleFixe(null, mois, type) }, icone(PLUS), type === 'R' ? 'Un revenu fixe' : 'Une dépense fixe'));
  return [
    h('div', { className: 'entete' },
      h('button', { className: 'rond', 'aria-label': 'Mois précédent', onclick: () => bouge(-1) }, icone('M15 5l-7 7 7 7')),
      h('h1', {}, C.nomMois(mois)),
      h('button', { className: 'rond', 'aria-label': 'Mois suivant', onclick: () => bouge(1) }, icone('M9 5l7 7-7 7'))),
    mois === courant ? h('p', { className: 'statut' }, 'Réel, mois en cours')
      : h('button', { className: 'statut', onclick() { mois = courant; afficher(); } }, `${prevu(mois) ? 'Prévisionnel' : 'Réel'} · revenir à ce mois`),
    h('div', { className: 'resume' },
      h('p', {}, h('span', {}, 'Revenus'), h('span', { className: 'pos' }, C.euros(t.revenus))),
      h('p', {}, h('span', {}, 'Dépenses'), h('span', {}, C.euros(t.depenses))),
      h('p', { className: 'grand' }, h('span', {}, 'Bilan net'), h('span', { className: couleur(t.bilan) }, C.euros(t.bilan))),
      report != null && [h('p', { className: 'report' }, h('span', {}, "Report du mois d'avant"), h('span', {}, C.euros(report))),
        h('p', { className: 'reste' }, h('span', {}, 'Reste avec le report'), h('span', { className: couleur(t.bilan + report) }, C.euros(t.bilan + report)))]),
    partie('Revenus fixes', 'R', t.revenusFixes), partie('Dépenses fixes', 'D', t.depensesFixes),
    h('section', {}, h('h2', {}, 'Transactions', h('span', {}, String(transactions.length))),
      h('ul', { className: 'liste' }, transactions.length ? transactions.map(l => ligneTransaction(l)) : h('li', { className: 'vide' }, 'Aucune transaction pour ce mois.'))),
  ];
}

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
  const proches = h('div', { className: 'puces proches' }), choixType = h('div', { className: 'choix' }), choixCat = h('div', { className: 'puces' });
  const libelle = h('input', { id: 's-libelle', autocomplete: 'off', placeholder: 'Ex. : Pizza', enterKeyHint: 'done', value: l?.libelle || '', oninput: proposerCat });
  const moisVise = () => date.value.slice(0, 7) || l?.mois || courant;
  function proposerCat() {
    if (!choisi) { const p = C.proposer(data, libelle.value, type); categorie = p?.categorie || ''; modele = p?.modele && actifs().some(f => f.id === p.modele) ? p.modele : ''; }
    dessiner();
  }
  const actifs = () => C.detailMois(data, moisVise()).fixes.filter(f => f.type === type && (f.avecTickets || f.id === modele));
  function dessiner() {
    choixType.replaceChildren(...[['D', 'Dépense'], ['R', 'Revenu']].map(([t, nom]) => h('button', { type: 'button', 'aria-pressed': String(type === t), onclick() { type = t; modele = ''; proposerCat(); } }, nom)));
    proches.replaceChildren(...C.libellesProches(data, libelle.value, type).map(n => h('button', { type: 'button', className: 'puce', onclick() { libelle.value = n; proposerCat(); } }, n)));
    const puce = (nom, actif, action) => h('button', { type: 'button', className: 'puce', 'aria-pressed': String(actif), onclick() { choisi = true; action(); dessiner(); } }, nom);
    choixCat.replaceChildren(
      ...actifs().map(f => puce(`Ticket ${f.libelle.trim()}`, modele === f.id, () => { modele = f.id; categorie = f.categorie; })),
      ...cats().map(c => puce(c.nom, !modele && categorie === c.id, () => { modele = ''; categorie = c.id; })),
      puce(type === 'D' ? C.SANS_CATEGORIE : 'Sans catégorie', !modele && !categorie, () => { modele = ''; categorie = ''; }));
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
    if (vue === 'mois' && m !== mois) { mois = m; afficher(); }
  });
  if (!l) montant.focus();
}

// Ligne fixe : pour un seul mois, ou pour ce mois et les suivants. Un mois passé ne se change que seul.
function feuilleFixe(id, m, type) {
  const modele = id ? data.modeles[id] : null, f = modele && C.ficheFixe(modele, m), passe = m < courant, nom = C.nomMois(m).toLowerCase();
  let categorie = f?.categorie || '';
  const montant = champMontant(f?.montant), libelle = h('input', { id: 's-libelle', autocomplete: 'off', placeholder: type === 'R' ? 'Ex. : Salaire' : 'Ex. : Assurance', value: f?.libelle || '' });
  const choixCat = h('div', { className: 'puces' }), tickets = h('input', { type: 'checkbox', checked: !!modele?.tickets });
  const dessiner = () => choixCat.replaceChildren(...[...cats(), { id: '', nom: C.SANS_CATEGORIE }].map(c => h('button', { type: 'button', className: 'puce', 'aria-pressed': String(categorie === c.id), onclick() { categorie = c.id; dessiner(); } }, c.nom)));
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

document.querySelectorAll('[data-vue]').forEach(b => b.addEventListener('click', () => { if (b.dataset.vue === 'mois' && vue === 'mois') mois = courant; aller(b.dataset.vue); }));
$('ajouter').addEventListener('click', () => feuilleLigne());
// Au retour dans l'appli, le mois en cours a pu changer (« Prévisionnel » devient « Réel » le 1er).
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  const m = C.moisDe(new Date());
  if (m !== courant) { if (mois === courant) mois = m; courant = m; if (!$('feuille').open) afficher(); }
});
if (firebaseConfig) D.demarrer(firebaseConfig, emulateur, surSession);
else $('attente').textContent = "L'appli n'est pas encore reliée à Firebase.";
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js');

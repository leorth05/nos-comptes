// Tous les calculs. Les montants sont des centimes entiers ; aucun nombre à virgule n'est additionné.
export const DEBUT_REPORT = '2027-01';
export const SANS_CATEGORIE = 'Épargne / sans catégorie';

export const normaliser = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
export const enId = s => normaliser(s).replace(/œ/g, 'oe').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'x';
export const CATEGORIES = ['Compte commun', 'Voiture', 'Courses', 'Sorties & resto', 'Cadeaux', 'Shopping', 'Santé & beauté', 'Transport', 'Abonnements & banque', 'Sport & loisirs', 'Voyages', 'Autres']
  .map(nom => ({ id: enId(nom), nom, budget: null }));

export const COMPTES = ['Compte courant', 'Livret A', 'Livret Jeune', 'PEL', 'Crypto', 'Autres'].map(nom => ({ id: enId(nom), nom }));

export const CATEGORIES_COMMUN = ['Loyer', 'Énergie & internet', 'Courses', 'Sorties & resto', 'Maison', 'Chat', 'Transport', 'Autres'].map(nom => ({ id: enId(nom), nom, budget: null }));
export const VIREMENT = 'compte-commun'; // la catégorie perso qui relie une dépense au compte commun

export function empreinte(s) { // cyrb53
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (const ch of s) { const c = ch.codePointAt(0); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909); b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}

export const COMPTES_COMMUN = [{ id: 'compte-commun', nom: 'Compte commun' }];

/* ---------- Montants ---------- */
export function euros(c, signe = '') {
  const a = Math.abs(c), entier = String(Math.floor(a / 100)).replace(/\B(?=(\d{3})+$)/g, '\u202f');
  return `${c < 0 ? '\u2212' : signe}${entier},${String(a % 100).padStart(2, '0')}\u00a0€`;
}
export function lireMontant(texte) {
  const m = String(texte).replace(/[\s\u00a0\u202f€]/g, '').replace(',', '.').match(/^(\d{0,8})(?:\.(\d{0,2}))?$/);
  if (!m || (!m[1] && !m[2])) return null;
  return Number(m[1] || 0) * 100 + Number((m[2] || '').padEnd(2, '0'));
}
export const pourSaisie = c => (c == null ? '' : `${Math.floor(c / 100)}${c % 100 ? ',' + String(c % 100).padStart(2, '0') : ''}`);

/* ---------- Mois ---------- */
export const jourIso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const moisDe = d => jourIso(d).slice(0, 7);
export function decaler(mois, n) {
  const t = Number(mois.slice(0, 4)) * 12 + Number(mois.slice(5)) - 1 + n;
  return `${Math.floor(t / 12)}-${String(t % 12 + 1).padStart(2, '0')}`;
}
export const nomMois = m => { const s = new Date(Number(m.slice(0, 4)), Number(m.slice(5)) - 1, 1).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }); return s[0].toUpperCase() + s.slice(1); };
export const estPrevu = (mois, courant) => mois > courant;

/* ---------- Lignes fixes ----------
   modele.mois[M] : valeur propre à un mois. modele.versions[M] : valeur à partir de ce mois.
   Un mois passé ne change donc jamais quand on modifie la suite. */
export function ficheFixe(modele, mois) {
  let f = modele.mois?.[mois];
  if (!f) {
    const des = Object.keys(modele.versions || {}).filter(v => v <= mois).sort().at(-1);
    f = des && modele.versions[des];
  }
  return f && f.actif !== false ? f : null;
}
const garder = (o, test) => Object.fromEntries(Object.entries(o || {}).filter(([k]) => test(k)));
export function changerFixe(modele, mois, fiche, etSuivants) {
  const m = { tickets: false, ...modele, mois: { ...modele?.mois }, versions: { ...modele?.versions } };
  if (m.mois[mois]?.reel) fiche = { ...fiche, reel: true };
  if (!etSuivants) { m.mois[mois] = fiche; return m; }
  m.mois = garder(m.mois, k => k < mois);
  m.versions = garder(m.versions, k => k < mois);
  if (fiche.reel) m.mois[mois] = fiche;
  const { reel, ...version } = fiche;
  m.versions[mois] = version;
  return m;
}

/* ---------- Un mois ---------- */
export function detailMois(data, mois) {
  const lignes = Object.entries(data.lignes).filter(([, l]) => l.mois === mois).map(([id, l]) => ({ id, ...l }));
  const fixes = [], rattaches = new Set();
  for (const [id, modele] of Object.entries(data.modeles)) {
    const f = ficheFixe(modele, mois);
    if (!f) continue;
    const tickets = lignes.filter(l => l.modele === id);
    tickets.forEach(l => rattaches.add(l.id));
    const somme = tickets.reduce((s, l) => s + l.montant, 0);
    // Le montant prévu est remplacé par les tickets ; un montant réel déjà importé s'y ajoute.
    const montant = tickets.length ? somme + (f.reel ? f.montant || 0 : 0) : f.montant || 0;
    fixes.push({ id, ...f, prevu: f.montant, montant, vide: f.montant == null && !tickets.length, tickets: tickets.sort(parDate), avecTickets: !!modele.tickets });
  }
  fixes.sort((a, b) => (a.ordre ?? 0) - (b.ordre ?? 0));
  return { fixes, transactions: lignes.filter(l => !rattaches.has(l.id)).sort(parDate) };
}
const parDate = (a, b) => (b.date || '').localeCompare(a.date || '') || (a.date ? (b.ordre ?? 0) - (a.ordre ?? 0) : (a.ordre ?? 0) - (b.ordre ?? 0));

export function totauxMois(data, mois) {
  const { fixes, transactions } = detailMois(data, mois), somme = (l, type) => l.reduce((s, x) => s + (x.type === type ? x.montant : 0), 0);
  const categories = {};
  for (const x of [...fixes, ...transactions]) if (x.type === 'D') categories[x.categorie || ''] = (categories[x.categorie || ''] || 0) + x.montant;
  const t = { revenusFixes: somme(fixes, 'R'), revenusPonctuels: somme(transactions, 'R'), depensesFixes: somme(fixes, 'D'), depensesVariables: somme(transactions, 'D'), categories };
  t.revenus = t.revenusFixes + t.revenusPonctuels;
  t.depenses = t.depensesFixes + t.depensesVariables;
  t.bilan = t.revenus - t.depenses;
  return t;
}
// Report du mois d'avant : calculé, jamais enregistré, jamais compté comme un revenu. null avant janvier 2027.
export function reportDe(data, mois) {
  if (mois < DEBUT_REPORT) return null;
  let report = 0;
  for (let m = decaler(DEBUT_REPORT, -1); m < mois; m = decaler(m, 1)) report += totauxMois(data, m).bilan;
  return report;
}

/* ---------- Jour d'arrivée des lignes fixes ----------
   fiche.jour = jour du mois, facultatif. Un revenu attendu un samedi ou un dimanche est repoussé au lundi : mieux vaut l'attendre trop que pas assez. */
export function dateFixe(mois, f) {
  if (!f.jour) return '';
  const [a, m] = mois.split('-').map(Number), d = new Date(a, m - 1, Math.min(f.jour, new Date(a, m, 0).getDate()), 12);
  if (f.type === 'R' && d.getDay() % 6 === 0) d.setDate(d.getDate() + (d.getDay() ? 2 : 1));
  return jourIso(d);
}
// Ce qu'on peut dépenser aujourd'hui sans jamais passer sous zéro d'ici la fin du mois. null si aucun revenu n'est encore attendu.
// Une ligne sans jour est comptée comme déjà passée.
export function disponible(data, mois, aujourdhui) {
  const avenir = detailMois(data, mois).fixes.filter(f => f.montant).map(f => ({ ...f, le: dateFixe(mois, f) })).filter(f => f.le > aujourdhui)
    .sort((a, b) => a.le.localeCompare(b.le) || a.type.localeCompare(b.type)); // le même jour, la dépense passe d'abord
  const attendus = avenir.filter(f => f.type === 'R');
  if (!attendus.length) return null;
  const effet = f => (f.type === 'R' ? f.montant : -f.montant), fin = totauxMois(data, mois).bilan + (reportDe(data, mois) ?? 0);
  let solde = fin - avenir.reduce((s, f) => s + effet(f), 0), montant = solde;
  for (const f of avenir) { solde += effet(f); montant = Math.min(montant, solde); }
  return { montant, attendus };
}

/* ---------- Année (de janvier à décembre), budgets, patrimoine ---------- */
export const debutAnnee = m => `${m.slice(0, 4)}-01`;
export function bilanAnnee(data, debut, courant) {
  const mois = Array.from({ length: 12 }, (_, i) => decaler(debut, i)).map(m => {
    const { fixes, transactions } = detailMois(data, m);
    return { mois: m, prevu: estPrevu(m, courant), vide: !transactions.length && fixes.every(f => f.vide), ...totauxMois(data, m), fixes };
  });
  const somme = l => ({ revenus: l.reduce((s, m) => s + m.revenus, 0), depenses: l.reduce((s, m) => s + m.depenses, 0), bilan: l.reduce((s, m) => s + m.bilan, 0) });
  const sources = new Map(), categories = {};
  for (const m of mois) {
    for (const f of m.fixes) if (f.type === 'R') { const k = normaliser(f.libelle), v = sources.get(k) || { nom: f.libelle.trim(), montant: 0 }; v.montant += f.montant; sources.set(k, v); }
    for (const [c, v] of Object.entries(m.categories)) categories[c] = (categories[c] || 0) + v;
  }
  const ponctuels = mois.reduce((s, m) => s + m.revenusPonctuels, 0);
  return { mois, ...somme(mois), reel: somme(mois.filter(m => !m.prevu)), prevu: somme(mois.filter(m => m.prevu)), categories,
    sources: [...[...sources.values()].filter(s => s.montant).sort((a, b) => b.montant - a.montant), ...(ponctuels ? [{ nom: 'Revenus ponctuels', montant: ponctuels }] : [])] };
}
// Une catégorie sans budget (null) n'est jamais « dépassée ». Un budget de 0 € l'est dès la première dépense.
export function budgetsMois(data, mois, categories) {
  const t = totauxMois(data, mois).categories, connues = new Set(categories.map(c => c.id));
  const ligne = (id, nom, budget) => { const depense = t[id] || 0; return { id, nom, budget, depense, reste: budget == null ? null : budget - depense, depasse: budget != null && depense > budget }; };
  return [...categories.map(c => ligne(c.id, c.nom, c.budget ?? null)), ...Object.keys(t).filter(id => id && !connues.has(id)).map(id => ligne(id, id, null)), ligne('', SANS_CATEGORIE, null)];
}
// Un compte absent reste vide : il n'est jamais compté comme 0 €. L'évolution n'existe qu'entre deux mois ayant les mêmes comptes.
export function patrimoine(data) {
  const mois = Object.keys(data.soldes).filter(m => Object.keys(data.soldes[m]).length).sort();
  return mois.map((m, i) => {
    const s = data.soldes[m], avant = data.soldes[mois[i - 1]], ids = Object.keys(s).sort(), total = ids.reduce((t, k) => t + s[k], 0);
    const comparable = !!avant && ids.join() === Object.keys(avant).sort().join();
    return { mois: m, soldes: s, total, avant: mois[i - 1] || null, comparable, evolution: comparable ? total - Object.values(avant).reduce((t, v) => t + v, 0) : null };
  });
}
export const categorieUtilisee = (data, id) => Object.values(data.lignes).some(l => l.categorie === id)
  || Object.values(data.modeles).some(m => [...Object.values(m.mois || {}), ...Object.values(m.versions || {})].some(f => f.categorie === id));
export function nouvelId(nom, pris) {
  const base = enId(nom); let id = base;
  for (let n = 2; pris.includes(id) || id === 'revenu'; n++) id = `${base}-${n}`;
  return id;
}

/* ---------- Saisie rapide : proposer d'après les anciennes lignes ---------- */
export function proposer(data, libelle, type) {
  const n = normaliser(libelle);
  if (n.length < 2) return null;
  const notes = new Map();
  const voter = (nom, choix, recence) => {
    const l = normaliser(nom);
    const force = l === n ? 100 : l.startsWith(n + ' ') || n.startsWith(l + ' ') ? 10 : n.length > 2 && l.startsWith(n) ? 3 : l.split(' ')[0] === n.split(' ')[0] && l.split(' ')[0].length > 3 ? 1 : 0;
    if (!force) return;
    const cle = `${choix.modele || ''}|${choix.categorie || ''}`, v = notes.get(cle) || { ...choix, note: 0 };
    v.note += force + recence; notes.set(cle, v);
  };
  for (const l of Object.values(data.lignes)) if (l.type === type) voter(l.libelle, { categorie: l.categorie || '', modele: l.modele || '' }, l.date ? .5 : 0);
  for (const [id, m] of Object.entries(data.modeles)) if (m.tickets) {
    const f = Object.values(m.versions || {})[0] || Object.values(m.mois || {})[0];
    if (f?.type === type) voter(f.libelle, { categorie: f.categorie || '', modele: id }, 1);
  }
  return [...notes.values()].sort((a, b) => b.note - a.note)[0] || null;
}
export function libellesProches(data, libelle, type) {
  const n = normaliser(libelle), vus = new Map();
  if (!n) return [];
  for (const l of Object.values(data.lignes)) {
    const k = normaliser(l.libelle);
    if (l.type === type && k !== n && k.startsWith(n)) vus.set(k, { nom: l.libelle.trim(), n: (vus.get(k)?.n || 0) + 1 });
  }
  return [...vus.values()].sort((a, b) => b.n - a.n).slice(0, 3).map(v => v.nom);
}

/* ---------- Recherche ---------- */
export function chercher(data, texte, categories, courant) {
  const n = normaliser(texte), montant = lireMontant(texte), noms = Object.fromEntries(categories.map(c => [c.id, normaliser(c.nom)]));
  if (!n) return [];
  const bon = l => normaliser(l.libelle).includes(n) || (noms[l.categorie] || '').includes(n) || (montant != null && l.montant === montant);
  const res = Object.entries(data.lignes).filter(([, l]) => bon(l)).map(([id, l]) => ({ id, ...l }));
  const mois = Object.values(data.modeles).flatMap(m => [...Object.keys(m.mois || {}), ...Object.keys(m.versions || {})]).sort();
  for (let m = mois[0]; m && m <= courant; m = decaler(m, 1)) for (const f of detailMois(data, m).fixes) if (!f.vide && bon(f)) res.push({ ...f, mois: m, fixe: true });
  return res.sort((a, b) => b.mois.localeCompare(a.mois) || parDate(a, b));
}

/* ---------- Compte commun ----------
   Un virement n'est saisi qu'une fois, dans les comptes perso (catégorie « Compte commun »). À partir de DEBUT_REPORT,
   son double dans le commun est entièrement recalculé d'ici : seuls le montant et la date y sont copiés. */
const stable = v => JSON.stringify(v, (k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x));
export const membreDe = (commun, uid) => commun?.reglages[`membre-${uid}`];
const actif = f => f && f.actif !== false;
const estVirement = f => actif(f) && f.type === 'D' && f.categorie === VIREMENT;
export function miroir(perso, commun, uid) {
  const m = membreDe(commun, uid);
  if (!m) return [];
  // Tant que la personne n'a pas dit quel versement du fichier est le sien, aucun double : il serait compté deux fois.
  const attend = aRelier(commun, uid).length > 0;
  const voulu = { lignes: {}, modeles: {} }, double = id => idDouble(uid, id), libelle = m.versement;
  const copie = f => ({ libelle, type: 'R', montant: f?.montant ?? null, categorie: '', ordre: 0, ...(f?.jour ? { jour: f.jour } : {}), ...(f?.reel ? { reel: true } : {}), ...(estVirement(f) ? {} : { montant: null, actif: false }) });
  for (const [id, mod] of attend ? [] : Object.entries(perso.modeles)) {
    const versions = { [DEBUT_REPORT]: copie(ficheFixe({ versions: mod.versions }, DEBUT_REPORT)) }, mois = {};
    for (const [k, f] of Object.entries(mod.versions || {})) if (k > DEBUT_REPORT) versions[k] = copie(f);
    for (const [k, f] of Object.entries(mod.mois || {})) if (k >= DEBUT_REPORT) mois[k] = copie(f);
    if ([...Object.values(versions), ...Object.values(mois)].some(actif)) voulu.modeles[double(id)] = { tickets: !!mod.tickets, versions, mois, lien: uid, par: uid };
  }
  for (const [id, l] of attend ? [] : Object.entries(perso.lignes)) if (l.mois >= DEBUT_REPORT && l.type === 'D' && l.categorie === VIREMENT && !l.remb) {
    const modele = l.modele && voulu.modeles[double(l.modele)] ? double(l.modele) : '';
    voulu.lignes[double(id)] = { mois: l.mois, date: l.date || '', type: 'R', libelle, montant: l.montant, categorie: '', ordre: l.ordre ?? 0, lien: uid, par: uid, ...(modele ? { modele } : {}) };
  }
  const ops = [];
  for (const p of ['lignes', 'modeles']) {
    for (const [id, v] of Object.entries(voulu[p])) if (stable(commun[p][id]) !== stable(v)) ops.push({ esp: 'commun', doc: [p, id], valeur: v });
    for (const [id, v] of Object.entries(commun[p])) if (v.lien === uid && !voulu[p][id]) ops.push({ esp: 'commun', doc: [p, id], valeur: null });
  }
  return ops;
}
// L'identifiant du double ne laisse pas lire celui de la ligne perso, qui peut contenir un libellé.
const idDouble = (uid, id) => `vers-${uid}-${empreinte(id)}`;
export const sourceDe = (perso, partie, id, uid) => Object.keys(perso[partie]).find(k => idDouble(uid, k) === id);
// Les revenus fixes du commun encore reliés à personne : l'un d'eux est peut-être mon virement.
export function aRelier(commun, uid) {
  const m = membreDe(commun, uid);
  if (m && (m.ancien || m.aucun)) return [];
  return Object.entries(commun.modeles).filter(([, mod]) => !mod.lien).map(([id, mod]) => ({ id, ...ficheFixe(mod, DEBUT_REPORT) })).filter(f => f.type === 'R' && f.montant);
}
export const virementPerso = perso => Object.values(perso.modeles).map(mod => ficheFixe(mod, DEBUT_REPORT)).find(estVirement) || null;
// Se présenter, et dire quel versement du fichier est le sien : il est alors remplacé, à partir de DEBUT_REPORT, par le virement des comptes perso.
export function relier(perso, commun, uid, prenom, ancien, aucun) {
  const avant = membreDe(commun, uid) || {}, f = ancien && ficheFixe(commun.modeles[ancien], DEBUT_REPORT), garde = ancien || avant.ancien || '';
  const ops = [{ esp: 'commun', doc: ['reglages', `membre-${uid}`], valeur: { prenom, ancien: garde, aucun: !!(aucun || avant.aucun), versement: f ? f.libelle.trim() : avant.versement || `Virement ${prenom}` } }];
  if (!f) return ops;
  const mod = commun.modeles[ancien];
  ops.push({ esp: 'commun', doc: ['modeles', ancien], valeur: changerFixe(mod, DEBUT_REPORT, { ...f, actif: false }, true) });
  if (!virementPerso(perso)) {
    const versD = x => ({ libelle: 'Virement compte commun', type: 'D', montant: x.montant ?? null, categorie: VIREMENT, ordre: 1, ...(actif(x) ? {} : { actif: false }) }), versions = { [DEBUT_REPORT]: versD(ficheFixe({ versions: mod.versions }, DEBUT_REPORT) || f) }, mois = {};
    for (const [k, x] of Object.entries(mod.versions || {})) if (k > DEBUT_REPORT) versions[k] = versD(x);
    for (const [k, x] of Object.entries(mod.mois || {})) if (k >= DEBUT_REPORT) mois[k] = versD(x);
    ops.push({ esp: 'perso', doc: ['modeles', 'virement-commun'], valeur: { tickets: false, versions, mois } });
  }
  return ops;
}
export function versements(commun, mois) {
  const { fixes, transactions } = detailMois(commun, mois), l = [...fixes, ...transactions];
  return Object.entries(commun.reglages).filter(([k]) => k.startsWith('membre-')).map(([k, m]) => { const uid = k.slice(7); return { uid, prenom: m.prenom, montant: l.reduce((s, x) => s + (x.type === 'R' && (x.lien === uid || commun.modeles[x.id]?.lien === uid || (m.ancien && x.id === m.ancien)) ? x.montant : 0), 0) }; }).sort((a, b) => a.prenom.localeCompare(b.prenom));
}
// Dépense commune payée avec sa carte puis remboursée : une ligne dans le commun, une dépense et un remboursement dans ses comptes. v null = tout retirer.
export function rembourse(id, v, uid, catsPerso) {
  const l = v && { mois: v.mois, date: v.date, libelle: v.libelle, montant: v.montant, ordre: v.ordre, remb: true };
  const cat = v && (catsPerso.some(c => c.id === v.categorie) ? v.categorie : catsPerso.some(c => c.id === 'autres') ? 'autres' : '');
  return [
    { esp: 'commun', doc: ['lignes', id], valeur: v && { ...l, type: 'D', categorie: v.categorie, par: uid, ...(v.modele ? { modele: v.modele } : {}) } },
    { esp: 'perso', doc: ['lignes', id + '-d'], valeur: v && { ...l, type: 'D', categorie: cat } },
    { esp: 'perso', doc: ['lignes', id + '-r'], valeur: v && { ...l, type: 'R', categorie: '', libelle: `Remboursement ${v.libelle}` } },
  ];
}
// Classement proposé pour les anciennes lignes du commun, qui n'avaient pas de catégorie. Le premier mot reconnu gagne.
const MOTS = [['chat', /litiere|\bchats?\b|croquette|veterinaire|\bveto\b/], ['loyer', /loyer|charges locatives/], ['energie-internet', /electricite|\bedf\b|\bgaz\b|engie|internet|\bbox\b|orange|\bsfr\b|\bfree\b|bouygues|\beau\b/],
  ['sorties-resto', /sushi|resto|restaurant|starbucks|mc ?do|burger|pizza|cinema|uber ?eats|marchee? de noel|\bbar\b/], ['transport', /\buber\b|taxi|train|sncf|tram|essence|parking/],
  ['maison', /action|ikea|b&m|clim|sapin|menager|lessive|noel|papier|thermometre|leroy|meuble|ampoule/], ['courses', /course|viande|steak|\boeufs?\b|marchee?|intermarche|carr?e?four|leclerc|lidl|auchan|monoprix|boulang/]];
export const classer = libelle => { const n = normaliser(libelle).replace(/œ/g, 'oe'); return MOTS.find(([, r]) => r.test(n))?.[0] || 'autres'; };
export function aClasser(commun) {
  const g = new Map(), ajouter = (nom, id, partie, montant) => { const k = normaliser(nom), v = g.get(k) || { nom: nom.trim(), propose: classer(nom), lignes: [], modeles: [], montant: 0 }; if (!v[partie].includes(id)) v[partie].push(id); v.montant += montant || 0; g.set(k, v); };
  for (const [id, l] of Object.entries(commun.lignes)) if (l.type === 'D' && !l.categorie && !l.classe) ajouter(l.libelle, id, 'lignes', l.montant);
  for (const [id, m] of Object.entries(commun.modeles)) { const f = [...Object.values(m.mois || {}), ...Object.values(m.versions || {})]; if (!m.classe && f.some(x => x.type === 'D' && !x.categorie && actif(x))) ajouter(f.find(x => x.libelle).libelle, id, 'modeles', 0); }
  return [...g.values()].sort((a, b) => (b.modeles.length - a.modeles.length) || a.nom.localeCompare(b.nom));
}
export function classement(commun, choix) {
  const ops = [], fiches = (o, c) => Object.fromEntries(Object.entries(o || {}).map(([k, f]) => [k, { ...f, categorie: f.categorie || c }]));
  for (const { groupe, categorie } of choix) {
    for (const id of groupe.lignes) ops.push({ esp: 'commun', doc: ['lignes', id], valeur: { ...commun.lignes[id], categorie, classe: true } });
    for (const id of groupe.modeles) { const m = commun.modeles[id]; ops.push({ esp: 'commun', doc: ['modeles', id], valeur: { ...m, classe: true, mois: fiches(m.mois, categorie), versions: fiches(m.versions, categorie) } }); }
  }
  return ops;
}

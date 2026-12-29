// Tous les calculs. Les montants sont des centimes entiers ; aucun nombre à virgule n'est additionné.
export const DEBUT_REPORT = '2027-01';
export const SANS_CATEGORIE = 'Épargne / sans catégorie';

export const normaliser = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
export const enId = s => normaliser(s).replace(/œ/g, 'oe').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'x';
export const CATEGORIES = ['Compte commun', 'Voiture', 'Courses', 'Sorties & resto', 'Cadeaux', 'Shopping', 'Santé & beauté', 'Transport', 'Abonnements & banque', 'Sport & loisirs', 'Voyages', 'Autres']
  .map(nom => ({ id: enId(nom), nom, budget: null }));

export const COMPTES = ['Compte courant', 'Livret A', 'Livret Jeune', 'PEL', 'Crypto', 'Autres'].map(nom => ({ id: enId(nom), nom }));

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

/* ---------- Année (de juillet à juin), budgets, patrimoine ---------- */
export const debutAnnee = m => `${Number(m.slice(0, 4)) - (m.slice(5) < '07' ? 1 : 0)}-07`;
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

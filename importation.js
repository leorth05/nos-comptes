// Import du classeur « Compte Perso » : lecture, préparation sans doublon, puis contrôle avec le Dashboard.
import { patrimoine, COMPTES, CATEGORIES_COMMUN, empreinte, normaliser, enId, decaler, ficheFixe, totauxMois, detailMois, nomMois, CATEGORIES, SANS_CATEGORIE } from './calculs.js';

const MOIS = ['janvier', 'fevrier', 'mars', 'avril', 'mai', 'juin', 'juillet', 'aout', 'septembre', 'octobre', 'novembre', 'decembre'];
const SANS = '-'; // Firestore refuse un nom de champ vide
const COLONNES = 'CDEFGHIJKLMN'.split('');
const cle = s => normaliser(String(s ?? '').replace(/[^\p{L}\p{N}\s'’&/().,…-]/gu, ''));

export function lireClasseur(classeur) {
  const lu = { mois: [], categories: [], comptes: [], soldes: {}, reference: {}, alertes: [] };
  const alerte = (onglet, l, texte) => lu.alertes.push(`${onglet.replace(/[^\p{L}\s]/gu, '').trim()}, ligne ${l} : ${texte}`);
  const centimes = (cell, onglet, l) => {
    if (!cell || (cell.v === undefined && !cell.f)) return null;
    if (typeof cell.v !== 'number' || !Number.isFinite(cell.v)) { alerte(onglet, l, `montant illisible (« ${cell.v ?? 'formule sans résultat'} »)`); return null; }
    const c = Math.round(cell.v * 100);
    if (Math.abs(cell.v * 100 - c) > .001) alerte(onglet, l, `plus de deux décimales (${String(cell.v).replace('.', ',')}), arrondi au centime`);
    return c;
  };
  const derniere = f => Math.max(0, ...Object.keys(f).map(k => Number(k.replace(/\D/g, ''))));

  for (const [onglet, f] of Object.entries(classeur)) {
    const titre = cle(f.B2?.v).match(/^(\p{L}+) (\d{4})$/u), num = titre ? MOIS.indexOf(titre[1]) : -1;
    if (num < 0) continue;
    const m = { mois: `${titre[2]}-${String(num + 1).padStart(2, '0')}`, fixes: [], lignes: [] };
    if (lu.mois.some(x => x.mois === m.mois)) { alerte(onglet, 2, 'ce mois existe déjà dans un autre onglet, onglet ignoré'); continue; }
    let section = '';
    for (let l = 3; l <= derniere(f); l++) {
      const brut = f['B' + l]?.v, nom = cle(brut), d = f['D' + l];
      const titreSection = { 'revenus fixes': 'R', 'depenses fixes': 'D', 'transactions du mois': 'T', 'recapitulatif': 'fin' }[nom];
      if (titreSection) { section = titreSection; continue; }
      if (!section || section === 'fin' || (section === 'T' ? nom === 'libelle' : /^total (revenus|depenses) fixes$/.test(nom))) continue;
      const type = String(f['C' + l]?.v ?? '').trim().toUpperCase(), montant = centimes(d, onglet, l);
      if (!nom && montant === null) continue;
      const x = { libelle: String(brut ?? '').trim() || 'Sans libellé', type, montant, categorie: String(f['E' + l]?.v ?? '').trim(), ordre: l };
      if (section !== 'T') {
        if (type !== section) { alerte(onglet, l, `« ${x.libelle} » n'a pas le type attendu (${section})`); x.type = section; }
        x.somme = /^[\d.,\s]+(\+[\d.,\s]+)+$/.test((d?.f || '').replace(/^=/, ''));
        m.fixes.push(x);
      } else if (type !== 'R' && type !== 'D') alerte(onglet, l, `« ${x.libelle} » n'a pas de type R ou D, ligne non importée`);
      else if (montant === null) alerte(onglet, l, `« ${x.libelle} » n'a pas de montant, ligne non importée`);
      else {
        const j = f['F' + l]?.v;
        x.date = typeof j === 'number' && j > 40000 ? new Date(Math.round((j - 25569) * 864e5)).toISOString().slice(0, 10) : '';
        if (x.date && x.date.slice(0, 7) !== m.mois) { alerte(onglet, l, `« ${x.libelle} » porte une date hors du mois, date non reprise`); x.date = ''; }
        m.lignes.push(x);
      }
    }
    lu.mois.push(m);
  }
  if (!lu.mois.length) throw new Error("Je ne trouve aucun onglet de mois dans ce fichier.");
  lu.mois.sort((a, b) => a.mois.localeCompare(b.mois));

  const nomDash = Object.keys(classeur).find(n => cle(n) === 'dashboard'), dash = classeur[nomDash];
  if (!dash) throw new Error("Je ne trouve pas l'onglet Dashboard.");
  // La colonne C est toujours juillet de la première année affichée en haut.
  const annee = Object.entries(dash).filter(([k]) => /^[A-Z]+2$/.test(k)).map(([, c]) => String(c.v).match(/(\d{4})\D+\d{4}/)?.[1]).find(Boolean) || lu.mois[0].mois.slice(0, 4);
  const moisCol = COLONNES.map((c, i) => [c, decaler(`${annee}-07`, i)]);
  for (const [, m] of moisCol) lu.reference[m] = { categories: {} };
  let zone = '';
  for (let l = 3; l <= derniere(dash); l++) {
    const brut = String(dash['B' + l]?.v ?? '').trim(), nom = cle(brut);
    if (brut === '🏦') { zone = 'patrimoine'; continue; }
    if (nom === 'categorie') { zone = 'categories'; continue; }
    if (nom === 'total patrimoine' || (zone === 'categories' && nom === 'total')) { zone = ''; continue; }
    const champ = !zone && { 'total revenus': 'revenus', 'depenses': 'depenses', 'total depenses': 'depenses', 'bilan net': 'bilan' }[nom];
    if (!brut || (!zone && !champ)) continue;
    const vus = moisCol.map(([c, m]) => [m, centimes(dash[c + l], nomDash, l)]);
    if (zone === 'patrimoine') { lu.comptes.push({ id: enId(brut), nom: brut }); for (const [m, v] of vus) if (v !== null) (lu.soldes[m] ||= {})[enId(brut)] = v; }
    else for (const [m, v] of vus) if (v !== null) { if (zone) lu.reference[m].categories[/^epargne/.test(nom) ? SANS : enId(brut)] = v; else lu.reference[m][champ] = v; }
  }
  const p = classeur[Object.keys(classeur).find(n => cle(n) === 'parametres')];
  lu.espace = /compte commun/.test(cle(dash.B2?.v)) ? 'commun' : 'perso';
  if (lu.espace === 'commun') lu.categories = CATEGORIES_COMMUN.map(c => ({ ...c }));
  else if (!p) lu.alertes.push("Onglet Paramètres introuvable : catégories de base, sans budget.");
  else for (let l = 4; p['A' + l]?.v; l++) lu.categories.push({ id: enId(p['A' + l].v), nom: String(p['A' + l].v).trim(), budget: centimes(p['B' + l], 'Paramètres', l) });

  const connues = new Set((lu.categories.length ? lu.categories : CATEGORIES).map(c => c.id));
  for (const m of lu.mois) for (const x of [...m.fixes, ...m.lignes]) {
    if (x.categorie && !connues.has(enId(x.categorie))) { lu.alertes.push(`${nomMois(m.mois)} : « ${x.libelle} » a une catégorie inconnue (« ${x.categorie} »), laissée sans catégorie`); x.categorie = ''; }
    x.categorie = x.categorie ? enId(x.categorie) : '';
  }
  return lu;
}

const signature = x => empreinte([x.type, normaliser(x.libelle), x.montant, x.categorie || ''].join('|'));
const valeurFixe = x => `${x?.montant ?? ''}|${x?.categorie || ''}`;

/* Compare le fichier à ce qui a déjà été importé et rend les écritures à faire.
   Une ligne déjà importée n'est jamais recréée, même modifiée ou supprimée depuis dans l'appli. */
export function preparerImport(lu, data, courant, retirerDisparues = false) {
  const suivi = data.reglages.import || {}, dejaLignes = new Set(suivi.lignes || []), dejaFixes = suivi.fixes || {};
  const ops = [], bilan = { nouvelles: 0, deja: 0, disparues: [], gardees: [], fixes: 0 };
  const vues = new Set(), suiviFixes = {}, modeles = {};
  // Le fichier du commun n'a pas de catégories : celles choisies dans l'appli ne comptent pas comme une modification.
  const commun = lu.espace === 'commun', comme = f => valeurFixe(commun && f ? { ...f, categorie: '' } : f), signe = l => signature(commun ? { ...l, categorie: '' } : l);

  for (const m of lu.mois) {
    const rang = {};
    for (const x of m.lignes) {
      const s = signature(x), id = `imp-${m.mois}-${s}-${rang[s] = (rang[s] || 0) + 1}`;
      vues.add(id);
      if (dejaLignes.has(id)) { bilan.deja++; continue; }
      bilan.nouvelles++;
      ops.push({ doc: ['lignes', id], valeur: { mois: m.mois, type: x.type, libelle: x.libelle, montant: x.montant, categorie: x.categorie, date: x.date, ordre: x.ordre } });
    }
    const rangF = {};
    for (const x of m.fixes) {
      const base = `imp-${x.type.toLowerCase()}-${enId(x.libelle)}`, n = rangF[base] = (rangF[base] || 0) + 1, id = n > 1 ? `${base}-${n}` : base;
      const mod = modeles[id] ||= { parMois: {}, sommes: 0 };
      mod.parMois[m.mois] = { libelle: x.libelle, type: x.type, montant: x.montant, categorie: x.categorie, ordre: x.ordre };
      if (x.somme && x.type === 'D') mod.sommes++;
    }
  }
  const futurs = lu.mois.map(m => m.mois).filter(m => m > courant);
  for (const [id, mod] of Object.entries(modeles)) {
    const actuel = data.modeles[id];
    let m = actuel ? structuredClone(actuel) : { tickets: mod.sommes >= 2, mois: {}, versions: {} }, change = !actuel && !Object.keys(dejaFixes).some(k => k.startsWith(id + '|'));
    const neuf = change;
    if (neuf) {
      let avant = '';
      for (const mois of futurs) {
        const f = mod.parMois[mois], v = f ? valeurFixe(f) + f.libelle : '';
        if (v !== avant) m.versions[mois] = f || { ...Object.values(mod.parMois)[0], actif: false };
        avant = v;
      }
    }
    for (const [mois, f] of Object.entries(mod.parMois)) {
      const k = `${id}|${mois}`, v = suiviFixes[k] = valeurFixe(f);
      if (neuf) { if (mois <= courant) m.mois[mois] = { ...f, reel: true }; bilan.fixes++; }
      else if (dejaFixes[k] === v) bilan.deja++;
      else if (!actuel || (dejaFixes[k] !== undefined && comme(ficheFixe(m, mois)) !== dejaFixes[k])) bilan.gardees.push(`${nomMois(mois)} : ${f.libelle}`);
      else { const g = { ...f, categorie: f.categorie || (commun && Object.values(m.mois).concat(Object.values(m.versions)).find(x => x.categorie)?.categorie) || '' }, jour = ficheFixe(m, mois)?.jour; if (jour) g.jour = jour; m.mois[mois] = mois <= courant ? { ...g, reel: true } : g; change = true; bilan.fixes++; }
    }
    if (change) ops.push({ doc: ['modeles', id], valeur: m });
  }

  // Ce qui a été importé avant mais n'est plus dans le fichier : signalé, retiré seulement sur demande.
  const gardes = new Set();
  for (const id of dejaLignes) if (!vues.has(id)) {
    const l = data.lignes[id];
    if (l && id.split('-').at(-2) === signe(l)) {
      bilan.disparues.push(`${nomMois(l.mois)} : ${l.libelle}`);
      if (retirerDisparues) { ops.push({ doc: ['lignes', id], valeur: null }); continue; }
    }
    gardes.add(id);
  }
  for (const [k, v] of Object.entries(dejaFixes)) if (!(k in suiviFixes)) {
    const [id, mois] = k.split('|'), op = ops.find(o => o.doc[1] === id && o.doc[0] === 'modeles'), m = op?.valeur || structuredClone(data.modeles[id] || null), f = m && ficheFixe(m, mois);
    if (f && comme(f) === v) {
      bilan.disparues.push(`${nomMois(mois)} : ${f.libelle} (ligne fixe)`);
      if (retirerDisparues) { m.mois = { ...m.mois, [mois]: { ...f, actif: false } }; if (!op) ops.push({ doc: ['modeles', id], valeur: m }); continue; }
    }
    suiviFixes[k] = v;
  }

  const cats = (data.reglages.categories?.liste || (lu.categories.length ? [] : CATEGORIES)).map(c => ({ ...c }));
  for (const c of lu.categories) { const a = cats.find(x => x.id === c.id); if (!a) cats.push(c); else if (a.budget == null) a.budget = c.budget; }
  if (JSON.stringify(cats) !== JSON.stringify(data.reglages.categories?.liste)) ops.push({ doc: ['reglages', 'categories'], valeur: { liste: cats } });
  if (!data.reglages.patrimoine && lu.comptes.length) ops.push({ doc: ['reglages', 'patrimoine'], valeur: { comptes: lu.comptes } });
  for (const [mois, s] of Object.entries(lu.soldes)) if (!data.soldes[mois]) ops.push({ doc: ['soldes', mois], valeur: s });
  // Le suivi part en dernier.
  ops.push({ doc: ['reglages', 'import'], valeur: { lignes: [...gardes, ...vues], fixes: suiviFixes, reference: lu.reference, alertes: lu.alertes, le: new Date().toISOString() } });
  return { ops, bilan };
}

export function appliquer(data, ops) {
  const d = { lignes: { ...data.lignes }, modeles: { ...data.modeles }, reglages: { ...data.reglages }, soldes: { ...data.soldes } };
  for (const { doc: [c, id], valeur } of ops) if (valeur === null) delete d[c][id]; else d[c][id] = valeur;
  return d;
}

/* Contrôle au centime : ce que l'appli calcule face à ce que le Dashboard affichait. */
export function comparer(data, reference) {
  const noms = Object.fromEntries((data.reglages.categories?.liste || CATEGORIES).map(c => [c.id, c.nom]));
  return Object.keys(reference).sort().map(mois => {
    const r = reference[mois], t = totauxMois(data, mois), points = [];
    const point = (nom, appli, fichier) => points.push({ nom, appli, fichier: fichier ?? null, ecart: fichier == null ? null : appli - fichier });
    point('Revenus', t.revenus, r.revenus); point('Dépenses', t.depenses, r.depenses); point('Bilan net', t.bilan, r.bilan);
    // Le Dashboard du commun n'a pas de catégories : rien à comparer.
    if (Object.keys(r.categories).length) for (const id of new Set([...Object.keys(r.categories), ...Object.keys(t.categories).map(c => c || SANS)])) point(id === SANS ? SANS_CATEGORIE : noms[id] || id, t.categories[id === SANS ? '' : id] || 0, r.categories[id]);
    return { mois, points, ecarts: points.filter(p => p.ecart !== 0) };
  });
}

/* Copie de sauvegarde : Résumé, Lignes, Catégories et Patrimoine. */
export function pourExport(data, courant, reportDe, prenom) {
  const noms = Object.fromEntries((data.reglages.categories?.liste || CATEGORIES).map(c => [c.id, c.nom]));
  const mois = new Set(Object.values(data.lignes).map(l => l.mois));
  for (const m of Object.values(data.modeles)) for (const k of [...Object.keys(m.mois || {}), ...Object.keys(m.versions || {})]) mois.add(k);
  const soldes = Object.keys(data.soldes).sort(), comptes = data.reglages.patrimoine?.comptes || COMPTES;
  if (!mois.size && !soldes.length) return null;
  if (!mois.size) mois.add(courant);
  const fin = [...mois, courant].sort().at(-1), dernier = `${fin.slice(0, 4)}-12`;
  const resume = [['Mois', 'Statut', 'Revenus', 'Dépenses', 'Bilan net', "Report du mois d'avant", 'Bilan + report']], lignes = [['Mois', 'Date', 'Partie', 'Libellé', 'Type', 'Montant', 'Catégorie', ...(prenom ? ['Ajouté par'] : [])]], ids = Object.keys(noms), cats = [['Mois', ...ids.map(i => noms[i]), 'Épargne / sans catégorie'], ['Budget par mois', ...(data.reglages.categories?.liste || CATEGORIES).map(c => c.budget == null ? '' : { c: c.budget })]];
  for (let m = [...mois].sort()[0]; m <= dernier; m = decaler(m, 1)) {
    const t = totauxMois(data, m), r = reportDe(data, m), d = detailMois(data, m);
    resume.push([nomMois(m), m > courant ? 'Prévisionnel' : 'Réel', { c: t.revenus }, { c: t.depenses }, { c: t.bilan }, r == null ? '' : { c: r }, { c: t.bilan + (r || 0) }]);
    cats.push([nomMois(m), ...[...ids, ''].map(i => ({ c: t.categories[i] || 0 }))]);
    const ligne = (partie, x, montant = x.montant) => lignes.push([m, x.date || '', partie, x.libelle, x.type, montant == null ? '' : { c: montant }, noms[x.categorie] || '', ...(prenom ? [prenom(x.par || data.modeles[x.id]?.par)] : [])]);
    for (const f of d.fixes) { if (!f.tickets.length || f.reel) ligne('Fixe', f, f.prevu); f.tickets.forEach(k => ligne(`Ticket ${f.libelle}`, k)); }
    d.transactions.forEach(x => ligne('Transaction', x));
  }
  return [{ nom: 'Résumé', lignes: resume }, { nom: 'Lignes', lignes }, { nom: 'Catégories', lignes: cats },
    ...(soldes.length ? [{ nom: 'Patrimoine', lignes: [['Mois', ...comptes.map(c => c.nom), 'Total'], ...patrimoine(data).map(p => [nomMois(p.mois), ...comptes.map(c => p.soldes[c.id] == null ? '' : { c: p.soldes[c.id] }), { c: p.total }])] }] : [])];
}

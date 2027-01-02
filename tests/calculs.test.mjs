// Données inventées uniquement.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../calculs.js';
import * as I from '../importation.js';
import { lireXlsx, ecrireXlsx } from '../classeur.js';
const vide = () => ({ lignes: {}, modeles: {}, reglages: {}, soldes: {} });
const net = s => s.replace(/[\u202f\u00a0]/g, ' ').replace('\u2212', '-');
const L = (mois, type, montant, plus = {}) => ({ mois, type, montant, libelle: 'x', categorie: '', date: '', ordre: 1, ...plus });

test('montants : affichage et saisie', () => {
  assert.equal(net(C.euros(123456)), '1 234,56 €'); assert.equal(net(C.euros(-5)), '-0,05 €'); assert.equal(net(C.euros(123456789)), '1 234 567,89 €');
  for (const [t, c] of [['12,5', 1250], ['12.05', 1205], ['1 234,56 €', 123456], [',5', 50], ['7', 700], ['1,999', null], ['', null], ['abc', null], ['-3', null], ['1.234,56', null]]) assert.equal(C.lireMontant(t), c, t);
  assert.equal(C.pourSaisie(1205), '12,05');
});
test('mois : décalage et statut', () => {
  assert.equal(C.decaler('2026-12', 1), '2027-01'); assert.equal(C.decaler('2027-01', -1), '2026-12'); assert.equal(C.decaler('2026-07', 11), '2027-06');
  assert.equal(C.estPrevu('2027-01', C.moisDe(new Date(2026, 11, 31, 23, 59))), true);
  assert.equal(C.estPrevu('2027-01', C.moisDe(new Date(2027, 0, 1, 0, 0))), false);
});
test('ligne fixe : un mois, ou ce mois et les suivants, sans toucher au passé', () => {
  const f = m => ({ libelle: 'Loyer', type: 'D', montant: m, categorie: '' }), v = (m, k) => C.ficheFixe(m, k)?.montant;
  let m = C.changerFixe(null, '2027-01', f(100), true);
  assert.equal(v(m, '2026-12'), undefined); assert.equal(v(m, '2028-05'), 100);
  m = C.changerFixe(m, '2027-03', f(150), false);
  assert.deepEqual(['2027-02', '2027-03', '2027-04'].map(k => v(m, k)), [100, 150, 100]);
  m = C.changerFixe(m, '2027-02', f(200), true);
  assert.deepEqual(['2027-01', '2027-02', '2027-03', '2027-09'].map(k => v(m, k)), [100, 200, 200, 200]);
  m = C.changerFixe(m, '2027-05', { ...f(200), actif: false }, true);
  assert.deepEqual(['2027-04', '2027-05', '2027-06'].map(k => v(m, k)), [200, undefined, undefined]);
});
test('tickets : ils remplacent la prévision, ou s’ajoutent à un montant réel', () => {
  const d = vide(); d.modeles.e = { tickets: true, versions: { '2027-01': { libelle: 'Essence', type: 'D', montant: 20000, categorie: 'voiture' } }, mois: { '2026-12': { libelle: 'Essence', type: 'D', montant: 8000, categorie: 'voiture', reel: true } } };
  assert.equal(C.totauxMois(d, '2027-01').depenses, 20000);
  d.lignes = { a: L('2027-01', 'D', 5000, { modele: 'e', categorie: 'voiture' }), b: L('2027-01', 'D', 3000, { modele: 'e', categorie: 'voiture' }), c: L('2026-12', 'D', 1000, { modele: 'e', categorie: 'voiture' }), d: L('2027-02', 'D', 700, { modele: 'disparu' }) };
  assert.equal(C.totauxMois(d, '2027-01').depenses, 8000); assert.equal(C.totauxMois(d, '2027-01').categories.voiture, 8000);
  assert.equal(C.totauxMois(d, '2026-12').depenses, 9000);
  assert.equal(C.totauxMois(d, '2027-02').depenses, 20700, 'un ticket dont la ligne fixe a disparu reste compté');
  const m = C.changerFixe(d.modeles.e, '2026-12', { libelle: 'Essence', type: 'D', montant: 8500, categorie: 'voiture' }, true);
  assert.equal(m.mois['2026-12'].reel, true); assert.equal(C.ficheFixe(m, '2027-01').reel, undefined);
});
test('report : cumulé dès janvier 2027, recalculé, jamais dans les revenus', () => {
  const d = vide(); d.lignes = { a: L('2026-11', 'R', 99900), b: L('2026-12', 'R', 10000), c: L('2026-12', 'D', 4000), e: L('2027-01', 'D', 7000) };
  assert.equal(C.reportDe(d, '2026-12'), null); assert.equal(C.reportDe(d, '2027-01'), 6000);
  assert.equal(C.reportDe(d, '2027-02'), -1000); assert.equal(C.totauxMois(d, '2027-01').revenus, 0);
  d.lignes.c = L('2026-12', 'D', 3500); assert.equal(C.reportDe(d, '2027-02'), -500);
});
test('proposition de catégorie', () => {
  const d = vide(); d.lignes = { a: L('2026-10', 'D', 1, { libelle: 'Pizza ', categorie: 'sorties-resto' }), b: L('2026-10', 'R', 1, { libelle: 'Pizza', categorie: '' }), c: L('2026-10', 'D', 1, { libelle: 'Péage', categorie: 'voiture' }) };
  d.modeles.e = { tickets: true, versions: { '2027-01': { libelle: 'Essence', type: 'D', categorie: 'voiture' } } };
  assert.equal(C.proposer(d, 'PIZZA', 'D').categorie, 'sorties-resto'); assert.equal(C.proposer(d, 'peage', 'D').categorie, 'voiture');
  assert.equal(C.proposer(d, 'essence', 'D').modele, 'e'); assert.equal(C.proposer(d, 'zzz', 'D'), null);
});

/* Un petit classeur inventé, avec les mêmes titres que le vrai. */
function classeur({ pizza = 12.5, sansPizza = false, revenus = 1100 } = {}) {
  const feuille = lignes => { const f = {}; lignes.forEach((l, i) => l.forEach((v, j) => { if (v != null) f['ABCDEFGHIJKLMNOP'[j] + (i + 1)] = typeof v === 'object' ? v : { v }; })); return f; };
  const mois = (nom, trans) => feuille([[], [null, `📅  ${nom}`], [], [], [null, 'REVENUS FIXES'], [null, '  Salaire', 'R', 1000], [null, '  Total Revenus Fixes', null, 1000], [], [null, 'DÉPENSES FIXES', null, null, 'Catégorie'],
    [null, '  Essence', 'D', { v: 30.3, f: '10.1+20.2' }, 'Voiture'], [null, 'PEL', 'D', 45], [null, 'Vide', 'D'], [null, '  Total Dépenses Fixes', null, 75.3], [], [null, 'TRANSACTIONS DU MOIS'], [null, 'Libellé', 'Type', 'Montant (€)', 'Catégorie', 'Date'], ...trans, [], [null, 'RÉCAPITULATIF'], [null, '  Total Revenus', null, 9999]]);
  const P = [null, 'Pizza ', 'D', pizza, 'Sorties & resto'], mm = i => [null, ...Array(12).fill(0).map((_, j) => j === i ? 1 : 0)];
  const col = (nom, a, b) => [null, nom, a, b];
  return {
    '🏠 Dashboard': feuille([[], [null, 'x', null, null, '2026 — 2027'], [], [null, '📈  Revenus', 'juil.'], col('Total Revenus', revenus, 1000), [null, '📉  Dépenses'], col('Dépenses', 100.3, 75.3), col('💡  Bilan net', 999.7, 924.7),
      [null, '🏦', 'Jui'], col('Livret A', 50.25), col('Autres'), col('Total Patrimoine', 50.25), [null, 'Catégorie', 'juil.'], col('Voiture', 30.3, 30.3), col('Sorties & resto', 25, 0), col('Épargne / sans catégorie', 45, 45), col('Total', 100.3, 75.3)]),
    '📅 Juillet': mois('Juillet 2026', sansPizza ? [P] : [P, P, [null, 'Cadeau', 'R', 100]]), '📅 Août': mois('Août 2026', []),
    '⚙️ Paramètres': feuille([['P'], [], ['Catégorie', 'Budget'], ['Voiture', 300], ['Sorties & resto', 100], ['Autres', 30]]),
  };
}
test('import : exact, relançable, et chaque écart est signalé', () => {
  const lu = I.lireClasseur(classeur()), p = I.preparerImport(lu, vide(), '2026-07'), d = I.appliquer(vide(), p.ops);
  assert.deepEqual(lu.alertes, []);
  const sain = o => { if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) { assert.ok(k !== '' && v !== undefined, `champ refusé par Firestore : « ${k} »`); sain(v); } }; p.ops.forEach(x => sain(x.valeur)); assert.equal(p.bilan.nouvelles, 3, 'deux pizzas identiques restent deux lignes');
  assert.equal(I.comparer(d, lu.reference).slice(0, 2).flatMap(m => m.ecarts).length, 0);
  assert.equal(d.modeles['imp-d-essence'].tickets, true); assert.equal(d.modeles['imp-r-salaire'].tickets, false);
  assert.deepEqual(d.soldes, { '2026-07': { 'livret-a': 5025 } }); assert.equal(C.detailMois(d, '2026-07').fixes.find(f => f.libelle === 'Vide').vide, true);
  const r = I.preparerImport(lu, d, '2026-08'); assert.equal(r.bilan.nouvelles + r.bilan.fixes, 0); assert.equal(r.ops.length, 1);
  assert.deepEqual(I.appliquer(d, r.ops).lignes, d.lignes);
  const faux = I.comparer(d, I.lireClasseur(classeur({ revenus: 1100.01 })).reference)[0].ecarts; assert.deepEqual(faux.map(e => [e.nom, e.ecart]), [['Revenus', -1]]);
});
test('réimport : respecte les changements faits dans l’appli', () => {
  const lu = I.lireClasseur(classeur()), d = I.appliquer(vide(), I.preparerImport(lu, vide(), '2026-08').ops), ids = Object.keys(d.lignes);
  delete d.lignes[ids[0]];
  assert.equal(I.preparerImport(lu, d, '2026-08').bilan.nouvelles, 0, 'une ligne supprimée ne revient pas');
  const d2 = I.appliquer(vide(), I.preparerImport(lu, vide(), '2026-08').ops), change = I.lireClasseur(classeur({ sansPizza: true }));
  const garde = I.preparerImport(change, d2, '2026-08'); assert.equal(garde.bilan.disparues.length, 2); assert.equal(Object.keys(I.appliquer(d2, garde.ops).lignes).length, 3);
  assert.equal(Object.keys(I.appliquer(d2, I.preparerImport(change, d2, '2026-08', true).ops).lignes).length, 1);
  const c = classeur(); c['📅 Août'].D6.v = 1200; const lu3 = I.lireClasseur(c), id = 'imp-r-salaire';
  assert.equal(C.ficheFixe(I.appliquer(d2, I.preparerImport(lu3, d2, '2026-08').ops).modeles[id], '2026-08').montant, 120000);
  const perso = I.appliquer(d2, [{ doc: ['modeles', id], valeur: C.changerFixe(d2.modeles[id], '2026-08', { ...C.ficheFixe(d2.modeles[id], '2026-08'), montant: 5 }, false) }]), g = I.preparerImport(lu3, perso, '2026-08');
  assert.equal(g.bilan.gardees.length, 1); assert.equal(C.ficheFixe(I.appliquer(perso, g.ops).modeles[id], '2026-08').montant, 5);
});
test('import : ligne illisible ou catégorie inconnue signalée', () => {
  const c = classeur(); c['📅 Juillet'].D17.v = 'douze'; c['📅 Juillet'].E18.v = 'Inconnue'; const lu = I.lireClasseur(c);
  assert.equal(lu.alertes.length, 3); assert.ok(I.comparer(I.appliquer(vide(), I.preparerImport(lu, vide(), '2026-08').ops), lu.reference)[0].ecarts.length > 0);
});
test('export : relu à l’identique', () => {
  const d = I.appliquer(vide(), I.preparerImport(I.lireClasseur(classeur()), vide(), '2026-08').ops); d.lignes.z = L('2027-01', 'D', 1, { libelle: 'A&B <"é">' });
  const x = lireXlsx(ecrireXlsx(I.pourExport(d, '2026-08', C.reportDe)));
  assert.equal(x['Résumé'].C2.v, 1100); assert.equal(x['Résumé'].E2.v, 999.7); assert.equal(x['Résumé'].A13.v, 'Juin 2027');
  const total = Object.entries(x.Lignes).filter(([k]) => /^F\d+$/.test(k) && k !== 'F1').reduce((s, [k, c]) => s + (x.Lignes['E' + k.slice(1)].v === 'D' ? Math.round(c.v * 100) : 0), 0);
  assert.equal(total, Object.keys(x['Résumé']).filter(k => /^D\d+$/.test(k) && k !== 'D1').reduce((s, k) => s + Math.round(x['Résumé'][k].v * 100), 0));
  assert.ok(Object.values(x.Lignes).some(c => c.v === 'A&B <"é">'));
});

test('année de janvier à décembre : réel et prévu séparés, report jamais compté', () => {
  assert.equal(C.debutAnnee('2027-06'), '2027-01'); assert.equal(C.debutAnnee('2026-12'), '2026-01');
  const d = { lignes: { a: { mois: '2026-12', type: 'R', libelle: 'Vente', montant: 501, categorie: '' }, b: { mois: '2027-01', type: 'D', libelle: 'X', montant: 200, categorie: 'courses' } }, modeles: { s: { mois: {}, versions: { '2026-12': { libelle: 'Salaire', type: 'R', montant: 1000 } } } }, reglages: {}, soldes: {} };
  const b = C.bilanAnnee(d, '2026-07', '2026-12');
  assert.equal(b.revenus, 7501); assert.equal(b.depenses, 200); assert.equal(b.bilan, 7301); assert.equal(b.reel.bilan, 1501); assert.equal(b.prevu.bilan, 5800);
  assert.equal(C.reportDe(d, '2027-02'), 1501 + 800);
  assert.deepEqual(b.sources, [{ nom: 'Salaire', montant: 7000 }, { nom: 'Revenus ponctuels', montant: 501 }]);
  assert.equal(b.mois[0].vide, true); assert.equal(b.mois[5].vide, false); assert.deepEqual(b.categories, { courses: 200 });
});
test('budgets : dépassé au-delà, pas à égalité ; sans budget jamais', () => {
  const l = m => ({ mois: '2026-12', type: 'D', libelle: 'X', ...m }), d = { lignes: { a: l({ montant: 6000, categorie: 'courses' }), b: l({ montant: 4001, categorie: 'cadeaux' }), c: l({ montant: 9999, categorie: '' }), e: l({ montant: 1, categorie: 'zero' }) }, modeles: {}, reglages: {}, soldes: {} };
  const r = Object.fromEntries(C.budgetsMois(d, '2026-12', [{ id: 'courses', nom: 'Courses', budget: 6000 }, { id: 'cadeaux', nom: 'Cadeaux', budget: 4000 }, { id: 'zero', nom: 'Zéro', budget: 0 }]).map(b => [b.id, b]));
  assert.equal(r.courses.depasse, false); assert.equal(r.cadeaux.depasse, true); assert.equal(r.cadeaux.reste, -1); assert.equal(r.zero.depasse, true); assert.equal(r[''].depasse, false);
});
test('patrimoine : un mois ou un compte vide ne vaut jamais 0 €', () => {
  const p = C.patrimoine({ soldes: { '2026-07': { a: 1000, b: 500 }, '2026-09': { a: 900, b: 700 }, '2026-10': { a: 950 }, '2026-11': {} } });
  assert.deepEqual(p.map(x => [x.mois, x.total, x.evolution]), [['2026-07', 1500, null], ['2026-09', 1600, 100], ['2026-10', 950, null]]);
});
test('nouvelle catégorie : identifiant unique', () => { assert.equal(C.nouvelId('Courses', ['courses']), 'courses-2'); assert.equal(C.nouvelId('Revenu', []), 'revenu-2'); });
test('export : patrimoine avec cases vides', () => {
  const o = I.pourExport({ lignes: {}, modeles: {}, reglages: {}, soldes: { '2026-07': { 'livret-a': 1050 } } }, '2026-12', C.reportDe), p = o.find(x => x.nom === 'Patrimoine').lignes;
  assert.equal(p[1][1], ''); assert.deepEqual(p[1][2], { c: 1050 }); assert.deepEqual(p[1].at(-1), { c: 1050 });
});

/* ---------- Compte commun ---------- */
const neuf = () => ({ lignes: {}, modeles: {}, reglages: {}, soldes: {} });
const fixe = (libelle, type, montant, categorie = '') => ({ tickets: false, mois: { '2026-12': { libelle, type, montant: montant - 100, categorie, reel: true } }, versions: { '2027-01': { libelle, type, montant, categorie } } });
const joindre = (perso, commun, uid, ops) => {
  ops = ops.map(o => ({ esp: 'perso', ...o })); let p = I.appliquer(perso, ops.filter(o => o.esp === 'perso')), c = I.appliquer(commun, ops.filter(o => o.esp === 'commun'));
  c = I.appliquer(c, C.miroir(p, c, uid)); assert.deepEqual(C.miroir(p, c, uid), [], 'une seconde passe ne change rien'); return [p, c];
};
test('commun : un virement saisi une fois, sans toucher aux mois passés', () => {
  let p = { ...neuf(), modeles: { vir: fixe('Virement secret', 'D', 30000, C.VIREMENT), loy: fixe('Autre', 'D', 999) } }, c = { ...neuf(), modeles: { a: fixe('Virement A', 'R', 30000), b: fixe('Virement B', 'R', 40000) } };
  const avant = ['2026-12', '2027-01', '2027-03'].map(m => C.totauxMois(c, m).revenus);
  [p, c] = joindre(p, c, 'u1', C.relier(p, c, 'u1', 'Ana'));
  assert.equal(Object.keys(c.modeles).length, 2, 'rien tant que le versement n’est pas choisi');
  assert.deepEqual(C.aRelier(c, 'u1').map(f => f.id), ['a', 'b']);
  [p, c] = joindre(p, c, 'u1', C.relier(p, c, 'u1', 'Ana', 'a'));
  assert.deepEqual(['2026-12', '2027-01', '2027-03'].map(m => C.totauxMois(c, m).revenus), avant);
  assert.deepEqual(C.aRelier(c, 'u2').map(f => f.id), ['b']);
  assert.ok(!JSON.stringify(c).includes('secret') && !JSON.stringify(c).includes('999'), 'rien d’autre des comptes perso');
  // Un seul mois changé, puis ce mois et les suivants, puis retiré.
  [p, c] = joindre(p, c, 'u1', [{ doc: ['modeles', 'vir'], valeur: C.changerFixe(p.modeles.vir, '2027-02', { libelle: 'V', type: 'D', montant: 10000, categorie: C.VIREMENT }, false) }]);
  assert.deepEqual(['2026-12', '2027-01', '2027-02', '2027-03'].map(m => C.totauxMois(c, m).revenus), [69800, 70000, 50000, 70000]);
  [p, c] = joindre(p, c, 'u1', [{ doc: ['modeles', 'vir'], valeur: C.changerFixe(p.modeles.vir, '2027-03', { ...C.ficheFixe(p.modeles.vir, '2027-03'), actif: false }, true) }]);
  assert.deepEqual(['2027-02', '2027-03'].map(m => C.totauxMois(c, m).revenus), [50000, 40000]);
  // Virement ponctuel : ajouté, puis changé de catégorie. Avant 2027, rien n'est copié.
  const l = { mois: '2027-03', date: '2027-03-04', type: 'D', libelle: 'Complément', montant: 1234, categorie: C.VIREMENT };
  [p, c] = joindre(p, c, 'u1', [{ doc: ['lignes', 'x'], valeur: l }, { doc: ['lignes', 'y'], valeur: { ...l, mois: '2026-12' } }]);
  assert.equal(C.totauxMois(c, '2027-03').revenus, 41234); assert.equal(C.totauxMois(c, '2026-12').revenus, 69800);
  const [idc] = Object.keys(c.lignes); assert.equal(C.sourceDe(p, 'lignes', idc, 'u1'), 'x');
  assert.deepEqual(C.versements(c, '2027-03'), [{ uid: 'u1', prenom: 'Ana', montant: 1234 }]); assert.equal(C.versements(c, '2026-12')[0].montant, 29900);
  [p, c] = joindre(p, c, 'u1', [{ doc: ['lignes', 'x'], valeur: { ...l, categorie: '' } }]); assert.deepEqual(c.lignes, {});
});
test('commun : sans virement perso, il est créé avec le même montant', () => {
  let p = neuf(), c = { ...neuf(), modeles: { b: fixe('Virement B', 'R', 40000) } };
  [p, c] = joindre(p, c, 'u2', C.relier(p, c, 'u2', 'Bea', 'b'));
  assert.equal(C.totauxMois(p, '2027-01').depenses, 40000); assert.equal(C.totauxMois(p, '2026-12').depenses, 0);
  assert.equal(C.totauxMois(c, '2027-01').revenus, 40000); assert.equal(C.totauxMois(c, '2026-12').revenus, 39900);
});
test('commun : prénom donné avant l’import du fichier, rien ne compte double', () => {
  let p = { ...neuf(), modeles: { vir: fixe('Virement', 'D', 30000, C.VIREMENT) } }, c = neuf();
  [p, c] = joindre(p, c, 'u1', C.relier(p, c, 'u1', 'Ana')); assert.equal(C.totauxMois(c, '2027-01').revenus, 30000);
  [p, c] = joindre(p, c, 'u1', [{ esp: 'commun', doc: ['modeles', 'a'], valeur: fixe('Virement A', 'R', 30000) }]); assert.equal(C.totauxMois(c, '2027-01').revenus, 30000);
  [p, c] = joindre(p, c, 'u1', C.relier(p, c, 'u1', 'Ana', 'a')); assert.equal(C.totauxMois(c, '2027-01').revenus, 30000);
});
test('commun : payé par moi puis remboursé', () => {
  const v = { mois: '2027-01', date: '2027-01-05', libelle: 'Lampe', montant: 2590, categorie: 'maison', ordre: 1 }, ops = C.rembourse('z', v, 'u1', C.CATEGORIES);
  let [p, c] = joindre(neuf(), I.appliquer(neuf(), C.relier(neuf(), neuf(), 'u1', 'Ana')), 'u1', ops);
  assert.equal(C.totauxMois(p, '2027-01').bilan, 0); assert.equal(C.totauxMois(p, '2027-01').categories.autres, 2590); assert.equal(C.totauxMois(c, '2027-01').categories.maison, 2590);
  [p, c] = joindre(p, c, 'u1', C.rembourse('z', null, 'u1')); assert.deepEqual([p.lignes, c.lignes], [{}, {}]);
});
test('commun : le classement ne change aucun montant', () => {
  let c = { ...neuf(), modeles: { l: fixe('Loyer', 'D', 50000) }, lignes: { a: { mois: '2026-12', type: 'D', libelle: 'Sushi ', montant: 1500, categorie: '' }, b: { mois: '2026-11', type: 'D', libelle: 'sushi', montant: 1600, categorie: '' }, r: { mois: '2026-12', type: 'R', libelle: 'Aide', montant: 10, categorie: '' } } };
  const g = C.aClasser(c); assert.deepEqual(g.map(x => [x.nom, x.propose, x.lignes.length]), [['Loyer', 'loyer', 0], ['Sushi', 'sorties-resto', 2]]);
  const t = C.totauxMois(c, '2026-12'); c = I.appliquer(c, C.classement(c, g.map(x => ({ groupe: x, categorie: x.propose }))));
  assert.deepEqual(C.aClasser(c), []); assert.equal(C.totauxMois(c, '2026-12').depenses, t.depenses); assert.deepEqual(C.totauxMois(c, '2026-12').categories, { loyer: 49900, 'sorties-resto': 1500 });
});
test('jour d’arrivée : rien de compté avant, jamais sous zéro d’ici la fin du mois', () => {
  const v = (libelle, type, montant, jour) => ({ mois: {}, versions: { '2027-01': { libelle, type, montant, categorie: '', ...(jour ? { jour } : {}) } } });
  const d = { ...neuf(), modeles: { papa: v('Papa', 'R', 21000, 4), maman: v('Maman', 'R', 4500, 16), loyer: v('Loyer', 'D', 10000, 10), tel: v('Tel', 'D', 1000), paie: v('Paie', 'R', 30000) } };
  assert.equal(C.totauxMois(d, '2027-01').bilan, 44500);
  // Le 2 : paie 300 moins téléphone 10. Le loyer du 10 est couvert par papa le 4.
  assert.equal(C.disponible(d, '2027-01', '2027-01-02').montant, 29000); assert.deepEqual(C.disponible(d, '2027-01', '2027-01-02').attendus.map(f => f.libelle), ['Papa', 'Maman']);
  // Le 4 : papa est là, mais le loyer est réservé.
  assert.equal(C.disponible(d, '2027-01', '2027-01-04').montant, 40000); assert.equal(C.disponible(d, '2027-01', '2027-01-18'), null);
  // Loyer avant papa : il faut le garder dès maintenant.
  d.modeles.loyer = v('Loyer', 'D', 40000, 3); assert.equal(C.disponible(d, '2027-01', '2027-01-02').montant, -11000);
  // Samedi 16 janvier 2027 : repoussé au lundi 18. Une dépense ne l'est pas. Mois courts : dernier jour.
  assert.equal(C.dateFixe('2027-01', { jour: 16, type: 'R' }), '2027-01-18'); assert.equal(C.dateFixe('2027-01', { jour: 17, type: 'R' }), '2027-01-18'); assert.equal(C.dateFixe('2027-01', { jour: 16, type: 'D' }), '2027-01-16');
  assert.equal(C.dateFixe('2027-02', { jour: 31, type: 'D' }), '2027-02-28'); assert.equal(C.dateFixe('2027-02', { type: 'D' }), '');
});

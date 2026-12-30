// L'écran « Dashboard » : année de janvier à décembre, budgets du mois, patrimoine. a = accès à l'appli (données, mois affiché, feuilles).
import * as C from './calculs.js';
import { h, icone, pastille, CROIX } from './dom.js';

const ALERTE = 'M12 4L2.5 20h19zM12 10v4M12 17v.01', GAUCHE = 'M15 5l-7 7 7 7', DROITE = 'M9 5l7 7-7 7';
const court = m => new Date(Number(m.slice(0, 4)), Number(m.slice(5)) - 1, 1).toLocaleDateString('fr-FR', { month: 'short' }).replace('.', '');
const signe = c => C.euros(c, c > 0 ? '+' : '');
const bas = m => C.nomMois(m).toLowerCase();
const de = m => (/^[ao]/.test(bas(m)) ? "d'" : 'de ') + bas(m);

export function creerBilans(a) {
  const ONGLETS = ['Année', 'Budgets', 'Patrimoine'], calme = matchMedia('(prefers-reduced-motion: reduce)');
  let onglet = 0, annee = C.debutAnnee(a.courant), choisi = null, largeur = 0;
  const entete = h('div', { className: 'entete' }), volets = h('div', { id: 'volets' }, ONGLETS.map(nom => h('div', { className: 'page', role: 'tabpanel', 'aria-label': nom })));
  const onglets = h('div', { className: 'choix onglets', role: 'tablist' }, ONGLETS.map((nom, i) => h('button', { role: 'tab', onclick: () => volets.scrollTo({ left: i * volets.clientWidth, behavior: calme.matches ? 'instant' : 'smooth' }) }, nom)));
  const suivre = () => onglets.style.setProperty('--p', volets.clientWidth ? volets.scrollLeft / volets.clientWidth : onglet);
  const placer = () => { volets.scrollTo({ left: onglet * volets.clientWidth, behavior: 'instant' }); suivre(); };
  volets.addEventListener('scroll', () => {
    if (!volets.clientWidth || !a.data) return;
    suivre();
    const i = Math.round(volets.scrollLeft / volets.clientWidth);
    if (i !== onglet && ONGLETS[i]) { onglet = i; dessinerEntete(); }
  }, { passive: true });
  new ResizeObserver(() => { if (volets.clientWidth && volets.clientWidth !== largeur) { largeur = volets.clientWidth; placer(); } }).observe(volets);

  function afficher(vue) {
    const neuf = volets.parentNode !== vue;
    onglets.lastChild.textContent = volets.lastChild.ariaLabel = a.commun ? 'Solde' : 'Patrimoine';
    if (neuf) { vue.replaceChildren(entete, onglets, volets); choisi = null; annee = C.debutAnnee(a.courant); }
    dessinerEntete(); remplir();
    if (neuf) { [...volets.children].forEach(p => { p.scrollTop = 0; }); placer(); }
  }
  const remplir = () => [voirAnnee, voirBudgets, voirPatrimoine].forEach((voir, i) => volets.children[i].replaceChildren(...voir().flat().filter(Boolean)));
  function dessinerEntete() {
    const garde = entete.contains(document.activeElement) && document.activeElement.getAttribute('aria-label');
    [...onglets.children].forEach((b, i) => b.setAttribute('aria-selected', String(i === onglet)));
    [...volets.children].forEach((p, i) => { p.inert = i !== onglet; });
    const fleche = (nom, d, possible, action) => h('button', { className: 'rond', 'aria-label': nom, disabled: !possible, onclick() { action(); dessinerEntete(); remplir(); } }, icone(d));
    const titre = (texte, dessous) => h('div', { className: 'titre' }, h('h1', { 'aria-live': 'polite' }, texte), dessous);
    const statut = (futur, texte) => h('p', { className: `statut ${futur ? 'futur' : 'reel'}` }, texte);
    if (onglet === 0) {
      const fin = C.decaler(annee, 11), va = n => () => { annee = C.decaler(annee, n); choisi = null; };
      entete.replaceChildren(fleche('Année précédente', GAUCHE, a.moisPossible(C.decaler(annee, -12)), va(-12)), titre(annee.slice(0, 4), statut(annee > a.courant, annee > a.courant ? 'Prévisionnel' : fin < a.courant ? 'Année terminée' : 'Janvier à décembre · en cours')), fleche('Année suivante', DROITE, a.moisPossible(C.decaler(annee, 23)), va(12)));
    } else if (onglet === 1) {
      const m = a.mois, va = n => () => { a.mois = C.decaler(m, n); };
      entete.replaceChildren(fleche('Mois précédent', GAUCHE, a.moisPossible(C.decaler(m, -1)), va(-1)), titre(C.nomMois(m), statut(a.prevu(m), a.prevu(m) ? 'Prévisionnel' : m === a.courant ? 'Réel · en cours' : 'Réel')), fleche('Mois suivant', DROITE, a.moisPossible(C.decaler(m, 1)), va(1)));
    } else entete.replaceChildren(titre(a.commun ? 'Solde commun' : 'Patrimoine', statut(false, 'Un relevé par mois')));
    if (garde) entete.querySelector(`[aria-label="${garde}"]`)?.focus();
  }

  /* ---------- Année ---------- */
  function voirAnnee() {
    const b = C.bilanAnnee(a.data, annee, a.courant), futur = b.mois.some(m => m.prevu), entame = b.mois.some(m => !m.prevu);
    // Année passée : on ouvre sur son dernier mois rempli.
    choisi ??= b.mois.some(m => m.mois === a.courant) ? a.courant : annee > a.courant ? annee : (b.mois.findLast(m => !m.vide) || b.mois[11]).mois;
    const max = echelle(Math.max(...b.mois.map(m => Math.max(m.revenus, m.depenses)), 1)), haut = c => `height:${c > 0 ? Math.max(1, c * 100 / max) : 0}%`;
    const c = b.mois.find(m => m.mois === choisi) || b.mois[0], budget = Object.fromEntries(a.cats().map(x => [x.id, x.budget]));
    const parts = Object.entries(b.categories).filter(([, v]) => v).sort((x, y) => y[1] - x[1]), noms = Object.fromEntries(a.cats().map(x => [x.id, x.nom]));
    const depassements = id => b.mois.filter(m => !m.prevu && budget[id] != null && (m.categories[id] || 0) > budget[id]).length;
    return [
      h('div', { className: `hero ${futur ? 'futur' : b.bilan < 0 ? 'rouge' : 'vert'}` },
        h('p', { className: 'sur' }, futur ? "Bilan net prévu sur l'année" : "Bilan net de l'année"), h('p', { className: 'grand' }, C.euros(b.bilan)),
        futur && entame && h('div', { className: 'reports' }, h('p', {}, h('span', {}, 'Réel à ce jour'), h('b', {}, C.euros(b.reel.bilan))), h('p', {}, h('span', {}, 'Mois à venir, prévus'), h('b', {}, C.euros(b.prevu.bilan))))),
      h('div', { className: 'tuiles' }, tuile('entre', 'M7 17L17 7M9 7h8v8', 'Revenus', b.revenus), tuile('sort', 'M17 7L7 17M7 9v8h8', 'Dépenses', b.depenses)),
      section('Mois par mois', null, h('div', { className: 'carte' },
        h('div', { className: 'lu', 'aria-live': 'polite' }, h('b', {}, C.nomMois(c.mois)), h('button', { className: 'lien', onclick: () => a.voirMois(c.mois) }, 'Ouvrir'),
          c.vide ? h('span', {}, 'Rien de saisi') : [h('span', {}, `Revenus${c.prevu ? ' prévus' : ''}`), h('b', { className: 'montant' }, C.euros(c.revenus)), h('span', {}, `Dépenses${c.prevu ? ' prévues' : ''}`), h('b', { className: 'montant' }, C.euros(c.depenses)), h('span', {}, 'Bilan net'), h('b', { className: `montant ${c.bilan < 0 ? 'neg' : 'pos'}` }, C.euros(c.bilan))]),
        h('div', { className: 'barres' }, [1, .5].map(p => h('span', { style: `top:${(1 - p) * 100}%` }, C.euros(max * p).replace(/,00/, ''))),
          b.mois.map(m => h('button', { 'aria-label': `${C.nomMois(m.mois)}${m.prevu ? ', prévu' : ''} : revenus ${C.euros(m.revenus)}, dépenses ${C.euros(m.depenses)}`, 'aria-pressed': String(m.mois === c.mois), onclick() { choisi = m.mois; remplir(); volets.children[0].querySelector('.barres [aria-pressed=true]').focus({ preventScroll: true }); } },
            h('i', { className: `r${m.prevu ? ' p' : ''}`, style: haut(m.revenus) }), h('i', { className: `d${m.prevu ? ' p' : ''}`, style: haut(m.depenses) })))),
        h('div', { className: 'mois12', 'aria-hidden': 'true' }, b.mois.map(m => h('span', { className: m.mois === c.mois ? 'ici' : '' }, court(m.mois)[0].toUpperCase()))),
        h('p', { className: 'legende' }, h('span', {}, h('i', { className: 'r' }), 'Revenus'), h('span', {}, h('i', { className: 'd' }), 'Dépenses'), futur && h('span', {}, h('i', { className: 'p' }), 'Prévu')),
        h('details', {}, h('summary', {}, 'Voir le tableau'), h('table', { className: 'tableau' }, h('thead', {}, h('tr', {}, ['Mois', 'Revenus', 'Dépenses', 'Bilan'].map(t => h('th', { scope: 'col' }, t)))),
          h('tbody', {}, b.mois.map(m => h('tr', { className: m.prevu ? 'futurs' : '' }, h('td', {}, court(m.mois) + (m.prevu ? '*' : '')), m.vide ? h('td', { colSpan: 3 }, 'vide') : [C.euros(m.revenus), C.euros(m.depenses), C.euros(m.bilan)].map(t => h('td', {}, t)))),
            h('tr', { className: 'total' }, h('td', {}, 'Total'), [b.revenus, b.depenses, b.bilan].map(t => h('td', {}, C.euros(t)))))), futur && h('p', { className: 'aide' }, '* mois prévu')))),
      b.sources.length > 0 && section('Revenus par source', b.revenus, h('ul', { className: 'liste simple' }, b.sources.map(s => h('li', { className: 'sommes' }, h('span', {}, s.nom), h('b', {}, C.euros(s.montant)))))),
      parts.length > 0 && section('Dépenses par catégorie', b.depenses, h('ul', { className: 'liste' }, parts.map(([id, v]) => {
        const n = depassements(id);
        return h('li', {}, h('button', { className: 'ligne', onclick: () => feuilleCategorie(id, annee) }, pastille({ type: 'D', categorie: id }), h('span', {}, noms[id] || (id ? id : C.SANS_CATEGORIE), h('small', { className: n ? 'neg' : '' }, n ? `Budget dépassé ${n} mois` : `${v * 100 < b.depenses ? 'moins de 1' : Math.round(v * 100 / b.depenses)} % des dépenses`)), h('span', { className: 'montant' }, C.euros(v))));
      }))),
      h('p', { className: 'aide' }, "Le report du mois d'avant n'est jamais compté ici. Tes anciennes lignes « Reste » le sont, comme dans ton Dashboard."),
    ];
  }
  // Un maximum rond, pour que le trait du milieu le soit aussi.
  function echelle(c) { const p = 10 ** Math.floor(Math.log10(c)); return [1, 2, 3, 4, 5, 6, 8, 10].map(n => n * p).find(n => n >= c); }
  const tuile = (cote, d, nom, v) => h('p', { className: `tuile ${cote}` }, icone(d), h('span', {}, nom), h('b', {}, C.euros(v)));
  const section = (titre, total, ...reste) => h('section', {}, h('h2', {}, titre, total != null && h('span', {}, C.euros(total))), ...reste);

  /* ---------- Budgets ---------- */
  function voirBudgets() {
    const m = a.mois, futur = a.prevu(m), l = C.budgetsMois(a.data, m, a.cats()), suivis = l.filter(b => b.budget != null), autres = l.filter(b => b.budget == null && b.depense);
    const budget = suivis.reduce((s, b) => s + b.budget, 0), depense = suivis.reduce((s, b) => s + b.depense, 0), reste = budget - depense, trop = suivis.filter(b => b.depasse);
    if (!suivis.length) return [h('div', { className: 'carte' }, h('p', {}, a.commun ? "Vous n'avez pas encore de budget commun." : "Tu n'as pas encore de budget."), h('button', { className: 'principal', onclick: feuilleCategories }, a.commun ? 'Fixer nos budgets' : 'Fixer mes budgets')), autres.length > 0 && listeAutres(autres, m)];
    return [
      h('div', { className: `hero ${futur ? 'futur' : reste < 0 ? 'rouge' : 'vert'}` },
        h('p', { className: 'sur' }, reste < 0 ? 'Dépassement des budgets' : futur ? 'Restera dans les budgets' : 'Reste dans les budgets'), h('p', { className: 'grand' }, C.euros(Math.abs(reste))),
        h('div', { className: 'jauge', 'aria-hidden': 'true' }, h('i', { style: `width:${budget ? Math.min(100, depense * 100 / budget) : 100}%` })), h('p', { className: 'sous' }, `${C.euros(depense)} sur ${C.euros(budget)}`)),
      trop.length > 0 && h('div', { className: 'alerte', role: 'note' }, icone(ALERTE), h('span', {}, texteAlerte(trop, futur), h('small', {}, trop.map(b => `${b.nom} ${signe(-b.reste)}`).join(' · ')))),
      section('Par catégorie', null, h('ul', { className: 'liste' }, suivis.map(b => h('li', {}, h('button', { className: 'ligne', onclick: () => feuilleCategorie(b.id, C.debutAnnee(m), m) }, pastille({ type: 'D', categorie: b.id }),
        h('span', {}, b.nom, h('i', { className: `piste${b.depasse ? ' trop' : ''}` }, h('i', { style: `width:${b.budget ? Math.min(100, b.depense * 100 / b.budget) : b.depense ? 100 : 0}%` })), h('small', {}, `${C.euros(b.depense)} sur ${C.euros(b.budget)}`)),
        h('span', { className: `montant etatb${b.depasse ? ' neg' : ''}` }, C.euros(Math.abs(b.reste)), h('small', { className: b.depasse ? 'neg' : '' }, b.depasse ? 'dépassé' : 'reste'))))))),
      autres.length > 0 && listeAutres(autres, m),
      h('button', { className: 'second', onclick: feuilleCategories }, 'Modifier les budgets'),
    ];
  }
  const texteAlerte = (trop, futur) => `${trop.length} budget${trop.length > 1 ? 's' : ''} ${futur ? 'serai' + (trop.length > 1 ? 'ent' : 't') + ' ' : ''}dépassé${trop.length > 1 ? 's' : ''}`;
  const listeAutres = (l, m) => section('Sans budget', null, h('ul', { className: 'liste' }, l.map(b => h('li', {}, h('button', { className: 'ligne', onclick: () => feuilleCategorie(b.id, C.debutAnnee(m), m) }, pastille({ type: 'D', categorie: b.id }), h('span', {}, b.nom), h('span', { className: 'montant' }, C.euros(b.depense)))))));
  // Rappel affiché dans l'écran du mois.
  function alerte(m) {
    const trop = C.budgetsMois(a.data, m, a.cats()).filter(b => b.depasse);
    return trop.length > 0 && h('button', { className: 'alerte', onclick() { a.mois = m; onglet = 1; a.aller('bilans'); } }, icone(ALERTE), h('span', {}, texteAlerte(trop, a.prevu(m)), h('small', {}, trop.map(b => b.nom).join(', '))), icone(DROITE));
  }
  // Une catégorie sur les 12 mois, face à son budget, puis ses lignes du mois regardé.
  function feuilleCategorie(id, debut, m) {
    const cat = a.cats().find(c => c.id === id), budget = cat?.budget ?? null, l = Array.from({ length: 12 }, (_, i) => C.decaler(debut, i)).map(x => ({ mois: x, v: C.totauxMois(a.data, x).categories[id] || 0 }));
    const max = Math.max(budget || 0, ...l.map(x => x.v), 1), total = l.reduce((s, x) => s + x.v, 0);
    const du = m && C.detailMois(a.data, m), ici = du ? [...du.fixes.filter(f => f.type === 'D' && (f.categorie || '') === id && !f.vide).map(f => a.ligneFixe(f, m)), ...du.transactions.filter(x => x.type === 'D' && (x.categorie || '') === id).map(x => a.ligneTransaction(x))] : [];
    a.ouvrirFeuille(cat?.nom || (id ? id : C.SANS_CATEGORIE), [
      h('p', { className: 'aide' }, `De ${bas(debut)} à ${bas(C.decaler(debut, 11))} : ${C.euros(total)}. ${budget == null ? 'Pas de budget.' : `Budget : ${C.euros(budget)} par mois, marqué par le trait.`}`),
      h('div', { className: 'carte' }, l.map(x => { const trop = budget != null && x.v > budget; return h('div', { className: `mensuel${a.prevu(x.mois) ? ' prevue' : ''}` }, h('span', {}, court(x.mois) + (a.prevu(x.mois) ? '*' : '')), h('div', { className: `piste${trop ? ' trop' : ''}` }, h('i', { style: `width:${x.v * 100 / max}%` }), budget > 0 && h('u', { style: `left:calc(${budget * 100 / max}% - 1px)` })), h('b', { className: trop ? 'neg' : '' }, trop ? '⚠\ufe0e ' : '', C.euros(x.v))); })),
      l.some(x => a.prevu(x.mois)) && h('p', { className: 'aide' }, '* mois prévu'),
      ici.length > 0 && h('section', {}, h('h2', {}, C.nomMois(m)), h('ul', { className: 'liste' }, ici))],
    [h('button', { type: 'button', className: 'principal', onclick: a.fermer }, 'Fermer')]);
  }

  /* ---------- Catégories et budgets ---------- */
  function feuilleCategories() {
    const l = a.cats().map(c => ({ ...c })), zone = h('div', {});
    const rang = c => {
      const nom = h('input', { value: c.nom, 'aria-label': 'Nom de la catégorie', autocomplete: 'off', oninput() { c.nom = this.value; } });
      const budget = h('input', { className: 'budget', inputMode: 'decimal', autocomplete: 'off', placeholder: 'aucun', 'aria-label': `Budget par mois, ${c.nom || 'nouvelle catégorie'}`, value: c.texte ?? C.pourSaisie(c.budget), oninput() { c.texte = this.value; } });
      c.champs = { nom, budget };
      const utilisee = c.id && C.categorieUtilisee(a.data, c.id);
      return h('div', { className: 'rang' }, nom, budget, h('button', { type: 'button', className: `carre${utilisee ? ' creuse' : ''}`, disabled: !!utilisee, 'aria-label': `Supprimer ${c.nom || 'cette catégorie'}`, onclick() { l.splice(l.indexOf(c), 1); dessiner(); } }, icone(CROIX)));
    };
    const dessiner = () => zone.replaceChildren(...l.map(rang));
    dessiner();
    a.ouvrirFeuille('Catégories et budgets', [h('p', { className: 'aide' }, "Budget par mois, en euros. Il s'applique à tous les mois, passés compris. Laisse vide pour ne pas en fixer."), zone,
      h('button', { type: 'button', className: 'second', onclick() { l.push({ nom: '', budget: null }); dessiner(); l.at(-1).champs.nom.focus(); } }, 'Ajouter une catégorie'),
      h('p', { className: 'aide' }, "La croix n'apparaît que si aucune ligne n'utilise la catégorie. Sinon, tu peux la renommer.")],
    [a.erreur(), h('button', { className: 'principal' }, 'Enregistrer')], () => {
      const liste = [], vus = new Set();
      for (const c of l) {
        const nom = c.nom.trim(), texte = (c.texte ?? C.pourSaisie(c.budget)).trim(), budget = texte ? C.lireMontant(texte) : null;
        if (!nom && !c.id && !texte) continue;
        if (!nom) return a.refuser('Il manque un nom.', c.champs.nom);
        if (vus.has(C.normaliser(nom))) return a.refuser(`« ${nom} » existe deux fois.`, c.champs.nom);
        if (texte && budget === null) return a.refuser(`Budget illisible pour « ${nom} ». Écris par exemple 60.`, c.champs.budget);
        vus.add(C.normaliser(nom));
        liste.push({ id: c.id || C.nouvelId(nom, [...l.map(x => x.id).filter(Boolean), ...liste.map(x => x.id)]), nom, budget });
      }
      if (!liste.length) return a.refuser('Garde au moins une catégorie.');
      a.fermer(); a.ecrire([{ doc: ['reglages', 'categories'], valeur: { liste } }], 'Catégories et budgets enregistrés.');
    });
  }

  /* ---------- Patrimoine ---------- */
  const comptes = () => a.data.reglages.patrimoine?.comptes || (a.commun ? C.COMPTES_COMMUN : C.COMPTES);
  function voirPatrimoine() {
    const p = C.patrimoine(a.data), d = p.at(-1), rempli = p.some(x => x.mois === a.courant), parMois = Object.fromEntries(p.map(x => [x.mois, x]));
    const remplirCourant = h('button', { className: rempli ? 'second' : 'principal', onclick: () => feuilleSoldes(a.courant) }, `${rempli ? 'Modifier' : 'Remplir'} ${bas(a.courant)}`);
    const premier = [p[0]?.mois || a.courant, C.decaler(a.courant, -5)].sort()[0], mois = [];
    for (let m = a.courant; m >= premier && mois.length < 36; m = C.decaler(m, -1)) mois.push(m);
    const avant = p.at(-2), evolution = x => x.comparable ? h('small', { className: x.evolution < 0 ? 'neg' : 'pos' }, `${signe(x.evolution)} depuis ${bas(x.avant)}`) : h('small', {}, x.avant ? `Pas les mêmes comptes qu'en ${bas(x.avant)}` : 'Premier relevé');
    return [
      d ? h('div', { className: 'hero vert' }, h('p', { className: 'sur' }, `Total en ${bas(d.mois)}`), h('p', { className: 'grand' }, C.euros(d.total)),
        h('p', { className: 'sous' }, d.comparable ? `${signe(d.evolution)} depuis ${bas(d.avant)}` : d.avant ? `Pas les mêmes comptes qu'en ${bas(d.avant)} : évolution non calculée` : 'Premier relevé'))
        : h('div', { className: 'carte' }, h('p', {}, 'Note le solde de chaque compte une fois par mois pour suivre ton total.')),
      remplirCourant,
      p.length > 1 && courbe(p),
      d && section('Par compte', null, h('ul', { className: 'liste simple' }, comptes().filter(c => d.soldes[c.id] != null || !c.masque).map(c => {
        const v = d.soldes[c.id], ecart = v != null && avant?.soldes[c.id] != null ? v - avant.soldes[c.id] : null;
        return h('li', { className: 'sommes' }, h('span', {}, c.nom, ecart != null && h('small', { className: ecart < 0 ? 'neg' : ecart ? 'pos' : '' }, ` ${signe(ecart)}`)), v == null ? h('span', { className: 'vide-solde' }, 'vide') : h('b', { className: v < 0 ? 'neg' : '' }, C.euros(v)));
      }))),
      section('Mois par mois', null, h('ul', { className: 'liste simple' }, mois.map(m => { const x = parMois[m]; return h('li', {}, h('button', { className: 'ligne', onclick: () => feuilleSoldes(m) }, h('span', {}, C.nomMois(m), x && evolution(x)), x ? h('span', { className: 'montant' }, C.euros(x.total)) : h('span', { className: 'montant vide-solde' }, 'à remplir'))); }))),
      h('button', { className: 'second', onclick: feuilleComptes }, 'Modifier les comptes'),
    ];
  }
  // Trait plein entre deux mois qui se suivent, pointillé quand un mois est resté vide.
  function courbe(tous) {
    const fin = tous.at(-1).mois, p = tous.filter(x => x.mois > C.decaler(fin, -12)), n = m => Number(m.slice(0, 4)) * 12 + Number(m.slice(5));
    if (p.length < 2) return false;
    const x0 = n(p[0].mois), dx = n(fin) - x0, v = p.map(x => x.total), bas0 = Math.min(...v), haut = Math.max(...v), y = t => (haut === bas0 ? 50 : 100 - (t - bas0) * 100 / (haut - bas0)), x = m => (n(m) - x0) * 100 / dx;
    const t = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); t.setAttribute('viewBox', '0 0 100 100'); t.setAttribute('preserveAspectRatio', 'none'); t.setAttribute('aria-hidden', 'true');
    p.slice(1).forEach((b, i) => { const s = document.createElementNS(t.namespaceURI, 'path'); s.setAttribute('d', `M${x(p[i].mois)} ${y(p[i].total)}L${x(b.mois)} ${y(b.total)}`); if (n(b.mois) - n(p[i].mois) > 1) s.setAttribute('class', 'trou'); t.append(s); });
    const nommes = new Set([p.at(-1), p[v.indexOf(haut)], p[v.indexOf(bas0)]].map(q => q.mois));
    // Deux montants trop proches se recouvriraient : le dernier gagne.
    const places = []; for (const q of [...p].reverse()) if (nommes.has(q.mois) && places.every(k => Math.abs(x(k) - x(q.mois)) > 32)) places.push(q.mois);
    const saute = Math.ceil(p.length / 6);
    return section('Évolution', null, h('div', { className: 'carte' }, h('div', { className: 'courbe' }, t, p.map((q, i) => h('button', { style: `left:${x(q.mois)}%;top:${y(q.total)}%`, 'aria-label': `${C.nomMois(q.mois)} : ${C.euros(q.total)}`, onclick: () => feuilleSoldes(q.mois) }, h('i', {}), places.includes(q.mois) && h('span', {}, C.euros(q.total)))),
      p.map((q, i) => (p.length - 1 - i) % saute === 0 && h('em', { style: `left:${x(q.mois)}%` }, court(q.mois)))), h('div', { className: 'basc' }),
      h('p', { className: 'aide' }, "L'échelle ne part pas de 0 €. Pointillé : au moins un mois non rempli entre les deux.")));
  }
  function feuilleSoldes(m) {
    const p = C.patrimoine(a.data), actuel = a.data.soldes[m] || {}, avant = p.filter(x => x.mois < m).at(-1), l = comptes().filter(c => !c.masque || actuel[c.id] != null);
    const champs = l.map(c => {
      const v = actuel[c.id], id = `solde-${c.id}`, champ = h('input', { id, className: 'solde', inputMode: 'decimal', autocomplete: 'off', placeholder: 'vide', value: v == null ? '' : C.pourSaisie(Math.abs(v)) });
      let moins = v < 0;
      const bouton = h('button', { type: 'button', className: 'carre', onclick() { moins = !moins; dire(); } }), dire = () => { bouton.textContent = moins ? '−' : '+'; bouton.setAttribute('aria-label', `${c.nom} : solde ${moins ? 'négatif' : 'positif'}, changer`); };
      dire();
      return { c, champ, lire: () => { const t = champ.value.trim(); if (!t) return undefined; const neg = moins !== /^[-−]/.test(t), n = C.lireMontant(t.replace(/^[-−]/, '')); return n === null ? null : neg ? 0 - n : n; },
        rang: h('div', { className: 'rang' }, h('label', { htmlFor: id }, c.nom, avant?.soldes[c.id] != null && h('small', {}, `${bas(avant.mois)} : ${C.euros(avant.soldes[c.id])}`)), bouton, champ) };
    });
    a.ouvrirFeuille('Soldes ' + de(m), [h('p', { className: 'aide' }, 'Laisse vide un compte que tu ne connais pas : il ne sera pas compté comme 0 €.'), champs.map(c => c.rang)],
      [a.erreur(), h('button', { className: 'principal' }, 'Enregistrer')], () => {
        const valeur = {};
        for (const c of champs) { const v = c.lire(); if (v === null) return a.refuser(`Solde illisible pour « ${c.c.nom} ». Écris par exemple 1250,30.`, c.champ); if (v !== undefined) valeur[c.c.id] = v; }
        // Un solde d'un compte retiré depuis reste enregistré.
        for (const [id, v] of Object.entries(actuel)) if (!l.some(c => c.id === id)) valeur[id] = v;
        a.fermer();
        const vide = !Object.keys(valeur).length;
        if (vide && !a.data.soldes[m]) return;
        a.ecrire([{ doc: ['soldes', m], valeur: vide ? null : valeur }], vide ? `Soldes ${de(m)} effacés.` : `Soldes ${de(m)} enregistrés.`);
      });
  }
  function feuilleComptes() {
    const l = comptes().map(c => ({ ...c })), zone = h('div', {}), rempli = id => Object.values(a.data.soldes).some(s => s[id] != null);
    const dessiner = () => zone.replaceChildren(...l.map(c => {
      c.champ = h('input', { value: c.nom, 'aria-label': 'Nom du compte', autocomplete: 'off', oninput() { c.nom = this.value; } });
      return h('div', { className: 'rang' }, c.champ, c.id && rempli(c.id) ? h('label', { className: 'bascule masquer' }, h('input', { type: 'checkbox', checked: !!c.masque, onchange() { c.masque = this.checked; } }), 'Fermé')
        : h('button', { type: 'button', className: 'carre', 'aria-label': `Supprimer ${c.nom || 'ce compte'}`, onclick() { l.splice(l.indexOf(c), 1); dessiner(); } }, icone(CROIX)));
    }));
    dessiner();
    a.ouvrirFeuille(a.commun ? 'Comptes communs' : 'Comptes du patrimoine', [h('p', { className: 'aide' }, 'Juste un nom, jamais de numéro de compte. Un compte « Fermé » garde ses anciens soldes mais n’est plus demandé.'), zone,
      h('button', { type: 'button', className: 'second', onclick() { l.push({ nom: '' }); dessiner(); l.at(-1).champ.focus(); } }, 'Ajouter un compte')],
    [a.erreur(), h('button', { className: 'principal' }, 'Enregistrer')], () => {
      const liste = [], vus = new Set();
      for (const c of l) {
        const nom = c.nom.trim();
        if (!nom && !c.id) continue;
        if (!nom) return a.refuser('Il manque un nom.', c.champ);
        if (vus.has(C.normaliser(nom))) return a.refuser(`« ${nom} » existe deux fois.`, c.champ);
        vus.add(C.normaliser(nom));
        liste.push({ id: c.id || C.nouvelId(nom, [...l.map(x => x.id).filter(Boolean), ...liste.map(x => x.id)]), nom, ...(c.masque ? { masque: true } : {}) });
      }
      if (!liste.length) return a.refuser('Garde au moins un compte.');
      a.fermer(); a.ecrire([{ doc: ['reglages', 'patrimoine'], valeur: { comptes: liste } }], 'Comptes enregistrés.');
    });
  }
  return { afficher, alerte, feuilleCategories, feuilleComptes };
}

// De quoi construire la page.
// Le texte est toujours posé comme du texte, jamais comme du HTML.
export function h(tag, props = {}, ...enfants) {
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
export const icone = d => { const t = document.createElement('template'); t.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`; return t.content.firstChild; };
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
  loyer: ['#3a52b4', 'M4 11l8-7 8 7v9H4zM10 20v-6h4v6'],
  'energie-internet': ['#b46a00', 'M13 3L5 14h6l-1 7 8-11h-6z'],
  maison: ['#0c829c', 'M5 12h14v5H5zM7 12V8a3 3 0 0 1 3-3h4a3 3 0 0 1 3 3v4M7 17v2M17 17v2'],
  chat: ['#99467a', 'M5 20V6l4 3h6l4-3v14zM9 14v.01M15 14v.01M12 17v.01'],
  revenu: ['#0b8457', 'M12 5v14M6 13l6 6 6-6'],
};
// Une catégorie ajoutée par la personne reçoit toujours la même couleur, tirée de son nom.
const LIBRES = ['#5b7a1f', '#8a5a2b', '#4a6fa5', '#99467a', '#2b7f78', '#6d5bb0'];
const styleDe = id => {
  if (STYLES[id]) return [`var(--cat-${id || 'epargne'},${STYLES[id][0]})`, STYLES[id][1]];
  const n = [...id].reduce((s, c) => s + c.charCodeAt(0), 0) % LIBRES.length;
  return [`var(--libre-${n},${LIBRES[n]})`, 'M12 4l8 8-8 8-8-8z'];
};
export const point = id => h('i', { className: 'point', style: `--c:${styleDe(id)[0]}` });
export const pastille = x => { const [c, d] = styleDe(x.type === 'R' ? 'revenu' : x.categorie || ''); return h('i', { className: 'pastille', style: `--c:${c}` }, icone(d)); };
export const CROIX = 'M6 6l12 12M18 6L6 18', PLUS = 'M12 5v14M5 12h14';

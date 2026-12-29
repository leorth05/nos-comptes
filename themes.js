// Les couleurs au choix. Les valeurs sont dans style.css ; « fonds » sert à la barre du haut du téléphone (clair, sombre).
export const THEMES = [
  { id: 'vert', nom: 'Vert et rouge', aide: 'Revenus en vert, dépenses en rouge', apercu: ['#0b8054', '#08754c', '#c5281f', '#345fdd'], fonds: ['#f1f2f6', '#0a0b0e'] },
  { id: 'violet', nom: 'Violet, rose et turquoise', aide: 'Tons pastel. Revenus en rose, dépenses en turquoise', apercu: ['#cfc6ff', '#ffbcd0', '#9ce8e3', '#5a4ad1'], fonds: ['#f6f4fd', '#0e0c16'] },
];
export const themeDe = reglages => THEMES.find(t => t.id === reglages?.apparence?.theme) || THEMES[0];
// Sans argument : le dernier thème vu sur ce téléphone, pour que l'écran d'ouverture ait déjà les bonnes couleurs.
export function appliquerTheme(t) {
  try { if (t) localStorage.setItem('theme', t.id); else t = THEMES.find(x => x.id === localStorage.getItem('theme')); } catch { /* stockage refusé */ }
  t ||= THEMES[0];
  document.documentElement.dataset.couleurs = t.id;
  document.querySelectorAll('meta[name=theme-color]').forEach((m, i) => { m.content = t.fonds[i]; });
}

// Les couleurs au choix. Les valeurs sont dans style.css ; « fonds » sert à la barre du haut du téléphone (clair, sombre).
export const THEMES = [
  { id: 'vert', nom: 'Vert et rouge', aide: 'Revenus en vert, dépenses en rouge', apercu: ['#0b8054', '#08754c', '#c5281f', '#345fdd'], fonds: ['#f1f2f6', '#0a0b0e'] },
  { id: 'violet', nom: 'Violet, rose et turquoise', aide: 'Tons pastel. Revenus en rose, dépenses en turquoise', apercu: ['#cfc6ff', '#ffbcd0', '#9ce8e3', '#5a4ad1'], fonds: ['#f6f4fd', '#0e0c16'] },
];
export const themeDe = reglages => THEMES.find(t => t.id === reglages?.apparence?.theme) || THEMES[0];
const lire = k => { try { return localStorage.getItem(k); } catch { return null; } };
const garder = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* stockage refusé */ } };
const nuit = matchMedia('(prefers-color-scheme: dark)');
export const modeChoisi = () => lire('mode'); // 'clair', 'sombre' ou null = comme le téléphone
export const estSombre = () => (modeChoisi() ? modeChoisi() === 'sombre' : nuit.matches);
function peindre() {
  const r = document.documentElement, t = THEMES.find(x => x.id === r.dataset.couleurs) || THEMES[0];
  r.dataset.mode = estSombre() ? 'sombre' : 'clair';
  document.querySelectorAll('meta[name=theme-color]').forEach(m => { m.content = t.fonds[estSombre() ? 1 : 0]; });
}
export function choisirMode(mode) { garder('mode', mode); peindre(); }
nuit.addEventListener('change', peindre);
// Les couleurs viennent du compte ; la copie locale sert à l'écran d'ouverture.
export function appliquerTheme(t) {
  if (t) { garder('theme', t.id); document.documentElement.dataset.couleurs = t.id; }
  peindre();
}

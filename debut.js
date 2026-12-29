// Chargé avant la page, pour qu'elle s'ouvre tout de suite dans les bonnes couleurs. Le reste est dans themes.js.
(() => {
  let mode, couleurs;
  try { mode = localStorage.getItem('mode'); couleurs = localStorage.getItem('theme'); } catch { /* stockage refusé */ }
  document.documentElement.dataset.mode = mode || (matchMedia('(prefers-color-scheme: dark)').matches ? 'sombre' : 'clair');
  document.documentElement.dataset.couleurs = couleurs || 'vert';
})();

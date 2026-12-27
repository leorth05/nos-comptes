// Lire et écrire un fichier Excel (.xlsx) sur l'appareil. Rien n'est envoyé sur Internet.
import { unzipSync, zipSync, strToU8, strFromU8 } from './vendor/fflate.js';

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const texte = s => s.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (t, e) => e[0] === '#' ? String.fromCodePoint(/x/i.test(e[1]) ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : ENT[e] ?? t);
const att = (s, n) => { const m = s.match(new RegExp(`(?:^|\\s)${n}="([^"]*)"`)); return m && texte(m[1]); };
const contenu = s => [...s.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '').matchAll(/<t\b[^>]*?(?:\/>|>([\s\S]*?)<\/t>)/g)].map(m => texte(m[1] || '')).join('');

// Donne { 'Nom de l'onglet': { B2: { v, f } } }
export function lireXlsx(octets) {
  let z;
  try { z = unzipSync(octets, { filter: f => /\.(xml|rels)$/.test(f.name) && f.originalSize < 3e7 }); } catch { throw new Error("Ce fichier n'est pas un classeur Excel (.xlsx)."); }
  const lire = n => (z[n] ? strFromU8(z[n]) : '');
  if (!z['xl/workbook.xml']) throw new Error("Ce fichier n'est pas un classeur Excel (.xlsx).");
  const partagees = [...lire('xl/sharedStrings.xml').matchAll(/<si\b[^>]*?(?:\/>|>([\s\S]*?)<\/si>)/g)].map(m => contenu(m[1] || ''));
  const cibles = Object.fromEntries([...lire('xl/_rels/workbook.xml.rels').matchAll(/<Relationship\b([^>]*)>/g)].map(m => [att(m[1], 'Id'), att(m[1], 'Target')]));
  const feuilles = {};
  for (const [, a] of lire('xl/workbook.xml').matchAll(/<sheet\b([^>]*)>/g)) {
    const cible = cibles[att(a, 'r:id')] || '', xml = lire(cible[0] === '/' ? cible.slice(1) : 'xl/' + cible), cellules = {};
    for (const [, ca, corps = ''] of xml.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const t = att(ca, 't'), brut = corps.match(/<v\b[^>]*>([\s\S]*?)<\/v>/)?.[1], f = corps.match(/<f\b[^>]*>([\s\S]*?)<\/f>/)?.[1];
      let v;
      if (t === 'inlineStr') v = contenu(corps);
      else if (brut !== undefined) v = t === 's' ? partagees[Number(brut)] : t === 'str' || t === 'e' ? texte(brut) : t === 'b' ? brut === '1' : Number(brut);
      if (v !== undefined && v !== '' || f) cellules[att(ca, 'r')] = { v, f: f && texte(f) };
    }
    feuilles[att(a, 'name')] = cellules;
  }
  return feuilles;
}

const ech = s => String(s).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const col = i => (i > 25 ? String.fromCharCode(64 + Math.floor(i / 26)) : '') + String.fromCharCode(65 + i % 26);
// Une case est un texte ou { c: centimes }.
export function ecrireXlsx(onglets) {
  const X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', NS = 'http://schemas.openxmlformats.org', f = {};
  const cent = c => `${c < 0 ? '-' : ''}${Math.floor(Math.abs(c) / 100)}.${String(Math.abs(c) % 100).padStart(2, '0')}`;
  onglets.forEach(({ lignes }, n) => {
    f[`xl/worksheets/sheet${n + 1}.xml`] = `${X}<worksheet xmlns="${NS}/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols><col min="1" max="1" width="26" customWidth="1"/><col min="2" max="20" width="16" customWidth="1"/></cols><sheetData>${lignes.map((l, r) => `<row r="${r + 1}">${l.map((v, i) => v == null || v === '' ? '' : v.c !== undefined ? `<c r="${col(i)}${r + 1}" s="1"><v>${cent(v.c)}</v></c>` : `<c r="${col(i)}${r + 1}" s="${r ? 0 : 2}" t="inlineStr"><is><t xml:space="preserve">${ech(v)}</t></is></c>`).join('')}</row>`).join('')}</sheetData></worksheet>`;
  });
  f['xl/workbook.xml'] = `${X}<workbook xmlns="${NS}/spreadsheetml/2006/main" xmlns:r="${NS}/officeDocument/2006/relationships"><sheets>${onglets.map((o, n) => `<sheet name="${ech(o.nom)}" sheetId="${n + 1}" r:id="r${n + 1}"/>`).join('')}</sheets></workbook>`;
  f['xl/_rels/workbook.xml.rels'] = `${X}<Relationships xmlns="${NS}/package/2006/relationships">${onglets.map((o, n) => `<Relationship Id="r${n + 1}" Type="${NS}/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${n + 1}.xml"/>`).join('')}<Relationship Id="s" Type="${NS}/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`;
  f['xl/styles.xml'] = `${X}<styleSheet xmlns="${NS}/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="#,##0.00&quot; €&quot;"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Arial"/></font><font><b/><sz val="11"/><name val="Arial"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="3"><xf xfId="0"/><xf numFmtId="164" xfId="0" applyNumberFormat="1"/><xf fontId="1" xfId="0" applyFont="1"/></cellXfs></styleSheet>`;
  f['_rels/.rels'] = `${X}<Relationships xmlns="${NS}/package/2006/relationships"><Relationship Id="r1" Type="${NS}/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`;
  f['[Content_Types].xml'] = `${X}<Types xmlns="${NS}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${onglets.map((o, n) => `<Override PartName="/xl/worksheets/sheet${n + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`;
  return zipSync(Object.fromEntries(Object.entries(f).map(([k, v]) => [k, strToU8(v)])));
}

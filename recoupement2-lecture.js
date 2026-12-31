/* =====================================================================
   Lecture en arrière-plan (Web Worker) des fichiers du deuxième recoupement.
   Un .xlsx de 200 000 lignes contient plusieurs centaines de Mo de XML : il est décompressé et lu au fil de l'eau,
   ligne par ligne, en ne gardant que les colonnes utiles. Rien n'est envoyé ni enregistré : tout reste dans ce navigateur.
   Messages reçus : { lire: File, id }, { retirer: id }, { deriver: true } — réponses : { id, avance }, { id, ok }, { id, erreur }, { of }
   ===================================================================== */
self.window = self;
importScripts("config.js" + self.location.search, "ref.js" + self.location.search, "xls.js" + self.location.search, "xlsx.js" + self.location.search);

const lus = new Map();                                    // id -> lignes utiles d'un YListOFFerm
const textes = new Map();                                 // une seule copie de chaque texte (codes, OF, situations…)
const unique = s => { let x = textes.get(s); if (x === undefined) { x = s.length > 12 ? s.split("").join("") : s; textes.set(x, x); } return x; };

// ---------- conteneur ZIP, sans charger le fichier entier ----------
async function ouvrirZip(file) {
  const lire = async (a, b) => new DataView(await file.slice(a, b).arrayBuffer());
  const deb = Math.max(0, file.size - 66000), fin = await lire(deb, file.size); let e = fin.byteLength - 22;
  while (e >= 0 && fin.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error("fichier Excel illisible ou incomplet");
  let n = fin.getUint16(e + 10, true), taille = fin.getUint32(e + 12, true), pos = fin.getUint32(e + 16, true);
  if ((pos === 0xFFFFFFFF || n === 0xFFFF) && e >= 20 && fin.getUint32(e - 20, true) === 0x07064b50) {       // ZIP64
    const p64 = Number(fin.getBigUint64(e - 12, true)), z = await lire(p64, p64 + 56);
    n = Number(z.getBigUint64(32, true)); taille = Number(z.getBigUint64(40, true)); pos = Number(z.getBigUint64(48, true));
  }
  const cd = await lire(pos, pos + taille), dec = new TextDecoder(), liste = new Map(); let p = 0;
  for (let i = 0; i < n; i++) {
    const methode = cd.getUint16(p + 10, true), nl = cd.getUint16(p + 28, true), xl = cd.getUint16(p + 30, true), cl = cd.getUint16(p + 32, true);
    let brut = cd.getUint32(p + 24, true), comp = cd.getUint32(p + 20, true), off = cd.getUint32(p + 42, true);
    const nom = dec.decode(new Uint8Array(cd.buffer, p + 46, nl));
    for (let q = p + 46 + nl; q + 4 <= p + 46 + nl + xl;) {
      const id = cd.getUint16(q, true), l = cd.getUint16(q + 2, true); let v = q + 4;
      if (id === 1) { if (brut === 0xFFFFFFFF) { brut = Number(cd.getBigUint64(v, true)); v += 8; } if (comp === 0xFFFFFFFF) { comp = Number(cd.getBigUint64(v, true)); v += 8; } if (off === 0xFFFFFFFF) off = Number(cd.getBigUint64(v, true)); }
      q += 4 + l;
    }
    liste.set(nom, { methode, comp, off }); p += 46 + nl + xl + cl;
  }
  // flux de texte d'un fichier du classeur, par morceaux ; suivi(part lue de 0 à 1)
  async function* morceaux(nom, suivi) {
    const f = liste.get(nom); if (!f) return;
    const h = await lire(f.off, f.off + 30), d = f.off + 30 + h.getUint16(26, true) + h.getUint16(28, true); let vus = 0;
    let s = file.slice(d, d + f.comp).stream().pipeThrough(new TransformStream({ transform(c, k) { vus += c.length; k.enqueue(c); } }));
    if (f.methode !== 0) s = s.pipeThrough(new DecompressionStream("deflate-raw"));
    const r = s.pipeThrough(new TextDecoderStream()).getReader();
    for (;;) { const { done, value } = await r.read(); if (done) return; if (suivi) suivi(vus / f.comp); yield value; }
  }
  return { morceaux, tout: async nom => { let t = ""; for await (const m of morceaux(nom)) t += m; return t; } };
}

// ---------- XML ----------
const decoder = s => s.indexOf("&") < 0 ? s : s.replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, c) => c[0] === "#" ? String.fromCodePoint(c[1] === "x" || c[1] === "X" ? parseInt(c.slice(2), 16) : +c.slice(1)) : ({ amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" }[c] ?? m));
const attribut = (a, nom) => { const m = a.match(new RegExp("(?:^|\\s)" + nom + '="([^"]*)"')); return m ? decoder(m[1]) : ""; };
// éléments <balise>…</balise> d'un flux, un par un, sans garder le document en mémoire
async function elements(flux, balise, faire) {
  let b = "", pre = null, O, F;
  for await (const m of flux) {
    b += m;
    if (pre === null) { const x = b.match(/<((?:\w+:)?)(?:worksheet|sst)[\s>]/); if (!x) continue; pre = x[1]; O = "<" + pre + balise; F = "</" + pre + balise + ">"; }
    let p = 0;
    for (;;) {
      const i = b.indexOf(O, p); if (i < 0) { p = Math.max(p, b.length - O.length); break; }
      const c = b.charCodeAt(i + O.length); if (Number.isNaN(c)) { p = i; break; }
      if (c !== 62 && c !== 32 && c !== 47 && c !== 10 && c !== 13 && c !== 9) { p = i + O.length; continue; }          // autre balise commençant pareil
      const g = b.indexOf(">", i); if (g < 0) { p = i; break; }
      if (b.charCodeAt(g - 1) === 47) { p = g + 1; continue; }                                                          // <row/> vide
      const j = b.indexOf(F, g); if (j < 0) { p = i; break; }
      faire(b.slice(i + O.length, g), b.slice(g + 1, j), pre); p = j + F.length;
    }
    b = b.slice(p);
  }
}
const texteDe = (x, pre) => { let t = ""; const re = new RegExp("<" + pre + "t(?:\\s[^>]*)?>([^<]*)</" + pre + "t>", "g"); let m; while ((m = re.exec(x))) t += m[1]; return decoder(t); };
function cellules(xml, pre, partages, garder) {
  const row = [], O = "<" + pre + "c", F = "</" + pre + "c>", V = "<" + pre + "v"; let p = 0, suivant = 0;
  for (;;) {
    const i = xml.indexOf(O, p); if (i < 0) break;
    const g = xml.indexOf(">", i), a = xml.slice(i + O.length, g); if (g < 0) break;
    const vide = xml.charCodeAt(g - 1) === 47, j = vide ? g : xml.indexOf(F, g); p = vide ? g + 1 : j + F.length;
    let ci = suivant; const r = a.indexOf(' r="');
    if (r >= 0) { ci = 0; for (let k = r + 4; ; k++) { const c = a.charCodeAt(k); if (c < 65 || c > 90) break; ci = ci * 26 + c - 64; } ci--; }
    suivant = ci + 1; if (vide || (garder && !garder.has(ci))) continue;
    const k = a.indexOf(' t="'), t = k < 0 ? "n" : a.slice(k + 4, a.indexOf('"', k + 4));
    if (t === "inlineStr") { row[ci] = texteDe(xml.slice(g + 1, j), pre).trim(); continue; }
    const v0 = xml.indexOf(V, g); if (v0 < 0 || v0 > j) continue;
    const v1 = xml.indexOf(">", v0) + 1, v = xml.slice(v1, xml.indexOf("<", v1));
    if (t === "s") row[ci] = partages[+v] ?? ""; else if (t === "str" || t === "e") row[ci] = decoder(v).trim(); else if (t === "b") row[ci] = v === "1" ? "VRAI" : "FAUX"; else { const n = Number(v); row[ci] = isNaN(n) ? v : n; }
  }
  for (let i = 0; i < row.length; i++) if (row[i] === undefined) row[i] = "";
  return row;
}

// ---------- en-têtes et type du fichier ----------
const plein = c => String(c ?? "").trim() !== "";
function ligneEntetes(rows) {
  const l = Math.max(1, ...rows.map(r => r.filter(plein).length));
  return rows.findIndex(r => { const c = r.filter(plein); return c.length >= Math.max(2, Math.ceil(l * 0.6)) && c.every(x => typeof x === "string"); });
}
function reconnaitre(headers, titre) {
  const H = headers.map(h => Ref.fold(h).replace(/\s+/g, " ")), a = t => H.some(h => h.includes(t));
  const type = a("flag suivi") && a("centre de charge") ? "ofencours" : a("ordre") && (a("n°op") || a("n° op") || a("operation")) && (a("qterest") || a("qte rest") || a("reste")) ? "charge" : "";
  if (!type) {                                            // prix : colonnes Site, Article et PMP (la dernière colonne PMP s'il y en a plusieurs)
    const c = H.reduce((k, h, i) => /^pmp/.test(h) ? i : k, -1), art = H.findIndex(h => /^(code )?article/.test(h)), site = H.findIndex(h => /^site/.test(h));
    if (c >= 0 && art >= 0) return { type: "pmp", map: Object.assign({ article: art, pmp: c }, site >= 0 ? { site } : {}), date: Ref.dateExtraction({ titre }), colonne: headers[c] };
    throw new Error("fichier non reconnu : ni YListOFFerm (Flag Suivi, Centre de charge), ni encours de charge (N° Ordre, N°Op, QtéRest), ni prix (Site, Article, PMP)");
  }
  const map = Ref.guessMapping(type, headers, null), manque = Ref.TYPES[type].fields.filter(f => f.req && map[f.k] === undefined).map(f => f.label);
  if (manque.length) throw new Error("colonnes introuvables : " + manque.join(", "));
  return { type, map, date: Ref.dateExtraction({ titre }) };
}
// Reçoit les lignes par paquets et ne garde que l'utile
function collecteur(infos, id) {
  const { type, map } = infos, res = { type, date: infos.date, lignes: 0, rejets: 0, motifs: {} };
  if (type === "ofencours") {
    const rows = [], sites = {}, situations = {}, F = Ref.TYPES.ofencours.fields.map(f => f.k), iS = F.indexOf("site"), iF = F.indexOf("situation");
    return { recevoir(paquet, src) {
      const b = Ref.buildRows("ofencours", { rows: paquet, src }, map, ""); res.lignes += paquet.length; res.rejets += b.rejets.length;
      for (const x of b.rejets) res.motifs[x.motif] = (res.motifs[x.motif] || 0) + 1;
      for (const r of b.rows) { for (let i = 0; i < r.length; i++) if (typeof r[i] === "string") r[i] = unique(r[i]); sites[r[iS]] = (sites[r[iS]] || 0) + 1; situations[r[iF]] = (situations[r[iF]] || 0) + 1; rows.push(r); }
    }, finir() { lus.set(id, rows); return Object.assign(res, { sites, situations }); } };
  }
  const ofs = new Map(), g = (r, k) => map[k] === undefined ? "" : r[map[k]];
  if (type === "pmp") {
    const prix = new Map(), sites = {}; let double = 0;
    const non = m => { res.rejets++; res.motifs[m] = (res.motifs[m] || 0) + 1; };
    return { recevoir(paquet) {
      res.lignes += paquet.length;
      for (const r of paquet) {
        const A = Ref.norm(g(r, "article")), S = Ref.norm(g(r, "site")), v = Ref.num(g(r, "pmp"));
        if (!A) { non("Article vide"); continue; } if (v === null) { non("PMP vide ou en erreur"); continue; }
        const k = A + "|" + S; if (prix.has(k) && Math.abs(prix.get(k) - v) > 1e-6) double++;
        prix.set(k, v); if (S) sites[S] = (sites[S] || 0) + 1;
      }
    }, finir() { return Object.assign(res, { prix: [...prix], sites, colonne: infos.colonne, double }); } };
  }
  return { recevoir(paquet) {
    res.lignes += paquet.length;
    for (const r of paquet) {
      const O = unique(Ref.norm(g(r, "of"))), op = Ref.num(g(r, "operation")), c = unique(String(g(r, "atelier") ?? "").trim());
      if (!O || op === null || !c) { res.rejets++; const m = !O ? "OF vide" : !c ? "Centre de charge vide" : "N° d'opération invalide"; res.motifs[m] = (res.motifs[m] || 0) + 1; continue; }
      if (!ofs.has(O)) ofs.set(O, [O, unique(Ref.norm(g(r, "article"))), unique(String(g(r, "situation") ?? "").trim()), []]);
      ofs.get(O)[3].push([op, c, Ref.num(g(r, "prevue")), Ref.num(g(r, "restante"))]);
    }
  }, finir() { return Object.assign(res, { ofs: [...ofs.values()] }); } };
}

async function lireXlsx(file, id, avance) {
  const z = await ouvrirZip(file), cible = {}, rel = await z.tout("xl/_rels/workbook.xml.rels"), wb = await z.tout("xl/workbook.xml");
  for (const m of rel.matchAll(/<(?:\w+:)?Relationship\s([^>]*)>/g)) { const t = attribut(m[1], "Target"); cible[attribut(m[1], "Id")] = t.startsWith("/") ? t.slice(1) : "xl/" + t.replace(/^\.\//, ""); }
  const feuilles = [...wb.matchAll(/<(?:\w+:)?sheet\s([^>]*)>/g)].map(m => cible[attribut(m[1], "\\w+:id")]).filter(x => x && /worksheets\//.test(x));
  if (!feuilles.length) throw new Error("aucune feuille trouvée dans le classeur");
  const partages = []; await elements(z.morceaux("xl/sharedStrings.xml"), "si", (a, x, pre) => partages.push(unique(texteDe(x, pre).trim())));
  let col = null, noms = null, n = 0; const TETE = 50, normH = h => Ref.fold(h).replace(/\s+/g, " ");
  for (const [k, f] of feuilles.entries()) {
    let tete = [], garder = null, recale = null, paquet = [], pret = false;
    const pousser = r => { if (!r.some(plein)) return; paquet.push(recale ? recale.map(j => j < 0 ? "" : r[j] ?? "") : r); n++; if (paquet.length >= 5000) { col.recevoir(paquet); paquet = []; } };
    const ouvrir = () => {
      pret = true; if (!tete.some(r => r.some(plein))) return;
      const h = ligneEntetes(tete);
      if (!col) {
        if (h < 0) throw new Error("ligne d'en-têtes introuvable");
        noms = tete[h].map(x => String(x ?? "").trim()); const infos = reconnaitre(noms, tete.slice(0, h).map(r => r.join(" ")).join(" ").replace(/\s+/g, " "));
        col = collecteur(infos, id); col.map = infos.map; garder = new Set(Object.values(infos.map)); tete.slice(h + 1).forEach(pousser);
      } else {
        const t = h >= 0 ? tete[h].map(normH) : [], commun = noms.map(x => t.indexOf(normH(x)));                        // feuille suivante : mêmes en-têtes, ou suite sans en-têtes
        const utiles = Object.values(col.map);
        if (h >= 0 && utiles.every(j => commun[j] >= 0)) { recale = commun; garder = new Set(utiles.map(j => commun[j])); tete.slice(h + 1).forEach(pousser); }
        else if (Math.max(...tete.map(r => r.length)) === noms.length) { garder = new Set(utiles); tete.forEach(pousser); }
        else pret = "ignorée";
      }
      tete = [];
    };
    await elements(z.morceaux(f, x => avance((k + x) / feuilles.length, n)), "row", (a, x, pre) => {
      if (pret === "ignorée") return;
      if (!pret) { tete.push(cellules(x, pre, partages, null)); if (tete.length >= TETE) ouvrir(); return; }
      pousser(cellules(x, pre, partages, garder));
    });
    if (!pret) ouvrir(); if (paquet.length) col.recevoir(paquet);
  }
  if (!col) throw new Error("aucune ligne lisible");
  return col.finir();
}
async function lireAutre(file, id) {
  const r = await XL.read(file, { toutesFeuilles: true }), infos = reconnaitre(r.headers, r.titre), col = collecteur(infos, id);
  for (let i = 0; i < r.rows.length; i += 5000) col.recevoir(r.rows.slice(i, i + 5000));
  return col.finir();
}
async function lire(file, id) {
  let dernier = 0; const avance = (part, n) => { const t = Date.now(); if (t - dernier > 150) { dernier = t; postMessage({ id, avance: Math.min(0.99, part), lignes: n }); } };
  const sig = new Uint8Array(await file.slice(0, 4).arrayBuffer());
  return sig[0] === 0x50 && sig[1] === 0x4B ? lireXlsx(file, id, avance) : lireAutre(file, id);
}

let suite = Promise.resolve();                            // une demande à la fois
self.onmessage = ({ data: m }) => { suite = suite.then(async () => {
  if (m.lire) { try { postMessage({ id: m.id, ok: await lire(m.lire, m.id) }); } catch (e) { lus.delete(m.id); postMessage({ id: m.id, erreur: /DOMParser/.test(e.message) ? "tableau HTML : ouvrez-le dans Excel et enregistrez-le en .xlsx" : e.message }); } }
  else if (m.retirer !== undefined) lus.delete(m.retirer);
  else if (m.deriver) { function* toutes() { for (const l of lus.values()) yield* l; } try { postMessage({ of: lus.size ? Ref.deriveOF(toutes()) : null }); } catch (e) { postMessage({ of: null, erreur: e.message }); } }
}); };

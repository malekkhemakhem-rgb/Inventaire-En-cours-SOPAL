/* =====================================================================
   Référentiels X3 : définition, chargement, index et règles de gestion
   ===================================================================== */
(function () {
  // Moteur de calcul. « Ref » est l'instance du site (référentiels Firebase) ; la page Deuxième recoupement en crée une autre
  // avec creerRef(), alimentée par ses propres fichiers : les deux calculs suivent les mêmes règles sans se mélanger.
  function creerRef() {
  const CFG = window.APP_CONFIG;

  const TYPES = {
    ofencours: { label: "OF en cours (YListOFFerm)", usage: "OF attendus par atelier, liens article / OF, composants des OF (fenêtre d'assemblage)", fields: [
      { k: "article", label: "Article parent", req: true, guess: ["article parent", "article"] },
      { k: "atelier", label: "Centre de charge (atelier)", req: true, guess: ["centre de charge", "atelier", "centre"] },
      { k: "of", label: "OF", req: true, guess: ["of", "numero of", "n° of", "mfgnum"] },
      { k: "situation", label: "Situation de l'OF (Flag Suivi)", req: true, guess: ["flag suivi", "situation", "statut"] },
      { k: "composant", label: "Composant", req: false, guess: ["composant"] },
      { k: "site", label: "Site de production", req: true, guess: ["site de prod", "site"] },
      { k: "prevue", label: "Qté prévue", req: false, guess: ["qte prevue"] },
      { k: "realise", label: "Qté réalisée", req: false, guess: ["qte realise"] },
      { k: "restante", label: "Qté restante", req: false, guess: ["qte restante"] },
      { k: "besoin", label: "Qté besoin (composant)", req: false, guess: ["qte besoin"] },
      { k: "consommee", label: "Qté consommée (composant)", req: false, guess: ["qte consommee"] }] },
    charge: { label: "Encours de charge (YENC-CHARG)", usage: "OF attendus par atelier : opérations restantes de chaque OF et quantité présente dans chaque atelier", fields: [
      { k: "of", label: "N° Ordre (OF)", req: true, guess: ["n° ordre", "n°ordre", "no ordre", "ordre", "of"] },
      { k: "article", label: "Article", req: true, guess: ["article", "itmref"] },
      { k: "situation", label: "Situation de l'OF", req: true, guess: ["situationof", "situation of", "situation"] },
      { k: "atelier", label: "Centre de charge (Atl)", req: true, guess: ["atl", "centre de charge", "atelier", "centre"] },
      { k: "operation", label: "N° opération", req: true, guess: ["n°op", "n° op", "no op", "operation", "opération"] },
      { k: "poste", label: "Poste de charge", req: false, guess: ["post.p", "poste de charge", "poste"] },
      { k: "prevue", label: "Qté prévue", req: false, guess: ["qte prv.", "qte prv", "qte prevue"] },
      { k: "restante", label: "Qté restante de l'opération", req: true, guess: ["qterest", "qte rest", "qte restante", "reste"] }] },
    gamme: { label: "Gamme de fabrication (GAMMEFAB)", usage: "Flux de fabrication de chaque article : ateliers traversés, dans l'ordre des opérations de la gamme", fields: [
      { k: "article", label: "Article", req: true, guess: ["article", "itmref"] },
      { k: "operation", label: "N° opération", req: true, guess: ["no opér", "no oper", "n° op", "operation", "opération"] },
      { k: "atelier", label: "Atelier (centre de charge)", req: true, guess: ["atelier", "centre de charge", "centre"] },
      { k: "datefin", label: "Date de fin de validité", req: false, guess: ["datfval", "date fin", "fin validite"] },
      { k: "site", label: "Site", req: false, guess: ["site", "stofcy"] }] },
    itmmaster: { label: "Articles et exclusions (YITMMASTER)", usage: "Codes et désignations des articles de chaque site ; « Post-consommation » : article exclu sur ce site, « Immédiat » : à inventorier", fields: [
      { k: "code", label: "Code article", req: true, guess: ["code article", "article", "code", "itmref"] },
      { k: "designation", label: "Désignation", req: false, guess: ["designation", "désignation", "itmdes"] },
      { k: "type", label: "Type (Post-consommation / Immédiat)", req: true, guess: ["type", "mode de consommation"] },
      { k: "unite", label: "Unité de stock (facultatif)", req: false, guess: ["unite de stock", "unité de stock", "stu"] },
      { k: "site", label: "Site", req: false, guess: ["site", "stofcy"] }] }
  };
  const ORDER = ["ofencours", "itmmaster", "gamme"];   // données rangées site par site
  const estPostConso = t => /post.{0,3}conso/i.test(String(t || ""));
  const estSite = x => /^[A-Z]{2}\d$/.test(String(x ?? "").trim());
  const NUMERIC = ["qte", "prix", "prevue", "realise", "restante", "besoin", "consommee", "operation"];
  const fold = s => String(s ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();

  const norm = s => String(s ?? "").trim().toUpperCase();
  const num = v => { if (typeof v === "number") return v; const n = parseFloat(String(v ?? "").replace(/\s/g, "").replace(",", ".")); return isNaN(n) ? null : n; };

  const data = {}, meta = {};
  let initialLoaded = null;
  function loadInitial() {
    if (window.REF_INITIAL) return Promise.resolve();
    if (!initialLoaded) initialLoaded = new Promise((res, rej) => { const s = document.createElement("script"); s.src = "ref_v1.js"; s.onload = res; s.onerror = () => rej(new Error("Référentiel initial introuvable (ref_v1.js).")); document.head.appendChild(s); });
    return initialLoaded;
  }

  // OF en cours (YListOFFerm) -> OF attendus, liens article / OF, composants par OF
  const enCours = sit => (CFG.SITUATIONS_OF || ["En cours"]).some(x => fold(x) === fold(sit));
  function remarqueSituation(sit) {     // null : situation refusée (traitée comme un OF inexistant)
    const m = CFG.REMARQUES_SITUATION_OF || {}, k = Object.keys(m).find(x => fold(x) === fold(sit));
    return k ? m[k] : null;
  }
  // Articles hors inventaire d'après le début de leur code (V…) : retirés des OF, des composants, de la recherche et des calculs
  const ignore = A => (CFG.PREFIXES_IGNORES || []).some(p => norm(A).startsWith(p));
  const lignesUtiles = lignes => Object.fromEntries(Object.entries(lignes || {}).filter(([, l]) => !ignore(l.article)));
  function deriveOF(rows) {
    const sites = new Map(), ofs = new Map(), liens = new Set(), comps = new Map(), hors = new Map(), refus = new Map(), enc = new Set();
    for (const [a, at, of, sit, comp, site, prevue, realise, restante, besoin, conso] of rows) {
      const A = norm(a), O = norm(of), AT = String(at ?? "").trim(), C = ignore(comp) ? "" : norm(comp);
      if (ignore(A)) continue;
      if (site && (!sites.has(O) || enCours(sit))) sites.set(O, norm(site));
      if (!enCours(sit)) {
        const rq = remarqueSituation(sit);
        if (!rq) { if (!refus.has(O)) refus.set(O, String(sit || "sans situation")); continue; }
        if (!hors.has(O)) hors.set(O, rq);
        liens.add(O + "|" + A); if (C) liens.add(O + "|" + C);
        continue;
      }
      enc.add(O);
      const k = O + "|" + A + "|" + AT;
      if (!ofs.has(k)) ofs.set(k, [O, A, AT, num(prevue) || 0, sit || "", "", num(realise), num(restante), site || ""]);
      liens.add(O + "|" + A);
      if (C) {
        liens.add(O + "|" + C);
        const ck = O + "|" + C, prev = comps.get(ck), b = num(besoin), c = num(conso);
        if (!prev) comps.set(ck, [O, A, C, b, c]);
        else { prev[3] = Math.max(prev[3] ?? 0, b ?? 0); prev[4] = Math.max(prev[4] ?? 0, c ?? 0); }
      }
    }
    for (const O of enc) { hors.delete(O); refus.delete(O); }
    for (const O of hors.keys()) refus.delete(O);
    return { ofs: [...ofs.values()], liens: [...liens].map(x => x.split("|")), comps: [...comps.values()], hors: [...hors.entries()], refus: [...refus.entries()], sites: [...sites.entries()] };
  }

  // Encours de charge (YENC-CHARG) : une ligne par opération restante de chaque OF.
  // Les opérations se suivent de PAS en PAS (5, 10, 15…) ; une opération absente du fichier est soldée.
  // Quantité présente à une opération = pièces sorties de l'opération précédente et pas encore faites à celle-ci
  //   = reste(op) − reste(op précédente), avec reste = 0 pour une opération soldée ou avant la 1re opération.
  // Une quantité déclarée faite à une opération est forcément passée par les précédentes : le reste pris en compte
  // à une opération est le plus petit reste de cette opération et des suivantes (le total présent = reste de la dernière opération).
  function deriveCharge(rows) {
    const PAS = CFG.PAS_OPERATIONS || 5, byOF = new Map();
    for (const [of, a, sit, at, op, poste, prevue, rest] of rows) {
      if (!enCours(sit)) continue;
      const O = norm(of), n = num(op); if (!O || n === null) continue;
      if (!byOF.has(O)) byOF.set(O, { A: norm(a), ops: new Map() });
      const e = byOF.get(O), r = Math.max(0, num(rest) || 0);
      if (!e.ops.has(n)) e.ops.set(n, { op: n, centre: String(at ?? "").trim(), poste: String(poste ?? "").trim(), prevue: num(prevue) || 0, rest: r });
      else e.ops.get(n).rest = Math.max(e.ops.get(n).rest, r);
    }
    const out = [];
    for (const [O, e] of byOF) {
      const ops = [...e.ops.values()].sort((x, y) => x.op - y.op), seq = [];
      ops.forEach((o, i) => { if (i > 0 && o.op - ops[i - 1].op > PAS) seq.push({ solde: true, rest: 0 }); seq.push(o); });
      let m = Infinity; for (let i = seq.length - 1; i >= 0; i--) { m = Math.min(m, seq[i].rest); seq[i].eff = m; }
      seq.forEach((o, i) => { if (o.solde) return; const prev = i > 0 ? seq[i - 1].eff : 0; o.presente = Math.round((o.eff - prev) * 1e6) / 1e6;
        out.push([O, e.A, o.centre, o.op, o.poste, o.prevue, o.rest, o.presente]); });
    }
    return out;
  }

  // Données d'un référentiel. En mode Firebase, elles sont gardées dans le navigateur (IndexedDB) et
  // retéléchargées seulement après un nouvel import : chaque page n'a plus à recharger plusieurs Mo.
  const CACHE_DB = "inventaire-sopal-cache";
  function idb() {
    return new Promise((res, rej) => { const r = indexedDB.open(CACHE_DB, 1); r.onupgradeneeded = () => r.result.createObjectStore("ref"); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  }
  async function cacheGet(k) { try { const db = await idb(); return await new Promise(res => { const q = db.transaction("ref").objectStore("ref").get(k); q.onsuccess = () => res(q.result); q.onerror = () => res(null); }); } catch (e) { return null; } }
  async function cachePut(k, v) { try { const db = await idb(); await new Promise(res => { const tx = db.transaction("ref", "readwrite"); tx.objectStore("ref").put(v, k); tx.oncomplete = res; tx.onerror = res; }); } catch (e) { /* cache facultatif */ } }
  async function rawData(t, m, chemin) {
    chemin = chemin || "referentiels/" + t + "/data";
    const parse = raw => typeof raw === "string" ? JSON.parse(raw) : (raw || []);
    if (Store.mode !== "firebase" || !window.indexedDB) return parse(await Store.get(chemin));
    const stamp = [CFG.FIREBASE && CFG.FIREBASE.projectId, m.dateImport, m.nbLignes, m.fichier].join("|");
    const c = await cacheGet(t);
    if (c && c.stamp === stamp) return parse(c.raw);
    const raw = await Store.get(chemin);
    await cachePut(t, { stamp, raw });
    return parse(raw);
  }

  // Rangement : referentiels/index/{type}/{site} = description, referentiels/sites/{type}/{site} = données.
  // Un import « commun » (fait avant la gestion multi-sites : referentiels/{type}) ne sert qu'aux sites sans import propre.
  const SITE_PRINCIPAL = CFG.SITE_PRINCIPAL || "SO1";
  async function blocs(t, index) {
    const out = await Promise.all(Object.entries((index || {})[t] || {}).map(async ([S, m]) => ({ site: unK(S), meta: m, rows: m.nbLignes ? await rawData(t + "@" + S, m, `referentiels/sites/${t}/${S}`) : [] })));
    const m = await Store.get("referentiels/" + t + "/meta");
    if (m) out.push({ site: "", meta: m, rows: await rawData(t, m) });
    return out;
  }
  async function load(types) {
    types = types || ORDER;
    const wantOF = types.some(t => ["ofs", "liens", "ofencours"].includes(t));
    const simple = types.filter(t => ["articles", "exclus"].includes(t));
    const index = await Store.get("referentiels/index") || {};
    // YITMMASTER donne les articles ET les exclusions. Avant son premier import, les anciens référentiels Articles et Articles exclus servent encore.
    const itm = simple.length && Object.keys(index.itmmaster || {}).length ? (await blocs("itmmaster", index)).filter(b => b.site) : null;
    if (itm) {
      if (simple.includes("articles")) data.articles = itm.map(b => ({ site: b.site, meta: b.meta, rows: b.rows.map(l => [l[0], l[1], l[3]]) }));
      if (simple.includes("exclus")) data.exclus = itm.map(b => ({ site: b.site, meta: b.meta, rows: b.rows.filter(l => estPostConso(l[2])).map(l => [l[0], l[2]]) }));
      simple.forEach(t => meta[t] = itm[0].meta);
    } else await Promise.all(simple.map(async t => {
      data[t] = await blocs(t, index); meta[t] = (data[t][0] || {}).meta;
      if (!data[t].length) { await loadInitial(); const R = window.REF_INITIAL[t]; meta[t] = Object.assign({ initial: true }, R.meta); data[t] = [{ site: "", meta: meta[t], rows: R.rows }]; }
    }));
    if (wantOF) {
      // un seul fichier YListOFFerm pour tous les sites (colonne G) ; l'ancien import n'est plus lu dès qu'il est remplacé
      const tous = await blocs("ofencours", index), b = tous.some(x => x.site) ? tous.filter(x => x.site) : tous;
      if (b.length) {
        Object.assign(data, deriveOF(b.flatMap(x => x.rows)));
        meta.ofencours = b[0].meta;
      } else {
        await loadInitial();
        data.ofs = window.REF_INITIAL.ofs.rows; data.liens = window.REF_INITIAL.liens.rows; data.comps = []; data.hors = []; data.refus = []; data.sites = [];
        meta.ofencours = Object.assign({ initial: true }, window.REF_INITIAL.ofs.meta);
      }
      meta.ofs = meta.liens = meta.ofencours;
      data.charge = null; delete meta.charge;          // flux de fabrication : gamme seulement (encours de charge abandonné)
      // une gamme importée avant la gestion multi-sites est celle du site principal
      const g = await blocs("gamme", index);
      data.gamme = g.filter(x => x.site || !g.some(y => y.site === SITE_PRINCIPAL)).map(x => x.site ? x : Object.assign({}, x, { site: SITE_PRINCIPAL }));
      if (data.gamme.length) meta.gamme = data.gamme[0].meta; else { data.gamme = null; delete meta.gamme; }
    }
    buildIndex(wantOF ? simple.concat(["ofs", "liens"]) : simple);
  }

  // Deuxième recoupement : données des fichiers importés dans la page (rien n'est lu ni écrit dans Firebase).
  // of : résultat de deriveOF ; articles, exclus : ceux de YITMMASTER ; fluxOF : Map OF -> centres de charge (encours de charge, ordre des opérations)
  function chargerFichiers({ of, articles, exclus, fluxOF }) {
    Object.assign(data, of, { articles, exclus, fluxOF, gamme: null, charge: null });
    ["ofencours", "ofs", "liens", "articles", "exclus"].forEach(t => meta[t] = { fichier: "import local" });
    buildIndex(["articles", "exclus", "ofs", "liens"]);
  }

  const idx = {};
  const pushTo = (m, k, v) => { if (!m.has(k)) m.set(k, []); m.get(k).push(v); };
  // Atelier = désignation regroupant un ou plusieurs centres de charge X3 (un seul superviseur)
  let groupMap = new Map();
  // atelier concerné par l'inventaire : actif et coché « Concerné » (par défaut : oui, sauf ateliers ajoutés automatiquement « à compléter »)
  const estConcerne = a => a.actif !== false && (typeof a.inventaire === "boolean" ? a.inventaire : !a.aCompleter);
  let concernes = null;
  // Règle matières premières (composants dont le code commence par M), réglée par l'administrateur sur la campagne
  const MP = { tolerance: 1.5, mode: "tous" };      // mode "tous" : article dont TOUS les composants sont M ; "un" : au moins un composant M
  function setRegleMP(c) {
    const t = c && c.toleranceMP; MP.tolerance = typeof t === "number" && t >= 0 ? t : 1.5;
    MP.mode = c && c.articlesMP === "un" ? "un" : "tous";
  }
  const estMP = C => /^M/.test(norm(C));
  function ofMP(O) {                                // l'article de l'OF suit-il la règle matières premières ?
    const cs = idx.comp && idx.comp.get(O); if (!cs || !cs.size) return false;
    const l = [...cs.keys()].filter(C => !excluOF(C, O)); if (!l.length) return false; return MP.mode === "un" ? l.some(estMP) : l.every(estMP);
  }
  const tolere = (A, O) => idx.ofKey && idx.ofKey.has(A + "|" + O) ? ofMP(O) : estMP(A);
  // quantité au-delà de laquelle une saisie est un dépassement
  const limiteLigne = (A, O, prevue) => prevue === null || prevue === undefined ? null : prevue * (1 + (tolere(A, O) ? MP.tolerance : 0) / 100);
  const listeSites = x => String(x || "").toUpperCase().split(/[\s,;|\/]+/).filter(Boolean);
  let ateliersSites = new Map();                     // code d'atelier -> sites X3
  function setAteliers(list) {
    groupMap = new Map(); ateliersSites = new Map();
    concernes = list && list.length ? new Set(list.filter(estConcerne).map(a => a.code)) : null;
    for (const a of [...(list || [])].sort((x, y) => (x.actif === false) - (y.actif === false))) {
      const sites = listeSites(a.site); ateliersSites.set(a.code, sites);
      for (const c of (a.centres && a.centres.length ? a.centres : [a.code])) pushTo(groupMap, String(c).trim(), { code: a.code, sites });
    }
  }
  const sitesAtelier = code => ateliersSites.get(code) || [];
  // Exception d'exclusion : un article Post-consommation dont le code commence par « prefixe » n'est exclu que dans l'atelier
  // indiqué (13 – Assemblage 1) ; il reste à inventorier dans tous les autres. Le type lu dans YITMMASTER n'est pas modifié.
  const EXCEPTIONS_EXCLUSION = [{ prefixe: "17", ateliers: ["13"] }];
  const exception = A => EXCEPTIONS_EXCLUSION.find(e => A.startsWith(e.prefixe)) || null;
  const atelierVise = (e, at) => e.ateliers.includes(at);
  let atelierFiche = "";                             // atelier de la fiche ouverte (dernier contrôle de saisie)
  // Atelier d'un centre de charge pour un site. Un N° (13, 03…) existe sur plusieurs sites : il ne vaut que pour les sites de l'atelier ;
  // un code propre à un site (SGUSI, APASS…) désigne le même atelier quel que soit le site de l'OF.
  function grp(c, site) {
    const l = groupMap.get(c); if (!l) return c;
    if (!site) return l[0].code;
    const a = l.find(x => x.sites.includes(site)) || l.find(x => !x.sites.length) || (/^[A-Z]/i.test(c) ? l[0] : null);
    return a ? a.code : c + "-" + site;
  }
  // ---------- règles par site ----------
  const siteOF = O => (idx.siteOF && idx.siteOF.get(O)) || "";
  // motif d'exclusion d'un article ("" : à inventorier). Plusieurs sites possibles (atelier multi-sites) : exclu seulement s'il l'est partout
  function motifSource(A, sites) {
    if (!idx.exclSite) return "";
    const S = (sites || []).filter(Boolean), l = S.length ? S.map(x => idx.exclSite.get(x) || idx.exclCommun) : idx.exclSite.size ? [...idx.exclSite.values()] : [idx.exclCommun];
    return l.length && l.every(m => m && m.has(A)) ? l[0].get(A) : "";
  }
  // motif d'exclusion dans un atelier : celui du référentiel, sauf exception (code en 17 : exclu dans l'atelier 13 seulement)
  function exclu(A, sites, atelier) {
    const m = motifSource(A, sites), e = m && exception(A), at = atelier === undefined ? atelierFiche : atelier;
    return e && !atelierVise(e, at) ? "" : m;
  }
  // article Post-consommation relevant de l'exception, sur le site de l'OF
  const exceptionOF = (A, O) => { const e = exception(A); return e && motifSource(A, [siteOF(O)]) ? e : null; };
  // ateliers du flux d'un OF où l'article (ou le composant) A est à inventorier
  const ateliersPour = (A, O, ats) => { const e = exceptionOF(A, O); return e ? ats.filter(a => !atelierVise(e, a)) : ats; };
  // exclu pour tout l'OF : exclu sur son site et, pour un article de l'exception, OF qui ne passe que par l'atelier 13
  function excluOF(C, O) {
    if (!motifSource(C, [siteOF(O)])) return false; if (!exceptionOF(C, O)) return true;
    if (!idx.fluxArticle) return false;
    const o = ((idx.ofByOF && idx.ofByOF.get(O)) || [])[0]; if (!o) return false;
    const ats = idx.fluxArticle(o.article, O, o.atelier)[0]; return !ats.length || !ateliersPour(C, O, ats).length;
  }
  function connu(A, sites) {
    const S = (sites || []).filter(Boolean); if (!S.length) return idx.art.has(A);
    return S.some(x => { const m = idx.artSite.get(x) || idx.artCommun; return (m ? m.has(A) : !idx.artSite.size && idx.art.has(A)) || !!(idx.artYL && idx.artYL.get(x) && idx.artYL.get(x).has(A)); });
  }
  // sites où l'article existe (YITMMASTER)
  const sitesArticle = A => [...(idx.artSite || new Map())].filter(([, m]) => m.has(A)).map(([S]) => S).sort();
  // OF saisissable dans un atelier : OF de son site, ou OF d'un autre site dont le parcours passe par cet atelier (ex. SO1 en SGUSI)
  function ofAdmis(O, atelier) {
    const S = siteOF(O), sites = sitesAtelier(atelier); if (!S || !sites.length || sites.includes(S)) return true;
    const fo = idx.fluxOf && idx.fluxOf.get(O);
    return !!(fo && fo.ateliers.includes(atelier)) || ((idx.ofByOF && idx.ofByOF.get(O)) || []).some(x => x.atelier === atelier);
  }
  // article saisissable dans un atelier : connu sur son site, ou présent sur un OF admis dans l'atelier
  function admis(A, atelier) {
    const l = m => (m && m.get(A)) || [];
    return connu(A, sitesAtelier(atelier)) || [...l(idx.ofByArt), ...l(idx.lienByArt)].some(O => siteOF(O) && ofAdmis(O, atelier));
  }
  function motifSite(A, atelier) {
    const l = sitesArticle(A); return `Article absent du site ${sitesAtelier(atelier).join(", ")}` + (l.length ? ` (présent sur ${l.join(", ")})` : "");
  }

  function buildIndex(types) {
    if (types.includes("exclus")) {
      idx.exclSite = new Map(); idx.exclCommun = null;
      for (const b of data.exclus) { const m = new Map(); for (const [a, t] of b.rows) m.set(norm(a), t || "Article exclu"); if (b.site) idx.exclSite.set(b.site, m); else idx.exclCommun = m; }
    }
    idx.transf = new Map();
    if (types.includes("articles")) {
      idx.art = new Map(); idx.artSite = new Map(); idx.artCommun = null;
      for (const b of [...data.articles].sort((x, y) => !!x.site - !!y.site)) {
        const m = new Set(); for (const [c, d, u] of b.rows) { if (ignore(c)) continue; const C = norm(c), p = idx.art.get(C); m.add(C); idx.art.set(C, { d: String(d || (p && p.d) || ""), u: norm(u) || (p && p.u) || "" }); }
        if (b.site) idx.artSite.set(b.site, m); else idx.artCommun = m;
      }
    }
    if (types.includes("ofs")) {
      // articles et composants des OF de chaque site : connus même si YITMMASTER ne les contient pas (désignation vide)
      idx.artYL = new Map(); const so = new Map(data.sites || []);
      const yl = (A, O) => { if (!A) return; const S = so.get(O) || ""; if (!idx.artYL.has(S)) idx.artYL.set(S, new Set()); idx.artYL.get(S).add(A); if (idx.art && !idx.art.has(A)) idx.art.set(A, { d: "", u: "" }); };
      for (const l of data.liens || []) yl(norm(l[1]), norm(l[0]));
      idx.siteOF = new Map(data.sites || []);
      idx.ofKey = new Map(); idx.ofByOF = new Map(); idx.ofByAtelier = new Map();
      for (const [of, a, at, q, st, de, re, rest, site] of data.ofs) {
        const O = norm(of), A = norm(a), CC = String(at ?? "").trim(), AT = grp(CC, norm(site)), Q = num(q) || 0;
        idx.ofKey.set(A + "|" + O, { qte: Q, atelier: AT, centre: CC, statut: st || "", dernier: de || "", realise: re ?? null, restante: rest ?? null, site: site || "" });
        if (!idx.ofByOF.has(O)) idx.ofByOF.set(O, []);
        if (!idx.ofByOF.get(O).some(x => x.article === A && x.atelier === AT)) idx.ofByOF.get(O).push({ article: A, atelier: AT, qte: Q });
        if (!idx.ofByAtelier.has(AT)) idx.ofByAtelier.set(AT, new Map());
        const m = idx.ofByAtelier.get(AT); if (!m.has(O)) m.set(O, []); if (!m.get(O).some(x => x.article === A)) m.get(O).push({ article: A, qte: Q, statut: st || "", dernier: de || "", restante: rest ?? null });
      }
      // OF connus de YListOFFerm (toutes situations) ; OF hors « en cours » avec leur remarque
      idx.ofHors = new Map(data.hors || []);
      idx.ofRefus = new Map(data.refus || []);       // OF présents dans YListOFFerm mais refusés (En attente, Edité…)
      // Encours de charge importé : OF attendus par atelier = OF ayant une quantité présente dans l'atelier
      idx.charge = null;
      if (data.charge) {
        idx.charge = new Map(); idx.chargeByArt = new Map(); idx.ofByAtelier = new Map();
        for (const [O, A, CC, op, poste, prevue, rest, pres] of data.charge) {
          if (!idx.charge.has(O)) { idx.charge.set(O, { article: A, prevue, ops: [], parAt: new Map() }); pushTo(idx.chargeByArt, A, O); }
          const c = idx.charge.get(O), AT = grp(CC);
          c.ops.push({ op, centre: CC, atelier: AT, poste, restante: rest, presente: pres });
          if (pres > 0) c.parAt.set(AT, (c.parAt.get(AT) || 0) + pres);
        }
        for (const O of idx.charge.keys()) { idx.ofHors.delete(O); idx.ofRefus.delete(O); }   // en cours dans l'encours de charge
      }
      idx.ofKnown = meta.ofencours && !meta.ofencours.initial ? new Set([...idx.ofByOF.keys(), ...idx.ofHors.keys(), ...(idx.charge ? idx.charge.keys() : [])]) : null;
      idx.comp = new Map();
      for (const [O, A, C, b, c] of (data.comps || [])) { if (!idx.comp.has(O)) idx.comp.set(O, new Map()); idx.comp.get(O).set(C, { parent: A, besoin: b, consommee: c }); }
      idx.ofByArt = new Map(); for (const [k, v] of idx.ofKey) { const [A, O] = k.split("|"); pushTo(idx.ofByArt, A, O); }
      // Flux de fabrication d'un ARTICLE (gamme GAMMEFAB) : ateliers traversés, dans l'ordre des opérations de la gamme.
      // OF à recouper : OF en cours de YListOFFerm dont la qté prévue (qté consommée ramenée en pièces − qté réalisée) est > 0.
      // Article absent de la gamme : centre de charge de l'OF (YListOFFerm).
      idx.fluxArticle = null; idx.fluxOf = null; idx.flux = null; idx.fluxByAtelier = null; idx.gammeFlux = null;
      if (data.gamme) {
        const today = new Date(); today.setHours(0, 0, 0, 0);
        idx.gammeFlux = new Map();                     // site -> article -> ateliers
        for (const b of data.gamme) {
          const g = new Map(), G = new Map();
          for (const [a, op, at, fin] of b.rows) {
            const d = dateOf(fin); if (d && d < today) continue;            // ligne de gamme périmée
            const A = norm(a), n = num(op), C = String(at ?? "").trim(); if (!A || !C) continue;
            if (!g.has(A)) g.set(A, []); g.get(A).push([n === null ? 9999 : n, grp(C, b.site)]);
          }
          for (const [A, l] of g) { const ats = []; l.sort((x, y) => x[0] - y[0]).forEach(([, at]) => { if (at && !ats.includes(at)) ats.push(at); }); G.set(A, ats); }
          idx.gammeFlux.set(b.site, G);
        }
      }
      const realOF = meta.ofencours && !meta.ofencours.initial;
      if (data.fluxOF) idx.gammeFlux = new Map();
      if (realOF && idx.gammeFlux) {
        idx.fluxOf = new Map(); idx.flux = new Map(); idx.fluxByAtelier = new Map();
        const add = (O, A, p, ats, origine) => {
          if (!ats || !ats.length) return;
          const key = ats.join(" → ");
          idx.fluxOf.set(O, { key, ateliers: ats, article: A, prevue: p.q, source: p.source, qteOF: p.qteOF, origine });
          if (!idx.flux.has(key)) { idx.flux.set(key, { key, ateliers: ats, ofs: [] }); ats.forEach(a => { if (!idx.fluxByAtelier.has(a)) idx.fluxByAtelier.set(a, []); idx.fluxByAtelier.get(a).push(key); }); }
          idx.flux.get(key).ofs.push(O);
          for (const a of ats) {
            if (!idx.ofByAtelier.has(a)) idx.ofByAtelier.set(a, new Map());
            idx.ofByAtelier.get(a).set(O, [{ article: A, qte: p.qteOF, attendu: p.q, ops: "flux " + key, flux: key, statut: "", dernier: "", restante: null }]);
          }
        };
        idx.ofByAtelier = new Map();
        const vus = new Set();
        // les ateliers non concernés par l'inventaire sont retirés du flux (ils ne sont ni attendus ni bloquants)
        const garde = ats => ats.filter(a => a && (!concernes || concernes.has(a)));
        const centresOF = O => data.fluxOF && data.fluxOF.get(O), ateliersOF = O => [...new Set((centresOF(O) || []).map(c => grp(c, siteOF(O))))];
        const parcours = data.fluxOF ? [...data.fluxOF.keys()].flatMap(ateliersOF) : [...idx.gammeFlux.values()].flatMap(G => [...G.values()].flat());
        idx.ateliersNonConcernes = concernes ? [...new Set(parcours)].filter(a => !concernes.has(a)) : [];
        const fluxBrut = (A, O, centre) => {
          if (data.fluxOF) {                                               // flux de l'OF : ateliers de ses opérations restantes
            if ((centresOF(O) || []).length) return [garde(ateliersOF(O)), "encours de charge"];
            // plusieurs centres possibles pour la même opération (ex. 13 et DZASS) : tous sont retenus
            return [garde([...new Set((idx.ofByOF.get(O) || []).map(x => x.atelier))].sort()), "OF absent de l'encours de charge : centres de charge de YListOFFerm"];
          }
          const G = idx.gammeFlux.get(siteOF(O)), g = G && G.get(A);
          if (g && g.length) return [garde(g), "gamme de l'article"];
          const c = garde([centre]);                                       // article absent de la gamme de son site
          return [c.length ? c : garde([...new Set((idx.ofByOF.get(O) || []).map(x => x.atelier))]), "article absent de la gamme de son site : centre de charge de l'OF"]; };
        // article de l'exception : l'atelier où il est exclu n'est ni attendu ni bloquant
        const fluxArticle = (A, O, centre) => { const [ats, origine] = fluxBrut(A, O, centre); return [ateliersPour(A, O, ats), origine]; };
        idx.fluxArticle = fluxArticle;
        for (const [k, oi] of idx.ofKey) {
          const i = k.indexOf("|"), A = k.slice(0, i), O = k.slice(i + 1); if (excluOF(A, O)) continue; if (vus.has(O)) continue; vus.add(O);
          const p = prevueFlux(O, A, idx.charge && idx.charge.get(O)); if (!(p.q > 0)) continue;
          const [ats, origine] = fluxArticle(A, O, oi.atelier); add(O, A, p, ats, origine);
        }
      }
    }
    if (types.includes("liens")) { idx.lien = new Set(); idx.lienByArt = new Map(); for (const [of, a] of data.liens) { idx.lien.add(norm(a) + "|" + norm(of)); pushTo(idx.lienByArt, norm(a), norm(of)); }
      if (idx.charge) for (const [O, c] of idx.charge) if (!idx.lien.has(c.article + "|" + O)) { idx.lien.add(c.article + "|" + O); pushTo(idx.lienByArt, c.article, O); } }
  }

  // ---------- import ----------
  function estYitm(rows) {
    const S = (rows || []).slice(0, 300), part = f => S.length ? S.filter(f).length / S.length : 0;
    return part(l => estSite(l[2])) > 0.8 && part(l => /imm[ée]diat|post.{0,3}conso|pas de gestion/i.test(l[18] || "")) > 0.8;
  }
  // Import en masse : reconnaît le référentiel, le site (gamme) et la date d'extraction d'un fichier lu
  function detecter(file) {
    const H = file.headers.map(h => fold(h).replace(/\s+/g, " ")), titre = fold(file.titre), a = t => H.some(h => h.includes(t));
    const type = a("flag suivi") && a("centre de charge") && a("composant") ? "ofencours" : estYitm(file.rows) ? "itmmaster" : /gamme/.test(titre) || (a("atelier") && (a("no oper") || a("operation"))) ? "gamme" : "";
    return { type, sites: sitesAnnonces(file), date: dateExtraction(file) };
  }
  // « Borne de site du : SO1 au : SO1 » au-dessus des en-têtes
  const sitesAnnonces = file => [...new Set([...String(file.titre || "").matchAll(/site\s+du\s*:\s*([A-Z]{2}\d)\s+au\s*:\s*([A-Z]{2}\d)/gi)].flatMap(m => [m[1].toUpperCase(), m[2].toUpperCase()]))];
  // date d'édition de l'état X3, écrite au-dessus des en-têtes (numéro de série Excel ou jj/mm/aaaa) -> aaaa-mm-jj
  function dateExtraction(file) {
    const t = String(file.titre || ""), n = t.match(/(?:^|\s)(4[4-9]\d{3})(?=\s|$)/), d = n ? null : t.match(/(\d{2})\/(\d{2})\/(20\d{2})/);
    return n ? new Date((+n[1] - 25569) * 86400000).toISOString().slice(0, 10) : d ? `${d[3]}-${d[2]}-${d[1]}` : "";
  }
  function guessMapping(type, headers, rows) {
    const map = guessByHeader(type, headers);
    // YITMMASTER : article en A, désignation en B, site en C, type en S (les en-têtes de l'export sont décalés)
    if (type === "itmmaster" && estYitm(rows)) return { code: 0, designation: 1, type: 18, site: 2 };
    // colonne « Site » reconnue par son titre mais sans code de site : ignorée
    if (type !== "ofencours" && map.site !== undefined && rows && !rows.slice(0, 300).some(r => estSite(r[map.site]))) delete map.site;
    if (type === "gamme" && rows && rows.length) {
      Object.assign(map, guessGammeByContent(rows, map));
      // export XGAMMEFAB : article en colonne A, code atelier en colonne F (n° d'opération en E)
      const n = Math.max(...rows.slice(0, 50).map(r => r.length));
      if (n > 5) { map.article = 0; map.atelier = 5; if (map.operation === 0 || map.operation === 5) delete map.operation; if (map.datefin === 0 || map.datefin === 5) delete map.datefin; }
    }
    return map;
  }
  function guessGammeByContent(rows, map) {
    const pas = Math.max(1, Math.floor(rows.length / 2000)), S = rows.filter((r, i) => i % pas === 0), n = Math.max(...S.map(r => r.length)), out = {};   // échantillon réparti sur tout le fichier
    const col = j => S.map(r => r[j]).filter(v => v !== "" && v !== null && v !== undefined);
    const share = (vals, f) => vals.length ? vals.filter(f).length / vals.length : 0;
    let best = [-1, 0];
    for (let j = 0; j < n; j++) { const s = share(col(j), v => typeof v === "string" && /^[0-9A-Z]{3,}[0-9A-Z]*-\d+$/i.test(v.trim())); if (s > best[1]) best = [j, s]; }
    if (best[1] > 0.6) out.article = best[0];
    best = [-1, 0];
    for (let j = 0; j < n; j++) { if (j === out.article) continue; const v = col(j); const s = share(v, x => typeof x === "number" && x > 0 && x < 1000 && x % 5 === 0) * Math.min(1, new Set(v).size / 4); if (s > best[1]) best = [j, s]; }
    if (best[1] > 0.6) out.operation = best[0];
    best = [-1, 0];
    for (let j = 0; j < n; j++) { if (j === out.article || j === out.operation) continue; const v = col(j), d = new Set(v).size;
      const connus = typeof groupMap !== "undefined" && groupMap && groupMap.size ? share(v, x => groupMap.has(String(x).trim())) : 0;   // centres de charge connus (ateliers)
      const s = connus > 0.3 ? 10 + connus : share(v, x => typeof x === "string" && /^[0-9A-Z/]{1,6}$/i.test(x.trim()) && /\d/.test(x)) * (d > 1 && d <= 80 ? 1 : 0) / Math.log2(d + 2);
      if (s > best[1]) best = [j, s]; }
    if (best[1] > 0) out.atelier = best[0];
    for (let j = 0; j < n; j++) { if (Object.values(out).includes(j)) continue; const v = col(j);
      if (v.length && share(v, x => typeof x === "number" && (x < 0 || (x > 30000 && x < 60000))) > 0.95 && share(v, x => x < 0) > 0.5) { out.datefin = j; break; } }
    return out;
  }
  function guessByHeader(type, headers) {
    const H = headers.map(h => String(h).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").trim());
    const used = new Set(), map = {};
    for (const f of TYPES[type].fields) {
      let best = -1;
      for (const g of f.guess) {
        const G = g.normalize("NFD").replace(/[̀-ͯ]/g, "");
        let i = H.findIndex((h, j) => !used.has(j) && h === G);
        if (i < 0) i = H.findIndex((h, j) => !used.has(j) && h.includes(G));
        if (i >= 0) { best = i; break; }
      }
      if (best >= 0) { map[f.k] = best; used.add(best); }
    }
    return map;
  }
  // Construit les lignes du référentiel à partir d'un fichier lu et d'un mapping colonne -> champ.
  // site : "" = selon la colonne Site du fichier ; sinon seules les lignes de ce site sont gardées (toutes, si le fichier n'a pas de colonne Site)
  function buildRows(type, file, mapping, site) {
    const iS = TYPES[type].fields.findIndex(f => f.k === "site"), aCol = mapping.site !== undefined && mapping.site !== "", parSite = {}; let autres = 0;
    const fields = TYPES[type].fields, rows = [], rejets = [], ignores = {}, kept = {}, seen = new Set(); let doublons = 0;
    file.rows.forEach((r, i) => {
      const out = fields.map(f => mapping[f.k] === undefined || mapping[f.k] === "" ? "" : r[mapping[f.k]]);
      const miss = fields.filter((f, j) => f.req && String(out[j] ?? "").trim() === "");
      if (miss.length) { rejets.push({ ligne: file.src ? file.src[i] : i + 2, motif: "Champ vide : " + miss.map(f => f.label).join(", ") }); return; }
      fields.forEach((f, j) => {
        if (NUMERIC.includes(f.k)) { const n = num(out[j]); if (n === null) { out[j] = f.req ? undefined : null; } else out[j] = n; }
        else if (["code", "article", "of", "composant"].includes(f.k)) out[j] = norm(out[j]);
        else out[j] = String(out[j] ?? "").trim();
      });
      const bad = fields.find((f, j) => f.req && out[j] === undefined);
      if (bad) { rejets.push({ ligne: file.src ? file.src[i] : i + 2, motif: "Nombre invalide : " + bad.label }); return; }
      let S = "";
      if (iS >= 0) {
        S = norm(out[iS]) || (aCol ? "" : site || "");
        if (!S || !/^[A-Z0-9]{2,6}$/.test(S)) { rejets.push({ ligne: file.src ? file.src[i] : i + 2, motif: S ? "Site invalide : " + S.slice(0, 20) : "Site vide" }); return; }
        if (site && S !== site) { autres++; return; }
        out[iS] = S; parSite[S] = parSite[S] || { lignes: 0, post: 0, immediat: 0, autres: 0 };
      }
      if (type === "itmmaster") {
        const p = parSite[S], k = S + "|" + out[0]; if (seen.has(k)) { doublons++; return; } seen.add(k);
        if (estPostConso(out[2])) p.post++; else if (/imm[ée]diat/i.test(out[2])) p.immediat++; else { p.autres++; ignores[out[2]] = (ignores[out[2]] || 0) + 1; }
      }
      if (type === "charge") {
        const sit = out[fields.findIndex(f => f.k === "situation")];
        if (!enCours(sit)) { ignores[sit || "(vide)"] = (ignores[sit || "(vide)"] || 0) + 1; return; }
        const key = JSON.stringify(out); if (seen.has(key)) { doublons++; return; } seen.add(key);
        kept[sit] = (kept[sit] || 0) + 1;
      }
      if (type === "ofencours") {
        const sit = out[fields.findIndex(f => f.k === "situation")];
        kept[sit] = (kept[sit] || 0) + 1;
        const key = JSON.stringify(out); if (seen.has(key)) { doublons++; return; } seen.add(key);
      }
      rows.push(out); if (S) parSite[S].lignes++;
    });
    return { rows, rejets, ignores, kept, doublons, parSite, autresSites: autres, iS };
  }

  // ---------- règles de gestion sur une ligne ----------
  function fmt(n) { return (Math.round(n * 1000) / 1000).toLocaleString("fr-FR"); }
  function check(line, ctx) {
    const errors = {}, alerts = [];
    const A = norm(line.article), O = norm(line.of); atelierFiche = ctx.atelier || "";
    const res = { errors, alerts, designation: "", uniteStock: "" };
    if (!String(line.lot ?? "").trim()) errors.lot = "Lot obligatoire";
    if (!String(line.emplacement ?? "").trim()) errors.emplacement = "Emplacement obligatoire";
    if (!A) errors.article = "Code obligatoire";
    else if (ignore(A)) errors.article = `Article non inventorié (code commençant par ${(CFG.PREFIXES_IGNORES || []).find(p => A.startsWith(p))})`;
    else {
      const art = idx.art.get(A), SO = !line.sansOF && siteOF(O), sites = SO ? [SO] : sitesAtelier(ctx.atelier), sur = sites.length ? " sur le site " + sites.join(", ") : "";
      if (!art) errors.article = "Code inconnu";                                     // RG01
      else { res.designation = art.d; res.uniteStock = art.u; if (SO ? !connu(A, sites) : !admis(A, ctx.atelier)) errors.article = SO ? "Code inconnu" + sur : motifSite(A, ctx.atelier); }
      const motif = exclu(A, sites, ctx.atelier || ""); if (motif) errors.article = `Article exclu${sur} : ${motif}`;      // RG02
    }
    if (!line.sansOF) {
      if (!O) errors.of = "OF obligatoire";
      else if (idx.ofKnown && !idx.ofKnown.has(O)) errors.of = "OF inexistant";
      else if (!ofAdmis(O, ctx.atelier) && !(idx.ofHors && idx.ofHors.has(O))) errors.of = `OF du site ${siteOF(O)} : cet atelier est sur ${sitesAtelier(ctx.atelier).join(", ")}`;
      else if (A && !errors.article) {
        if (idx.ofHors && idx.ofHors.has(O)) alerts.push({ code: "HORS", msg: idx.ofHors.get(O) });
        const k = A + "|" + O;
        if (!(idx.ofKey.has(k) || idx.lien.has(k))) errors.of = "L'OF ne correspond pas à cet article";   // RG03
        else if (idx.fluxOf) {
          const fo = idx.fluxOf.get(O);
          if (!fo) alerts.push({ code: "RG04", msg: "OF sans quantité prévue restante" });
          else if (ctx.atelier && !fo.ateliers.includes(ctx.atelier)) alerts.push({ code: "RG04", msg: "OF attendu à l'atelier " + fo.ateliers.join(", ") + " (hors flux de l'atelier)" });
        } else {
          const list = idx.ofByOF.get(O);
          if (list && list.length && ctx.atelier && !list.some(x => x.atelier === ctx.atelier))
            alerts.push({ code: "RG04", msg: "OF attendu à l'atelier " + [...new Set(list.map(x => x.atelier))].join(", ") });
        }
      }
    } else if (!String(line.commentaire ?? "").trim()) errors.commentaire = "Commentaire obligatoire pour un composant sans OF";
    // RG05
    const q = num(line.qte);
    if (String(line.qte ?? "").trim() === "") errors.qte = "Quantité obligatoire";
    else if (q === null || !/^\s*\d+([.,]\d+)?\s*$/.test(String(line.qte))) errors.qte = "Nombre attendu";
    else if (q <= 0) errors.qte = "La quantité doit être positive";
    else if (!Number.isInteger(q) && !CFG.UNITES_DECIMALES.includes(line.unite)) errors.qte = "Décimales admises seulement en " + CFG.UNITES_DECIMALES.join(", ");
    if (!CFG.UNITES.includes(line.unite)) errors.unite = "Unité obligatoire";
    else if (res.uniteStock && res.uniteStock !== line.unite) alerts.push({ code: "RG10", msg: "Unité de stock : " + res.uniteStock });   // RG10
    if (!line.sansOF && A && O && !errors.of && !errors.article) {
      const k = A + "|" + O, others = Object.entries(ctx.lines || {}).filter(([id, l]) => id !== ctx.id && !l.supprime && !l.sansOF && norm(l.article) === A && norm(l.of) === O);
      // RG06 : dépassement de la qté prévue (qté consommée − qté réalisée), cumul de toutes les fiches ; sans détail ni commentaire obligatoire
      if (q > 0 && !errors.qte) {
        const msg = depassement(A, O, q, line.unite, ctx.lines, ctx.id); if (msg) alerts.push({ code: "RG06", msg });
      }
      // RG11
      const dup = others.find(([, l]) => norm(l.lot) === norm(line.lot) && norm(l.emplacement) === norm(line.emplacement));
      if (dup) alerts.push({ code: "RG11", msg: "Déjà compté par " + (dup[1].auteurNom || "?") + " le " + new Date(dup[1].creeLe).toLocaleString("fr-FR") });
    }
    res.ok = Object.keys(errors).length === 0;
    return res;
  }

  // ---------- couverture des OF (RG12) ----------
  function coverage(lines, justifs, ateliersCodes) {
    const countedOF = new Map();       // OF -> quantité
    const countedAt = new Map();       // atelier|OF -> quantité
    const parAtelier = {};
    for (const l of Object.values(lines || {})) {
      if (l.supprime) continue;
      const at = l.atelier;
      parAtelier[at] = parAtelier[at] || { lignes: 0, compteurs: new Set() };
      parAtelier[at].lignes++; parAtelier[at].compteurs.add(l.auteur);
      if (!l.sansOF && l.of) { const O = norm(l.of), k = at + "|" + O, q = num(l.qte) || 0; countedOF.set(O, (countedOF.get(O) || 0) + q); countedAt.set(k, (countedAt.get(k) || 0) + q); }
    }
    const out = {};
    const codes = new Set([...(ateliersCodes || []), ...idx.ofByAtelier.keys()]);
    for (const at of codes) {
      const m = idx.ofByAtelier.get(at) || new Map(), js = (justifs || {})[K(at)] || {};
      let comptes = 0, justifies = 0; const restants = [];
      for (const [of, arts] of m) {
        const fo = idx.fluxOf && idx.fluxOf.get(of);
        if (fo ? fo.ateliers.some(a => countedAt.has(a + "|" + of)) : idx.charge ? countedAt.has(at + "|" + of) : countedOF.has(of)) comptes++;
        else if (js[K(of)]) justifies++;
        else restants.push({ of, arts });
      }
      const attendus = m.size, pa = parAtelier[at] || { lignes: 0, compteurs: new Set() };
      out[at] = { attendus, comptes, justifies, restants, nbRestants: restants.length, taux: attendus ? (comptes + justifies) / attendus : null, lignes: pa.lignes, compteurs: pa.compteurs.size };
    }
    return { parAtelier: out, countedOF, countedAt };
  }

  // Qté prévue d'un OF dans son flux = qté consommée − qté réalisée (YListOFFerm).
  // La consommation de chaque composant est ramenée en pièces de l'OF (consommée ÷ lien, lien = besoin ÷ qté prévue de l'OF) ;
  // on retient le composant le plus avancé (tout ce qui a été lancé). Sans consommation : qté prévue − réalisée ; OF absent de YListOFFerm : reste de l'encours de charge.
  function prevueFlux(O, A, c) {
    const oi = idx.ofKey && idx.ofKey.get(A + "|" + O), comps = idx.comp && idx.comp.get(O);
    const r6 = x => Math.round(x * 1e6) / 1e6;
    if (oi) {
      if (ofMP(O)) return { q: r6(Math.max(0, (oi.qte || 0) - (oi.realise || 0))), source: "prévue − réalisée (matières premières)", qteOF: oi.qte };
      let lance = null;
      if (comps && oi.qte) for (const ci of comps.values()) if (ci.besoin > 0) { const l = ci.besoin / oi.qte, v = (ci.consommee || 0) / l; if (lance === null || v > lance) lance = v; }
      if (lance !== null) return { q: r6(Math.max(0, lance - (oi.realise || 0))), source: "consommée − réalisée", qteOF: oi.qte };
      return { q: r6(Math.max(0, (oi.qte || 0) - (oi.realise || 0))), source: "prévue − réalisée (sans consommation)", qteOF: oi.qte };
    }
    if (!c) return { q: 0, source: "", qteOF: null };
    const reste = c.ops.reduce((s, o) => s + (o.presente || 0), 0);
    return { q: r6(reste), source: "encours de charge (OF absent de YListOFFerm)", qteOF: c.prevue };
  }
  // Qté prévue d'une ligne : article de l'OF -> consommée − réalisée ; composant de l'OF -> consommée − réalisée × lien
  function prevueLigne(A, O) {
    if (idx.ofKey && idx.ofKey.has(A + "|" + O)) return prevueFlux(O, A).q;
    const cs = idx.comp && idx.comp.get(O);
    if (cs && cs.has(A)) return Math.max(0, attenduComposant(O, A).attendu);
    return null;
  }
  // date X3 : numéro de série Excel ou texte jj/mm/aaaa ; date nulle de Crystal Reports (négative) = pas de date
  function dateOf(v) {
    if (v === null || v === undefined || v === "") return null;
    if (typeof v === "number") return v > 1 ? new Date(Math.round((v - 25569) * 86400000)) : null;
    const m = String(v).trim().match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})/); if (m) return new Date(+(m[3].length === 2 ? "20" + m[3] : m[3]), m[2] - 1, +m[1]);
    const n = Number(String(v).replace(",", ".")); return isFinite(n) && n > 1 ? new Date(Math.round((n - 25569) * 86400000)) : null;
  }

  // ---------- cumul composant / article transformé ----------
  const pfDe = O => { const fo = idx.fluxOf && idx.fluxOf.get(O), l = idx.ofByOF && idx.ofByOF.get(O); return fo ? fo.article : l && l.length ? l[0].article : ""; };
  // Composant qui est le même article avant transformation : le seul composant de l'OF hors post-consommation,
  // sinon le seul de même racine (4 premiers caractères) que l'article. Les autres composants d'un assemblage ne sont jamais cumulés.
  function transforme(O) {
    if (idx.transf.has(O)) return idx.transf.get(O);
    const A = pfDe(O), cs = [...((idx.comp && idx.comp.get(O)) || new Map()).keys()].filter(C => C !== A && !excluOF(C, O));
    const rac = cs.filter(C => !estMP(C) && C.slice(0, 4) === A.slice(0, 4)), T = !A ? null : cs.length === 1 ? cs[0] : rac.length === 1 ? rac[0] : null;
    idx.transf.set(O, T); return T;
  }
  // Saisies par OF -> article (composant transformé compris) : quantité par atelier et détail. Même unité : addition directe ;
  // unités différentes : la quantité du composant est divisée par le lien (qté de composant pour une pièce).
  function saisiesParOF(lines) {
    const par = new Map(), out = new Map();
    for (const l of Object.values(lines || {})) if (l && !l.supprime && !l.sansOF && l.of && l.article && !ignore(l.article)) { const O = norm(l.of); if (!par.has(O)) par.set(O, []); par.get(O).push(l); }
    for (const [O, ls] of par) {
      const A = pfDe(O), T = transforme(O), pl = ls.find(l => norm(l.article) === A), uA = (pl && pl.unite) || (idx.art && (idx.art.get(A) || {}).u) || "UN", m = new Map();
      for (const l of ls) {
        const C = norm(l.article), comp = !!T && C === T, G = comp ? A : C, brut = num(l.qte) || 0, u = l.unite || uA; let q = brut, lien = null;
        if (comp && u !== uA) { lien = attenduComposant(O, C).lien || 1; q = brut / lien; }
        if (!m.has(G)) m.set(G, { article: G, parAt: new Map(), det: [] });
        const g = m.get(G); g.parAt.set(l.atelier, (g.parAt.get(l.atelier) || 0) + q);
        if (comp) g.det.push({ atelier: l.atelier, article: C, qte: brut, unite: u, lien, conv: Math.round(q * 1e6) / 1e6 });
      }
      out.set(O, m);
    }
    return out;
  }
  const resume = g => { const r6 = x => Math.round(x * 1e6) / 1e6; return { article: g.article, qte: r6([...g.parAt.values()].reduce((s, x) => s + x, 0)), det: g.det, parAtelier: [...g.parAt].map(([a, q]) => ({ atelier: a, qte: r6(q) })) }; };
  const pctEcart = (total, prevue) => prevue > 0 ? (total - prevue) / prevue * 100 : null;
  const pctTxt = p => { const v = Math.round(Math.abs(p) * 10) / 10; return v < 0.1 ? "moins de 0,1 %" : v.toLocaleString("fr-FR", { maximumFractionDigits: 1 }) + " %"; };
  const msgDep = p => p === null ? "Dépassement sur OF (quantité prévue nulle)" : `Dépassement de ${pctTxt(p)} sur OF`;
  const msgMoins = p => p === null ? "Écart par rapport à la quantité prévue" : `Écart de ${pctTxt(p)} par rapport à la quantité prévue`;
  // Message de dépassement d'une saisie, cumul de toutes les fiches compris ("" : pas de dépassement)
  function depassement(A, O, q, unite, lines, id) {
    const ls = Object.entries(lines || {}).filter(([k, l]) => k !== id && !l.supprime && !l.sansOF && l.of && norm(l.of) === O).map(([, l]) => l);
    ls.push({ article: A, of: O, qte: q, unite, atelier: "" });
    const m = saisiesParOF(ls).get(O), g = m.get(A) || m.get(pfDe(O)), prev = prevueLigne(g.article, O); if (prev === null) return "";
    const t = resume(g).qte; return t > limiteLigne(g.article, O, prev) + 1e-6 ? msgDep(pctEcart(t, prev)) : "";
  }

  // Recoupement par flux : pour chaque flux, OF comptés dans au moins un atelier du flux, qté comptée et OF non comptés
  function recoupementFlux(lines) {
    if (!idx.flux) return null;
    const parOF = saisiesParOF(lines);
    const r6 = x => Math.round(x * 1e6) / 1e6;
    const out = new Map();
    for (const [key, f] of idx.flux) {
      const ofs = f.ofs.map(O => {
        const fo = idx.fluxOf.get(O), m = parOF.get(O) || new Map(), ou = new Set(), articles = [];
        for (const g of m.values()) {
          for (const a of g.parAt.keys()) ou.add(a);
          const A = g.article, prevue = A === fo.article ? fo.prevue : prevueLigne(A, O);
          articles.push(Object.assign({ pf: A === fo.article, prevue, limite: limiteLigne(A, O, prevue) }, resume(g)));
        }
        articles.sort((a, b) => (b.pf - a.pf) || a.article.localeCompare(b.article));
        const pf = articles.find(x => x.pf), compte = f.ateliers.some(a => [...m.values()].some(g => g.parAt.has(a)));
        const ecarts = compte ? articles.filter(x => x.prevue !== null && Math.abs(x.qte - x.prevue) > 1e-6) : [];
        return { of: O, article: fo.article, prevue: fo.prevue, source: fo.source, qteOF: fo.qteOF, compte, qte: pf ? pf.qte : 0, ou: [...ou], articles, ecarts };
      }).sort((a, b) => a.of.localeCompare(b.of));
      out.set(key, { key, ateliers: f.ateliers, ofs, nonComptes: ofs.filter(x => !x.compte) });
    }
    return out;
  }

  // Tableau unique de la page Recoupement. Rien n'est calculé pour un flux tant que tous ses ateliers concernés n'ont pas terminé.
  // rows : OF non comptés, dépassements et écarts en moins (cumul article / OF comparé à la qté prévue) ; attente : flux non terminés.
  function tableauRecoupement(lines, estTermine) {
    const rec = recoupementFlux(lines); if (!rec) return null;
    const rows = [], detail = [], attente = new Map(), termines = new Set();
    const pret = (key, ats) => {
      if (ats.every(estTermine)) { termines.add(key); return true; }
      if (!attente.has(key)) attente.set(key, { key, ateliers: ats, n: 0 });
      attente.get(key).n++; return false;
    };
    const parAt = (ats, x) => { const q = new Map((x ? x.parAtelier : []).map(p => [p.atelier, p.qte]));
      return [...ats.map(a => ({ atelier: a, qte: q.get(a) || 0, horsFlux: false })), ...[...q].filter(([a]) => !ats.includes(a)).map(([a, v]) => ({ atelier: a, qte: v, horsFlux: true }))]; };
    const ajoute = (O, pfA, key, ats, x, type) => { const A = x ? x.article : pfA, pf = A === pfA;
      if (!pf) { const l = ateliersPour(A, O, ats); if (l.length) ats = l; }
      const r = { id: pf ? O : O + "|" + A, of: O, site: siteOF(O), article: A, pf, key, ateliers: ats, type, total: x ? x.qte : 0, prevue: x ? x.prevue : null, parAtelier: parAt(ats, x), det: x ? x.det : [] };
      r.pct = pctEcart(r.total, r.prevue); r.remarque = type === "dep" ? msgDep(r.pct) : type === "moins" ? msgMoins(r.pct) : type === "nc" ? "OF non compté – À vérifier !" : "Compté";
      detail.push(r); if (type !== "compte") rows.push(r); return r; };
    const juge = x => x.prevue === null ? "compte" : x.qte > x.limite + 1e-6 ? "dep" : x.qte < x.prevue - 1e-6 ? "moins" : "compte";
    for (const f of rec.values()) for (const o of f.ofs) {
      if (!pret(f.key, f.ateliers)) continue;
      const pf = o.articles.find(x => x.pf);
      if (!o.compte) ajoute(o.of, o.article, f.key, f.ateliers, pf, "nc").prevue = o.prevue;
      for (const x of o.articles) { const t = juge(x); if (o.compte || (t === "dep" && !x.pf)) ajoute(o.of, o.article, f.key, f.ateliers, x, t); }
    }
    // OF en cours saisis sans être attendus (consommé = réalisé, qté prévue nulle) : toute quantité est un dépassement
    const autres = [...saisiesParOF(lines)].filter(([O]) => !idx.fluxOf.has(O) && (idx.ofByOF.get(O) || []).length);
    for (const [O, m] of autres) {
      const o = idx.ofByOF.get(O)[0]; let ats = idx.fluxArticle(o.article, O, o.atelier)[0];
      if (!ats.length) ats = [...new Set([...m.values()].flatMap(g => [...g.parAt.keys()]))];
      const key = ats.join(" → "); if (!pret(key, ats)) continue;
      for (const g of m.values()) { const pv = prevueLigne(g.article, O), x = Object.assign({ prevue: pv, limite: limiteLigne(g.article, O, pv) }, resume(g));
        ajoute(O, o.article, key, ats, x, juge(x)); }
    }
    return { rows, detail, attente: [...attente.values()], termines };
  }

  // Détail des quantités prévues (page Suivi). Les composants de mêmes quantités que l'article de l'OF sont réunis sur sa ligne ;
  // un composant a sa propre ligne si ses quantités diffèrent ou s'il a été saisi. Les articles exclus (post-consommation) n'y sont pas.
  function detailPrevues(lines, estTermine) {
    if (!idx.flux) return null;
    const r6 = x => Math.round(x * 1e6) / 1e6, saisi = saisiesParOF(lines), out = [];
    const ofs = new Set([...idx.fluxOf.keys(), ...[...saisi.keys()].filter(O => (idx.ofByOF.get(O) || []).length)]);
    for (const O of ofs) {
      const fo = idx.fluxOf.get(O), o = fo ? { article: fo.article } : idx.ofByOF.get(O)[0], A = o.article, m = saisi.get(O) || new Map(), oi = idx.ofKey.get(A + "|" + O) || {};
      let ats = fo ? fo.ateliers : idx.fluxArticle(A, O, o.atelier)[0];
      if (!ats.length) ats = [...new Set([...m.values()].flatMap(g => [...g.parAt.keys()]))];
      const fini = ats.every(estTermine), key = ats.join(" → "), artMP = ofMP(O), ofVu = m.size > 0;
      const ajoute = (C, prevue, realisee, reste, formule, mp, reunis) => {
        const atsL = C && ateliersPour(C, O, ats).length ? ateliersPour(C, O, ats) : ats;
        const g = m.get(C || A), ma = g ? g.parAt : new Map(), total = r6([...ma.values()].reduce((s, x) => s + x, 0)), limite = limiteLigne(C || A, O, reste), vu = ma.size > 0;
        const statut = vu && total > limite + 1e-6 ? "Dépassement" : vu && total > reste + 1e-6 ? "Dans la tolérance" : vu && Math.abs(total - reste) <= 1e-6 ? "Conforme"
          : !fini ? (vu ? "Saisie en cours" : "Non saisi") : vu ? "Écart (en moins)" : reste <= 0 ? "Rien à compter" : ofVu || C ? "Non saisi" : "Non compté";
        out.push({ of: O, site: siteOF(O), article: A, composants: C ? [C] : reunis, key, ateliers: atsL, prevue: r6(prevue), realisee: r6(realisee), reste: r6(reste), formule, mp, tol: tolere(C || A, O) ? MP.tolerance : 0, det: g ? g.det : [], pct: vu ? pctEcart(total, reste) : null, total, vu, fini, ecart: vu || statut === "Non compté" ? r6(total - reste) : null, statut,
          parAtelier: [...atsL.map(a => ({ atelier: a, qte: ma.has(a) ? r6(ma.get(a)) : null, horsFlux: false })), ...[...ma].filter(([a]) => !atsL.includes(a)).map(([a, q]) => ({ atelier: a, qte: r6(q), horsFlux: true }))] });
      };
      const p = prevueFlux(O, A), eg = (x, y) => Math.abs(x - y) <= 1e-6, reunis = [], seuls = [], T = transforme(O);
      for (const C of (idx.comp.get(O) || new Map()).keys()) {
        if (C === A || excluOF(C, O)) continue;
        if (C === T) { reunis.push(C); continue; }     // même article avant transformation : cumulé avec l'article de l'OF
        const c = attenduComposant(O, C), pv = c.mp ? oi.qte || 0 : c.besoin || 0, meme = c.mp === artMP && eg(pv, oi.qte || 0) && eg(Math.max(0, c.attendu), p.q);
        if (meme && !m.has(C) && !exceptionOF(C, O)) reunis.push(C); else seuls.push([C, c, meme]);
      }
      // l'article n'a pas de ligne à lui si seul un composant de mêmes quantités a été saisi
      if (m.has(A) || !seuls.some(x => x[2])) ajoute("", oi.qte || 0, oi.realise || 0, p.q, p.source, artMP || (!!T && estMP(T)), reunis.sort());
      for (const [C, c] of seuls) {
        ajoute(C, c.mp ? oi.qte || 0 : c.besoin || 0, c.mp ? oi.realise || 0 : c.realiseLien, Math.max(0, c.attendu), c.mp ? "prévue − réalisée (matière première)" : "consommée − réalisée × lien", c.mp); }
    }
    return out.sort((a, b) => a.article.localeCompare(b.article) || a.of.localeCompare(b.of) || a.composants.join().localeCompare(b.composants.join()));
  }

  // OF en cours possibles pour un article (OF attendus + liens article / OF), atelier de la fiche en premier
  // Composant C de l'OF O : quantité attendue dans l'atelier = consommée (sortie sur l'OF) − réalisée × lien
  function attenduComposant(O, C) {
    const ci = idx.comp && idx.comp.get(O) && idx.comp.get(O).get(C); if (!ci) return null;
    const pf = idx.ofKey && idx.ofKey.get(ci.parent + "|" + O) || {};
    const lien = pf.qte > 0 && ci.besoin != null ? ci.besoin / pf.qte : 1;
    const realiseLien = (pf.realise || 0) * lien, mp = estMP(C);
    // matière première : qté prévue − qté réalisée de l'OF, sans le lien ; autre composant : consommée − réalisée × lien
    const attendu = mp ? (pf.qte || 0) - (pf.realise || 0) : (ci.consommee || 0) - realiseLien;
    return { parent: ci.parent, besoin: ci.besoin, consommee: ci.consommee || 0, lien, realiseLien, mp,
      attendu, limite: limiteLigne(C, O, Math.max(0, attendu)) };
  }
  // OF proposés à la saisie d'un article, pour un site à la fois (colonne G de YListOFFerm) : ses propres OF, puis ceux de ses articles parents.
  // Renvoie [{ site, ofs: [{ of, parent }] }], le site de l'atelier en premier ; parent = "" pour un OF de l'article lui-même.
  function ofsParSite(article, atelier) {
    const A = norm(article), sites = sitesAtelier(atelier), par = new Map(), vus = new Set();
    const add = (O, parent) => {
      if (vus.has(O) || !idx.ofByOF || !idx.ofByOF.has(O)) return;                       // OF « en cours » seulement
      const S = siteOF(O);
      // un OF de parent vient toujours du site de l'atelier ; un OF de l'article peut venir d'un autre site si son parcours passe par l'atelier
      if (sites.length && S && !sites.includes(S) && (parent || !ofAdmis(O, atelier))) return;
      vus.add(O); if (!par.has(S)) par.set(S, []); par.get(S).push({ of: O, parent });
    };
    ((idx.ofByArt && idx.ofByArt.get(A)) || []).forEach(O => add(O, ""));
    ((idx.lienByArt && idx.lienByArt.get(A)) || []).forEach(O => { const c = idx.comp && idx.comp.get(O) && idx.comp.get(O).get(A); if (c) add(O, c.parent); });
    const rang = S => { const n = sites.indexOf(S); return n >= 0 ? n : S === SITE_PRINCIPAL ? 50 : 99; };
    return [...par].map(([site, ofs]) => ({ site, ofs: ofs.sort((a, b) => a.parent.localeCompare(b.parent) || a.of.localeCompare(b.of)) })).sort((a, b) => rang(a.site) - rang(b.site) || a.site.localeCompare(b.site));
  }

  function search(q, limit = 12, atelier) {
    q = norm(q); if (q.length < 2) return [];
    const words = q.split(/\s+/), out = [];
    for (const [c, v] of idx.art) {
      if ((c.startsWith(q) || words.every(w => v.d.toUpperCase().includes(w) || c.includes(w))) && (!atelier || admis(c, atelier))) { out.push({ code: c, d: v.d }); if (out.length >= limit) break; }
    }
    return out;
  }

  return { chargerFichiers, ignore, lignesUtiles, ofAdmis, admis, motifSite, detecter, sitesAnnonces, dateExtraction, siteOF, exclu, connu, grp, listeSites, sitesAtelier, estSite, SITE_PRINCIPAL, transforme, saisiesParOF, depassement, msgDep, msgMoins, MP, setRegleMP, estMP, ofMP, limiteLigne, detailPrevues, estConcerne, prevueLigne, deriveCharge, recoupementFlux, tableauRecoupement, attenduComposant, setAteliers, ofsParSite, deriveOF, fold, TYPES, ORDER, load, data, meta, idx, guessMapping, buildRows, check, coverage, search, norm, num, loadInitial };
  }
  window.creerRef = creerRef;
  window.Ref = creerRef();
})();

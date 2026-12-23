/* =====================================================================
   Référentiels X3 : définition, chargement, index et règles de gestion
   ===================================================================== */
(function () {
  const CFG = window.APP_CONFIG;

  const TYPES = {
    articles: { label: "Articles", usage: "Contrôle du code, désignation et unité proposées", fields: [
      { k: "code", label: "Code article + version", req: true, guess: ["code article", "article", "code", "itmref", "reference", "référence"] },
      { k: "designation", label: "Désignation", req: true, guess: ["designation", "désignation", "libelle", "libellé", "itmdes"] },
      { k: "unite", label: "Unité de stock", req: false, guess: ["unite", "unité", "stu", "um", "unit"] }] },
    ofencours: { label: "OF en cours (YListOFFerm)", usage: "OF attendus par atelier, liens article / OF, composants des OF (fenêtre d'assemblage)", fields: [
      { k: "article", label: "Article parent", req: true, guess: ["article parent", "article"] },
      { k: "atelier", label: "Centre de charge (atelier)", req: true, guess: ["centre de charge", "atelier", "centre"] },
      { k: "of", label: "OF", req: true, guess: ["of", "numero of", "n° of", "mfgnum"] },
      { k: "situation", label: "Situation de l'OF (Flag Suivi)", req: true, guess: ["flag suivi", "situation", "statut"] },
      { k: "composant", label: "Composant", req: false, guess: ["composant"] },
      { k: "site", label: "Site de production", req: false, guess: ["site de prod", "site"] },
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
    encours: { label: "Stock encours X3", usage: "Rapprochement et alerte « manque saisie MAG »", fields: [
      { k: "article", label: "Article", req: true, guess: ["code article", "article", "itmref"] },
      { k: "of", label: "N° OF", req: true, guess: ["numero of", "numéro of", "of", "mfgnum", "lot"] },
      { k: "qte", label: "Quantité encours", req: true, guess: ["quantite", "quantité", "qte", "stock", "encours"] },
      { k: "site", label: "Site", req: false, guess: ["site", "stofcy"] }] },
    exclus: { label: "Articles exclus", usage: "Ligne refusée avec le motif (post-consommation…)", fields: [
      { k: "article", label: "Article", req: true, guess: ["code article", "article", "code", "itmref"] },
      { k: "motif", label: "Motif", req: false, guess: ["motif", "raison", "commentaire"] }] }
  };
  const ORDER = ["articles", "ofencours", "charge", "encours", "exclus"];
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
  function deriveOF(rows) {
    const ofs = new Map(), liens = new Set(), comps = new Map(), hors = new Map(), refus = new Map(), enc = new Set();
    for (const [a, at, of, sit, comp, site, prevue, realise, restante, besoin, conso] of rows) {
      const A = norm(a), O = norm(of), AT = String(at ?? "").trim(), C = norm(comp);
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
    return { ofs: [...ofs.values()], liens: [...liens].map(x => x.split("|")), comps: [...comps.values()], hors: [...hors.entries()], refus: [...refus.entries()] };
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
  async function rawData(t, m) {
    const parse = raw => typeof raw === "string" ? JSON.parse(raw) : (raw || []);
    if (Store.mode !== "firebase" || !window.indexedDB) return parse(await Store.get("referentiels/" + t + "/data"));
    const stamp = [CFG.FIREBASE && CFG.FIREBASE.projectId, m.dateImport, m.nbLignes, m.fichier].join("|");
    const c = await cacheGet(t);
    if (c && c.stamp === stamp) return parse(c.raw);
    const raw = await Store.get("referentiels/" + t + "/data");
    await cachePut(t, { stamp, raw });
    return parse(raw);
  }

  async function load(types) {
    types = types || ORDER;
    const wantOF = types.some(t => ["ofs", "liens", "ofencours"].includes(t));
    const simple = types.filter(t => !["ofs", "liens", "ofencours", "charge"].includes(t));
    await Promise.all(simple.map(async t => {
      const m = await Store.get("referentiels/" + t + "/meta");
      if (m) {
        data[t] = await rawData(t, m);
        meta[t] = m;
      } else {
        await loadInitial();
        data[t] = window.REF_INITIAL[t].rows; meta[t] = Object.assign({ initial: true }, window.REF_INITIAL[t].meta);
      }
    }));
    if (wantOF) {
      const m = await Store.get("referentiels/ofencours/meta");
      if (m) {
        Object.assign(data, deriveOF(await rawData("ofencours", m)));
        meta.ofencours = m;
      } else {
        await loadInitial();
        data.ofs = window.REF_INITIAL.ofs.rows; data.liens = window.REF_INITIAL.liens.rows; data.comps = []; data.hors = []; data.refus = [];
        meta.ofencours = Object.assign({ initial: true }, window.REF_INITIAL.ofs.meta);
      }
      meta.ofs = meta.liens = meta.ofencours;
      const mc = await Store.get("referentiels/charge/meta");
      if (mc) { data.charge = deriveCharge(await rawData("charge", mc)); meta.charge = mc; }
      else { data.charge = null; delete meta.charge; }
    }
    buildIndex(wantOF ? simple.concat(["ofs", "liens"]) : simple);
  }

  const idx = {};
  const pushTo = (m, k, v) => { if (!m.has(k)) m.set(k, []); m.get(k).push(v); };
  // Atelier = désignation regroupant un ou plusieurs centres de charge X3 (un seul superviseur)
  let groupMap = new Map();
  function setAteliers(list) {
    groupMap = new Map();
    for (const a of list || []) for (const c of (a.centres && a.centres.length ? a.centres : [a.code])) groupMap.set(String(c).trim(), a.code);
  }
  const grp = c => groupMap.get(c) || c;
  function buildIndex(types) {
    if (types.includes("articles")) { idx.art = new Map(); for (const [c, d, u] of data.articles) idx.art.set(norm(c), { d: String(d ?? ""), u: norm(u) }); }
    if (types.includes("ofs")) {
      idx.ofKey = new Map(); idx.ofByOF = new Map(); idx.ofByAtelier = new Map();
      for (const [of, a, at, q, st, de, re, rest, site] of data.ofs) {
        const O = norm(of), A = norm(a), CC = String(at ?? "").trim(), AT = grp(CC), Q = num(q) || 0;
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
      // Flux de fabrication (encours de charge) : ateliers traversés par chaque OF, dans l'ordre des opérations.
      // Qté prévue de l'OF (YListOFFerm) = qté consommée (ramenée en pièces) − qté réalisée ; un OF est attendu dans tous les ateliers de son flux.
      idx.fluxOf = null; idx.flux = null; idx.fluxByAtelier = null;
      if (idx.charge) {
        idx.fluxOf = new Map(); idx.flux = new Map(); idx.fluxByAtelier = new Map();
        for (const [O, c] of idx.charge) {
          const ats = [];
          for (const o of c.ops) if (o.atelier && !ats.includes(o.atelier)) ats.push(o.atelier);
          if (!ats.length) continue;
          const key = ats.join(" → "), p = prevueFlux(O, c);
          idx.fluxOf.set(O, { key, ateliers: ats, article: c.article, prevue: p.q, source: p.source, qteOF: p.qteOF });
          if (!idx.flux.has(key)) { idx.flux.set(key, { key, ateliers: ats, ofs: [] }); ats.forEach(a => { if (!idx.fluxByAtelier.has(a)) idx.fluxByAtelier.set(a, []); idx.fluxByAtelier.get(a).push(key); }); }
          idx.flux.get(key).ofs.push(O);
          for (const a of ats) {
            if (!idx.ofByAtelier.has(a)) idx.ofByAtelier.set(a, new Map());
            idx.ofByAtelier.get(a).set(O, [{ article: c.article, qte: p.qteOF, attendu: p.q, ops: "flux " + key, flux: key, statut: "", dernier: "", restante: null }]);
          }
        }
      }
    }
    if (types.includes("liens")) { idx.lien = new Set(); idx.lienByArt = new Map(); for (const [of, a] of data.liens) { idx.lien.add(norm(a) + "|" + norm(of)); pushTo(idx.lienByArt, norm(a), norm(of)); }
      if (idx.charge) for (const [O, c] of idx.charge) if (!idx.lien.has(c.article + "|" + O)) { idx.lien.add(c.article + "|" + O); pushTo(idx.lienByArt, c.article, O); } }
    if (types.includes("encours")) { idx.enc = new Map(); for (const [a, of, q, s] of data.encours) { const k = norm(a) + "|" + norm(of); const prev = idx.enc.get(k); idx.enc.set(k, { qte: (prev ? prev.qte : 0) + (num(q) || 0), site: s || (prev && prev.site) || "" }); } idx.encByArt = new Map(); for (const k of idx.enc.keys()) { const i = k.indexOf("|"); pushTo(idx.encByArt, k.slice(0, i), k.slice(i + 1)); } }
    if (types.includes("exclus")) { idx.excl = new Map(); for (const [a, m] of data.exclus) idx.excl.set(norm(a), m || "Article exclu"); }
  }

  // ---------- import ----------
  function guessMapping(type, headers) {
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
  function buildRows(type, file, mapping) {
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
      rows.push(out);
    });
    return { rows, rejets, ignores, kept, doublons };
  }

  // ---------- règles de gestion sur une ligne ----------
  function fmt(n) { return (Math.round(n * 1000) / 1000).toLocaleString("fr-FR"); }
  function check(line, ctx) {
    const errors = {}, alerts = [];
    const A = norm(line.article), O = norm(line.of);
    const res = { errors, alerts, designation: "", uniteStock: "" };
    if (!String(line.lot ?? "").trim()) errors.lot = "Lot obligatoire";
    if (!String(line.emplacement ?? "").trim()) errors.emplacement = "Emplacement obligatoire";
    if (!A) errors.article = "Code obligatoire";
    else {
      const art = idx.art.get(A);
      if (!art) errors.article = "Code inconnu";                                     // RG01
      else { res.designation = art.d; res.uniteStock = art.u; }
      if (idx.excl.has(A)) errors.article = "Article exclu : " + idx.excl.get(A);      // RG02
    }
    if (!line.sansOF) {
      if (!O) errors.of = "OF obligatoire";
      else if (idx.ofKnown && !idx.ofKnown.has(O)) errors.of = "OF inexistant";
      else if (A && !errors.article) {
        if (idx.ofHors && idx.ofHors.has(O)) alerts.push({ code: "HORS", msg: idx.ofHors.get(O) });
        const k = A + "|" + O;
        if (!(idx.ofKey.has(k) || idx.lien.has(k) || idx.enc.has(k))) errors.of = "L'OF ne correspond pas à cet article";   // RG03
        else if (idx.charge) {
          const fo = idx.fluxOf && idx.fluxOf.get(O);
          if (!fo) alerts.push({ code: "RG04", msg: "OF sans opération restante dans l'encours de charge" });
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
      // RG06
      const ofi = idx.ofKey.get(k);
      if (ofi && ofi.qte > 0 && q > 0 && !errors.qte) {
        const cum = others.reduce((s, [, l]) => s + (num(l.qte) || 0), 0) + q;
        if (cum > ofi.qte) {
          const pct = (cum - ofi.qte) / ofi.qte * 100;
          alerts.push({ code: "RG06", msg: `Dépassement ${fmt(pct)} % (cumul ${fmt(cum)} / OF ${fmt(ofi.qte)})` });
          if (pct > CFG.SEUIL_COMMENTAIRE_DEPASSEMENT && ctx.exigerCommentaire !== false && !String(line.commentaire ?? "").trim()) errors.commentaire = `Commentaire obligatoire : dépassement > ${CFG.SEUIL_COMMENTAIRE_DEPASSEMENT} %`;
        }
      }
      // RG09
      const e = idx.enc.get(k);
      if (e && e.qte < 0) alerts.push({ code: "RG09", msg: "À vérifier : manque saisie MAG (encours X3 " + fmt(e.qte) + ")" });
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
  function prevueFlux(O, c) {
    const oi = idx.ofKey && idx.ofKey.get(c.article + "|" + O), comps = idx.comp && idx.comp.get(O);
    const r6 = x => Math.round(x * 1e6) / 1e6;
    if (oi) {
      let lance = null;
      if (comps && oi.qte) for (const ci of comps.values()) if (ci.besoin > 0) { const l = ci.besoin / oi.qte, v = (ci.consommee || 0) / l; if (lance === null || v > lance) lance = v; }
      if (lance !== null) return { q: r6(Math.max(0, lance - (oi.realise || 0))), source: "consommée − réalisée", qteOF: oi.qte };
      return { q: r6(Math.max(0, (oi.qte || 0) - (oi.realise || 0))), source: "prévue − réalisée (sans consommation)", qteOF: oi.qte };
    }
    const reste = c.ops.reduce((s, o) => s + (o.presente || 0), 0);
    return { q: r6(reste), source: "encours de charge (OF absent de YListOFFerm)", qteOF: c.prevue };
  }

  // Recoupement par flux : pour chaque flux, OF comptés dans au moins un atelier du flux, qté comptée et OF non comptés
  function recoupementFlux(lines) {
    if (!idx.flux) return null;
    const cpt = new Map();   // atelier|OF -> qté
    for (const l of Object.values(lines || {})) if (!l.supprime && !l.sansOF && l.of) { const k = l.atelier + "|" + norm(l.of); cpt.set(k, (cpt.get(k) || 0) + (num(l.qte) || 0)); }
    const out = new Map();
    for (const [key, f] of idx.flux) {
      const ofs = f.ofs.map(O => {
        const fo = idx.fluxOf.get(O); let q = 0, n = 0; const ou = [];
        for (const a of f.ateliers) if (cpt.has(a + "|" + O)) { q += cpt.get(a + "|" + O); n++; ou.push(a); }
        return { of: O, article: fo.article, prevue: fo.prevue, source: fo.source, qteOF: fo.qteOF, compte: n > 0, qte: Math.round(q * 1e6) / 1e6, ou };
      }).sort((a, b) => a.of.localeCompare(b.of));
      out.set(key, { key, ateliers: f.ateliers, ofs, nonComptes: ofs.filter(x => !x.compte) });
    }
    return out;
  }

  // OF en cours possibles pour un article (OF attendus + stock encours X3 + liens article / OF), atelier de la fiche en premier
  // Composant C de l'OF O : quantité attendue dans l'atelier = consommée (sortie sur l'OF) − réalisée × lien
  function attenduComposant(O, C) {
    const ci = idx.comp && idx.comp.get(O) && idx.comp.get(O).get(C); if (!ci) return null;
    const pf = idx.ofKey && idx.ofKey.get(ci.parent + "|" + O) || {};
    const lien = pf.qte > 0 && ci.besoin != null ? ci.besoin / pf.qte : 1;
    const realiseLien = (pf.realise || 0) * lien;
    return { parent: ci.parent, besoin: ci.besoin, consommee: ci.consommee || 0, lien, realiseLien, attendu: (ci.consommee || 0) - realiseLien };
  }
  // opts.composants === false (atelier sans assemblage) : seulement les OF de l'article lui-même,
  // pas les OF des produits finis dont l'article est un composant
  function ofsFor(article, atelier, opts) {
    const A = norm(article), seen = new Map();
    const add = O => { if (!seen.has(O)) { const oi = idx.ofKey && idx.ofKey.get(A + "|" + O), e = idx.enc && idx.enc.get(A + "|" + O);
      const ci = idx.comp && idx.comp.get(O) && idx.comp.get(O).get(A), ch = idx.charge && idx.charge.get(O);
      const fo = idx.fluxOf && idx.fluxOf.get(O), flux = fo && fo.article === A ? fo : null;
      let at = oi ? oi.atelier : (((idx.ofByOF && idx.ofByOF.get(O)) || [])[0] || {}).atelier || "";
      if (flux) at = flux.ateliers.includes(atelier) ? atelier : (flux.ateliers.find(a => !(opts && opts.estAssemblage && opts.estAssemblage(a))) || flux.ateliers[0]);
      seen.set(O, { of: O, atelier: at, qteOF: oi ? oi.qte : ch ? ch.prevue : null, restante: oi ? oi.restante : null, stock: e ? e.qte : null, attendu: !!oi || !!ch, dernier: oi ? oi.dernier : "",
        parent: ci ? ci.parent : "", attenduAtelier: ci ? attenduComposant(O, A).attendu : null, flux, propre: !!oi || !!(ch && ch.article === A) }); } };
    ((idx.chargeByArt && idx.chargeByArt.get(A)) || []).forEach(add);
    ((idx.ofByArt && idx.ofByArt.get(A)) || []).forEach(add);
    const ok = O => !idx.ofKnown || idx.ofByOF.has(O) || !!(idx.charge && idx.charge.has(O));     // OF « en cours » seulement
    ((idx.encByArt && idx.encByArt.get(A)) || []).filter(ok).forEach(add);
    ((idx.lienByArt && idx.lienByArt.get(A)) || []).filter(ok).forEach(add);
    let list = [...seen.values()];
    if (opts && opts.composants === false) {
      // atelier sans assemblage : OF dont l'article saisi est le produit de l'OF, et pas attendus seulement en assemblage
      const estAss = opts.estAssemblage || (() => false);
      const ofArticles = O => { const s = new Set(((idx.ofByOF && idx.ofByOF.get(O)) || []).map(x => x.article)); const c = idx.charge && idx.charge.get(O); if (c) s.add(c.article); return s; };
      const ofAteliers = O => { const fo = idx.fluxOf && idx.fluxOf.get(O);
        if (fo) return fo.ateliers;
        return [...new Set(((idx.ofByOF && idx.ofByOF.get(O)) || []).map(x => x.atelier).filter(Boolean))]; };
      const n = list.length;
      list = list.filter(x => {
        const arts = ofArticles(x.of);
        if (arts.size ? !arts.has(A) : !!x.parent) return false;          // OF d'un produit fini dont l'article est composant
        const ats = ofAteliers(x.of);
        return !(ats.length && ats.every(estAss));                       // OF attendu seulement dans un atelier d'assemblage
      });
      list.masques = n - list.length;
    }
    return list.sort((a, b) => ((b.atelier === atelier) - (a.atelier === atelier)) || (b.attendu - a.attendu) || ((b.stock || 0) - (a.stock || 0)) || a.of.localeCompare(b.of));
  }

  function search(q, limit = 12) {
    q = norm(q); if (q.length < 2) return [];
    const words = q.split(/\s+/), out = [];
    for (const [c, v] of idx.art) {
      if (c.startsWith(q) || words.every(w => v.d.toUpperCase().includes(w) || c.includes(w))) { out.push({ code: c, d: v.d }); if (out.length >= limit) break; }
    }
    return out;
  }

  window.Ref = { deriveCharge, recoupementFlux, attenduComposant, setAteliers, ofsFor, deriveOF, fold, TYPES, ORDER, load, data, meta, idx, guessMapping, buildRows, check, coverage, search, norm, num, loadInitial };
})();

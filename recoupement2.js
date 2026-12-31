/* Deuxième recoupement : même saisies (Firebase, lecture seule), nouveaux fichiers X3 lus dans la page, flux tirés de l'encours de charge.
   Comparaison ligne à ligne avec le premier recoupement et export Excel consolidé. Cette page n'écrit jamais dans Firebase. */
(async function () {
  // aucune écriture possible depuis cette page
  ["set", "update", "push", "remove"].forEach(f => { if (Store[f]) Store[f] = () => Promise.reject(new Error("La page Deuxième recoupement est en lecture seule.")); });
  const V = "?v=4.4.0", { $, $$, esc, fmtN, fmtQ, fmtDate, fmtDay, toast } = App;
  const ctx = await App.boot({ page: "recoupement2", roles: ["admin", "planification"] });
  const C = ctx.campagne, msg = (t, c = "warn") => { $("#msg").innerHTML = t ? `<div class="msg ${c}">${t}</div>` : ""; };
  if (!C) return msg("Aucune campagne d'inventaire n'est ouverte.");
  if (typeof creerRef !== "function") return msg("Le fichier ref.js en ligne n'est pas à jour : remplacez-le par celui de la version 4.3.0, puis faites Ctrl+F5.", "err");
  const base = `campagnes/${C.id}`, nom = a => ctx.atelierLabel(a), fluxTxt = ats => ats.map(nom).join(" → ");
  const r3 = x => x === null || x === undefined ? null : Math.round(x * 1000) / 1000, eg = (a, b) => (a === null || a === undefined ? null : a) === (b === null || b === undefined ? null : b) || (a != null && b != null && Math.abs(a - b) <= 1e-6);
  const pause = () => new Promise(r => setTimeout(r, 20));

  // ---------- 1. fichiers ----------
  let fichiers = [], serie = 0, OF = null, derive = false, R = null, occupe = false;
  let W; try { W = new Worker("recoupement2-lecture.js" + V); } catch (e) { return msg("La lecture des fichiers ne peut pas démarrer (" + esc(e.message) + "). Ouvrez la page par l'adresse du site, et non depuis un fichier enregistré sur l'ordinateur.", "err"); }
  W.onerror = e => { fichiers.forEach(f => { if (!f.lu) { f.lu = true; f.erreur = "lecture impossible"; } }); dessiner(); msg("Lecture des fichiers impossible : " + esc(e.message || "le script de lecture n'est pas chargé") + ". Vérifiez que tous les fichiers du site sont en ligne, puis faites Ctrl+F5.", "err"); };
  W.onmessage = ({ data: m }) => {
    if (m.id === undefined) { derive = false; OF = m.of; if (m.erreur) msg("YListOFFerm : " + esc(m.erreur), "err"); if (OF) OF.site = new Map(OF.sites); fichiers.forEach(devinerSite); return dessiner(); }
    const f = fichiers.find(x => x.id === m.id); if (!f) return;
    if (m.avance !== undefined) { f.avance = m.avance; f.n = m.lignes; const e = $(`[data-f="${f.id}"] .av2`); if (e) e.innerHTML = barre(f); return; }
    f.lu = true; if (m.erreur) f.erreur = m.erreur; else { f.r = m.ok; if (f.r.type === "ofencours") demanderDerive(); else devinerSite(f); }
    dessiner();
  };
  const barre = f => `Lecture… ${f.n ? fmtN(f.n) + " lignes" : ""}<div class="r2-barre"><i style="width:${Math.round((f.avance || 0) * 100)}%"></i></div>`;
  function demanderDerive() { derive = true; W.postMessage({ deriver: true }); }
  // l'encours de charge n'a pas de colonne Site : site de la majorité de ses OF dans YListOFFerm
  function devinerSite(f) {
    if (!f.r || f.r.type !== "charge" || f.manuel) return;
    const n = {}; if (OF) for (const [O] of f.r.ofs) { const S = OF.site.get(O); if (S) n[S] = (n[S] || 0) + 1; }
    const l = Object.entries(n).sort((a, b) => b[1] - a[1]); f.site = l.length ? l[0][0] : ""; f.communs = l.reduce((s, x) => s + x[1], 0);
  }
  const sitesOF = () => OF ? [...new Set(OF.ofs.map(o => o[8]).filter(Boolean))].sort() : [];
  function ajouter(liste) { for (const file of liste) { const f = { id: ++serie, file, nom: file.name }; fichiers.push(f); W.postMessage({ lire: file, id: f.id }); } perime(); dessiner(); }
  function perime() { if (R) { R = null; $$("#tabs button").forEach((b, i) => { if (i) b.disabled = true; }); $("#synthese").classList.add("hidden"); $("#xl0").classList.add("hidden"); $("#etat").textContent = "Les fichiers ont changé : relancez le calcul."; } }
  $("#files").onchange = e => { ajouter([...e.target.files]); e.target.value = ""; };
  const zone = $("#zone"); ["dragover", "dragenter"].forEach(x => zone.addEventListener(x, e => { e.preventDefault(); zone.classList.add("on"); })); ["dragleave", "drop"].forEach(x => zone.addEventListener(x, e => { e.preventDefault(); zone.classList.remove("on"); }));
  zone.addEventListener("drop", e => ajouter([...e.dataTransfer.files]));
  const charges = () => fichiers.filter(f => f.r && f.r.type === "charge"), ylists = () => fichiers.filter(f => f.r && f.r.type === "ofencours"), prixF = () => fichiers.filter(f => f.r && f.r.type === "pmp");
  const TYPE = { ofencours: "YListOFFerm", charge: "Encours de charge", pmp: "Prix (PMP)" }, sitesPrix = f => Object.keys(f.r.sites).sort().join(", ") || f.site || "";
  function dessiner() {
    const S = sitesOF();
    $("#liste").innerHTML = fichiers.length ? `<table class="t"><thead><tr><th class="l">Fichier</th><th>Type</th><th>Site</th><th>Date d'extraction</th><th class="n">Lignes</th><th class="l">État</th><th></th></tr></thead><tbody>${fichiers.map(f => { const r = f.r;
      const site = !r ? "" : r.type === "ofencours" || (r.type === "pmp" && Object.keys(r.sites).length) ? esc(Object.keys(r.sites).sort().join(", ")) : `<select data-site="${f.id}" aria-label="Site de ${esc(f.nom)}"><option value="">À choisir</option>${[...new Set([...S, ...(f.site ? [f.site] : [])])].map(x => `<option ${x === f.site ? "selected" : ""}>${esc(x)}</option>`).join("")}</select>`;
      const etat = f.erreur ? `<span class="chip err">Refusé : ${esc(f.erreur)}</span>` : !f.lu ? `<span class="av2">${barre(f)}</span>` : `<span class="chip ok">Lu</span>${r.rejets ? ` <small class="muted" title="${esc(Object.entries(r.motifs).map(([m, n]) => m + " : " + n).join("\n"))}">${fmtN(r.rejets)} ligne(s) ignorée(s) : ${esc(Object.keys(r.motifs).slice(0, 2).join(" ; "))}</small>` : ""}${r.type === "charge" ? `<br><small class="muted">${fmtN(r.ofs.length)} OF${OF ? `, dont ${fmtN(f.communs || 0)} dans YListOFFerm` : ""}</small>` : r.type === "pmp" ? `<br><small class="muted">${fmtN(r.prix.length)} prix, colonne « ${esc(r.colonne)} »${r.double ? ` ; ${fmtN(r.double)} article(s) avec deux prix : le dernier est retenu` : ""}</small>` : `<br><small class="muted">${esc(Object.entries(r.situations).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([s, n]) => `${s} : ${fmtN(n)}`).join(" · "))}</small>`}`;
      return `<tr data-f="${f.id}"><td class="l">${esc(f.nom)}</td><td>${r ? TYPE[r.type] : ""}</td><td>${site}</td><td>${r && r.date ? esc(fmtDay(r.date)) : ""}</td><td class="n">${r ? fmtN(r.lignes) : ""}</td><td class="l">${etat}</td><td><button class="b" data-x="${f.id}" aria-label="Retirer ${esc(f.nom)}">Retirer</button></td></tr>`; }).join("")}</tbody></table>` : "";
    const enCours = fichiers.some(f => !f.lu) || derive, ch = charges(), sans = OF ? S.filter(x => !ch.some(f => f.site === x)) : [], nSite = x => new Set(OF.ofs.filter(o => o[8] === x).map(o => o[0])).size, aChoisir = [...ch, ...prixF().filter(f => !Object.keys(f.r.sites).length)].filter(f => !f.site);
    $("#manque").innerHTML = !fichiers.length || enCours ? "" : (!ylists().length ? '<div class="msg warn">Ajoutez le fichier YListOFFerm.</div>' : "") + (!ch.length ? '<div class="msg warn">Ajoutez au moins un encours de charge.</div>' : "") + (aChoisir.length && OF ? `<div class="msg warn">Choisissez le site de : ${aChoisir.map(f => esc(f.nom)).join(", ")}.</div>` : "")
      + (OF && ch.length && sans.length ? `<div class="msg warn">Sites sans encours de charge : <b>${sans.map(x => `${esc(x)} (${fmtN(nSite(x))} OF en cours)`).join(", ")}</b>. Le flux de ces OF viendra des seuls centres de charge de YListOFFerm. Ajoutez les fichiers manquants, ou lancez le calcul ainsi.</div>` : "")
      + (OF && ch.length && !prixF().length ? '<div class="msg">Aucun fichier de prix (Site, Article, PMP) : les écarts ne seront pas valorisés.</div>' : "");
    // raison affichée à côté du bouton tant qu'il est désactivé
    const raison = occupe ? "" : enCours ? "Lecture des fichiers en cours…" : !fichiers.length ? "Bouton désactivé : ajoutez d'abord YListOFFerm et les encours de charge." : !OF ? "Bouton désactivé : YListOFFerm manque ou n'a pas pu être lu." : !ch.length ? "Bouton désactivé : aucun encours de charge lu." : aChoisir.length ? "Bouton désactivé : choisissez le site de chaque fichier." : "";
    $("#raison").textContent = raison; $("#go").disabled = occupe || !!raison;
  }
  $("#liste").addEventListener("change", e => { const id = e.target.dataset.site; if (!id) return; const f = fichiers.find(x => x.id === +id); f.site = e.target.value; f.manuel = true; perime(); dessiner(); });
  $("#liste").addEventListener("click", e => { const id = e.target.dataset.x; if (!id) return; const f = fichiers.find(x => x.id === +id); fichiers = fichiers.filter(x => x !== f); W.postMessage({ retirer: f.id }); if (f.r && f.r.type === "ofencours") demanderDerive(); perime(); dessiner(); });

  // ---------- 2. calcul ----------
  const R2 = creerRef();
  const RES = { compte: ["ok", "Conforme"], tol: ["ok", "Dans la tolérance"], dep: ["err", "Dépassement"], moins: ["warn", "Écart en moins"], nc: ["err", "Non compté"], hf: ["warn", "Compté hors flux seulement"] };
  const ORD = { dep: 0, nc: 1, hf: 2, moins: 3, tol: 4, compte: 5 };
  function lignesDe(ref, t) {                              // toutes les lignes d'un recoupement, conformes comprises
    return new Map(t.detail.map(r => {
      const oi = ref.idx.ofKey.get(r.article + "|" + r.of) || {}, ci = r.pf ? null : ((ref.idx.comp.get(r.of) || new Map()).get(r.article) || null), fo = ref.idx.fluxOf.get(r.of);
      const ecart = r.prevue === null ? null : r3(r.total - r.prevue), res = r.type === "nc" && r.total > 0 ? "hf" : r.type === "compte" && ecart ? "tol" : r.type;
      return [r.of + "|" + r.article, { of: r.of, article: r.article, pf: r.pf, site: r.site, ateliers: r.ateliers, key: r.key, origine: fo ? fo.origine : "OF sans quantité prévue", prevue: r3(r.prevue), total: r3(r.total), ecart, pct: r.prevue > 0 ? Math.round((r.total - r.prevue) / r.prevue * 1000) / 10 : null, res, remarque: r.remarque,
        parAtelier: r.parAtelier, det: r.det, qteOF: r.pf ? r3(oi.qte ?? null) : null, realise: r.pf ? r3(oi.realise ?? null) : null, besoin: ci ? r3(ci.besoin) : null, consommee: ci ? r3(ci.consommee) : null }];
    }));
  }
  // pourquoi une ligne n'est pas dans un recoupement
  function motif(ref, O, A, terminee) {
    const l = ref.idx.ofByOF.get(O);
    if (!l) return ref.idx.ofHors.has(O) ? ref.idx.ofHors.get(O) : ref.idx.ofRefus.has(O) ? `OF « ${ref.idx.ofRefus.get(O)} »` : "OF absent de YListOFFerm";
    const P = l[0].article, S = ref.siteOF(O);
    if (P === A) {
      if (ref.exclu(A, [S], "")) return "Article exclu (post-consommation)";
      const fo = ref.idx.fluxOf.get(O); if (fo) return fo.ateliers.every(terminee) ? "Seuls des composants de l'OF ont été saisis" : "Flux en attente : atelier non terminé";
      return ref.prevueLigne(A, O) > 0 ? "Aucun atelier du flux n'est concerné par l'inventaire" : "Quantité prévue nulle et aucune saisie";
    }
    if (!((ref.idx.comp.get(O) || new Map()).has(A))) return `L'OF a pour article ${P} et ne contient pas ${A}`;
    return ref.transforme(O) === A ? "Composant cumulé avec l'article de l'OF" : "Composant sans ligne propre";
  }
  const DIFF = { s1: "Seulement dans le 1er", s2: "Seulement dans le 2e", prevue: "Quantité prévue", total: "Quantité saisie retenue", flux: "Flux", site: "Site", res: "Résultat" };
  function comparer(A, B, fini1) {
    const out = [];
    for (const k of new Set([...A.keys(), ...B.keys()])) {
      const a = A.get(k), b = B.get(k), x = a || b, d = [], cause = [];
      if (!b) { d.push("s1"); cause.push("2e : " + motif(R2, x.of, x.article, () => true)); }
      else if (!a) { d.push("s2"); cause.push("1er : " + motif(Ref, x.of, x.article, fini1)); }
      else {
        if (!eg(a.prevue, b.prevue)) { d.push("prevue"); const t = (n, u, v) => { if (!eg(u, v)) cause.push(`${n} : ${fmtQ(u ?? 0)} → ${fmtQ(v ?? 0)}`); };
          t("Qté de l'OF", a.qteOF, b.qteOF); t("Qté réalisée", a.realise, b.realise); t("Qté besoin", a.besoin, b.besoin); t("Qté consommée", a.consommee, b.consommee);
          const lance = r => r.pf && r.prevue > 0 ? r3(r.prevue + (r.realise || 0)) : null; if (a.pf && b.pf && lance(a) !== null && lance(b) !== null) t("Qté lancée (consommée ÷ lien)", lance(a), lance(b)); }
        if (!eg(a.total, b.total)) { d.push("total"); cause.push("Cumul article et composant différent"); }
        if (a.key !== b.key) d.push("flux"); if (a.site !== b.site) d.push("site"); if (a.res !== b.res) d.push("res");
      }
      const f1 = a ? a.ateliers : [], f2 = b ? b.ateliers : [], retires = b && a ? f1.filter(y => !f2.includes(y)) : [], ajoutes = b && a ? f2.filter(y => !f1.includes(y)) : [];
      const nature = !d.includes("flux") ? "" : ajoutes.length ? (retires.length ? "Ateliers ajoutés et retirés" : "Ateliers ajoutés") : retires.length ? "Ateliers retirés" : "Ordre différent";
      const dif = (u, v) => a && b && u !== null && v !== null ? r3(v - u) : null;
      out.push({ k, of: x.of, article: x.article, pf: x.pf, a, b, d, cause: [...new Set(cause)].join(" ; "), retires, ajoutes, nature, dPrevue: a && b ? dif(a.prevue, b.prevue) : null, dTotal: a && b ? dif(a.total, b.total) : null, dEcart: a && b ? dif(a.ecart, b.ecart) : null, dValeur: a && b && a.valeur !== null && b.valeur !== null ? r2(b.valeur - a.valeur) : null });
    }
    const poids = r => r.d.includes("s1") || r.d.includes("s2") ? 0 : r.d.includes("res") ? 1 : r.d.includes("prevue") || r.d.includes("total") ? 2 : r.d.includes("site") ? 3 : r.d.includes("flux") ? 4 : 5;
    return out.sort((x, y) => poids(x) - poids(y) || x.article.localeCompare(y.article) || x.of.localeCompare(y.of));
  }

  const r2 = x => Math.round(x * 100) / 100;
  // ateliers d'une ligne : ceux de son flux et ceux où elle a été saisie
  const ateliersDe = x => x ? [...x.ateliers, ...x.parAtelier.filter(p => p.qte).map(p => p.atelier)] : [];
  // Composants saisis sans OF : OF en cours du même article et leur état dans le deuxième recoupement.
  // Un OF non compté qui n'y figurait pas (flux hors des ateliers concernés) y est ajouté. Aucune quantité n'est affectée.
  function rapprocherSansOF(lignes, L2, enCours, siteDe, centresDe) {
    const par = new Map(), ofsDe = new Map();
    for (const [O, A] of enCours) { if (!ofsDe.has(A)) ofsDe.set(A, []); ofsDe.get(A).push(O); }
    for (const l of Object.values(R2.lignesUtiles(lignes))) if (l && !l.supprime && l.sansOF && l.article) {
      const A = R2.norm(l.article), u = l.unite || "UN", q = R2.num(l.qte) || 0; if (!par.has(A)) par.set(A, { article: A, unites: new Map(), parAt: new Map(), notes: new Set() });
      const g = par.get(A), k = l.atelier + "|" + u; g.unites.set(u, (g.unites.get(u) || 0) + q); g.parAt.set(k, (g.parAt.get(k) || 0) + q); if (l.commentaire) g.notes.add(l.commentaire);
    }
    for (const g of par.values()) {
      const A = g.article, sites = [...g.parAt.keys()].map(k => R2.sitesAtelier(k.split("|")[0])), tous = sites.some(x => !x.length), ok = new Set(sites.flat());       // jamais un OF d'un site étranger à l'atelier
      g.ofs = []; g.n = 0;
      for (const O of ofsDe.get(A) || []) {
        const S = siteDe.get(O) || ""; if (!tous && S && !ok.has(S)) continue; g.n++;
        let x = L2.get(O + "|" + A); const q = r3(R2.prevueLigne(A, O) || 0), oi = R2.idx.ofKey.get(A + "|" + O) || {};
        if (!x && q > 0 && !R2.exclu(A, [S], "")) { x = { of: O, article: A, pf: true, site: S, ateliers: [], key: "", hors: centresDe(O), origine: "ajouté : composant saisi sans OF", prevue: q, total: 0, ecart: -q, pct: -100, res: "nc", remarque: "OF non compté – À vérifier !", parAtelier: [], det: [], qteOF: r3(oi.qte ?? null), realise: r3(oi.realise ?? null), besoin: null, consommee: null, ajoute: true }; L2.set(O + "|" + A, x); }
        if (x && x.res === "nc") g.ofs.push(x);
      }
      g.ofs.sort((a, b) => a.of.localeCompare(b.of)); g.prevue = r3(g.ofs.reduce((t, x) => t + (x.prevue || 0), 0));
      const uA = (R2.idx.art.get(A) || {}).u || "UN"; g.qte = g.unites.size === 1 && g.unites.has(uA) ? r3(g.unites.get(uA)) : null;                                 // comparable seulement dans l'unité de l'article
      g.qteV = g.qte ?? (R2.estMP(A) && g.unites.size === 1 ? r3([...g.unites.values()][0]) : null);                                // matière première : le PMP suit son unité de saisie (KG…)
      g.reste = g.ofs.length && g.qte !== null ? r3(g.prevue - g.qte) : null; g.unTxt = [...g.unites].map(([u, q]) => `${fmtQ(r3(q))} ${u}`).join(" + "); g.site = !tous && ok.size === 1 ? [...ok][0] : g.ofs.length ? g.ofs[0].site : "";
      g.etat = g.ofs.length ? "nc" : g.n ? "compte" : "aucun";
      for (const x of g.ofs) x.sans = `${g.unTxt} saisi sans OF (${[...new Set([...g.parAt.keys()].map(k => nom(k.split("|")[0])))].join(", ")})${g.ofs.length > 1 ? `, à répartir entre ${g.ofs.length} OF` : ""}`;
    }
    return [...par.values()].sort((a, b) => ["nc", "compte", "aucun"].indexOf(a.etat) - ["nc", "compte", "aucun"].indexOf(b.etat) || a.article.localeCompare(b.article));
  }
  const ETAT = { nc: ["err", "OF non comptés trouvés"], compte: ["", "OF en cours, aucun « non compté »"], aucun: ["warn", "Aucun OF en cours pour cet article"] };

  async function calculer() {
    occupe = true; dessiner(); msg(""); const etat = async t => { $("#etat").textContent = t; await pause(); };
    try {
      await etat("Premier recoupement : lecture des saisies et des référentiels…");
      const [lignesBrutes, clotures, remarques, fiches] = await Promise.all(["lignes", "clotures", "remarquesFlux", "fiches"].map(x => Store.get(`${base}/${x}`))); const lignes = lignesBrutes || {};
      await Ref.load(["articles", "ofs", "liens", "exclus"]);
      if (!Ref.idx.flux) throw new Error("le premier recoupement n'est pas disponible (référentiels YListOFFerm et GAMMEFAB absents)");
      const clos = a => !!((clotures || {})[K(a)] && clotures[K(a)].statut === "cloture"), t1 = Ref.tableauRecoupement(lignes, clos);
      await etat("Deuxième recoupement : flux par OF et calcul…");
      R2.setAteliers(ctx.ateliers); R2.setRegleMP(C);
      const ano = [], add = (type, site, of, article, detail) => ano.push({ type, site: site || "", of: of || "", article: article || "", detail: detail || "" });
      const siteDe = new Map(OF.site), enCours = new Map(OF.ofs.map(o => [o[0], o[1]])), hors = new Map(OF.hors), refus = new Map(OF.refus), parOF = new Map(), estEnCours = s => R2.fold(s) === "en cours";
      // OF « En cours » d'un encours de charge et absent de YListOFFerm : intégré avec les informations de l'encours de charge
      const absents = new Map();
      for (const f of charges()) { const non = {}; for (const [O, A, sit, ops] of f.r.ofs) {
          if (enCours.has(O) || hors.has(O) || refus.has(O) || !A || R2.ignore(A)) continue;
          if (!estEnCours(sit)) { non[sit || "sans situation"] = (non[sit || "sans situation"] || 0) + 1; continue; }
          if (!absents.has(O)) absents.set(O, { A, site: f.site, ops: [] }); absents.get(O).ops.push(...ops); }
        const l = Object.entries(non); if (l.length) add("OF absents de YListOFFerm non intégrés (pas « En cours »)", f.site, "", "", `${f.nom} : ${l.map(([x, n]) => `${x} : ${fmtN(n)}`).join(" ; ")}`); }
      const ofsPlus = [];
      for (const [O, x] of absents) {                                    // qté restante = reste de la dernière opération
        const op = Math.max(...x.ops.map(o => o[0])), d = x.ops.filter(o => o[0] === op), reste = Math.max(0, ...d.map(o => o[3] ?? o[2] ?? 0)), qte = Math.max(reste, ...d.map(o => o[2] ?? 0));
        ofsPlus.push([O, x.A, d[0][1], qte, "En cours", "", qte - reste, reste, x.site]); enCours.set(O, x.A); siteDe.set(O, x.site); x.reste = reste;
      }
      for (const f of charges()) for (const [O, A, sit, ops] of f.r.ofs) {
        if (!enCours.has(O)) { if (estEnCours(sit) && (refus.has(O) || hors.has(O))) add("OF en cours dans l'encours de charge, pas dans YListOFFerm", f.site, O, A, refus.has(O) ? `YListOFFerm : « ${refus.get(O)} »` : hors.get(O)); continue; }
        const S = siteDe.get(O) || "", p = parOF.get(O);
        if (S !== f.site) add("Site différent entre les deux fichiers", S, O, A, `${absents.has(O) ? "Premier encours de charge" : "YListOFFerm"} : ${S || "vide"} ; encours de charge : ${f.site} (${f.nom})`);
        if (A && A !== enCours.get(O)) add("Article différent entre les deux fichiers", S, O, enCours.get(O), `Encours de charge : ${A}`);
        if (sit && !estEnCours(sit)) add("Situation différente entre les deux fichiers", S, O, A, `En cours dans YListOFFerm, « ${sit} » dans l'encours de charge`);
        if (p && p.bon && S !== f.site) continue;                         // le fichier du site de l'OF est prioritaire
        const o = p && p.bon === (S === f.site) ? p : { bon: S === f.site, ops: [] }; o.ops.push(...ops); parOF.set(O, o);
      }
      // flux de l'OF : ateliers de ses opérations restantes, dans l'ordre des opérations
      const fluxOF = new Map(), opsTxt = new Map();
      for (const [O, { ops }] of parOF) { const l = ops.filter(o => !(o[3] !== null && o[3] <= 0)); l.sort((x, y) => x[0] - y[0]); if (l.length) fluxOF.set(O, [...new Set(l.map(o => o[1]))]); opsTxt.set(O, l.map(o => `${o[0]} (${o[1]}) : ${o[3] === null ? "?" : r3(o[3])}`).join(" | ")); }
      R2.chargerFichiers({ of: { ofs: OF.ofs.concat(ofsPlus), liens: OF.liens.concat(ofsPlus.map(o => [o[0], o[1]])), comps: OF.comps, hors: OF.hors, refus: OF.refus, sites: [...siteDe] }, articles: Ref.data.articles, exclus: Ref.data.exclus, fluxOF });
      const t2 = R2.tableauRecoupement(lignes, () => true), L1 = lignesDe(Ref, t1), L2 = lignesDe(R2, t2);
      for (const x of L2.values()) if (absents.has(x.of)) { x.integre = true; x.origine = "encours de charge (OF absent de YListOFFerm)"; }
      const centresDe = O => fluxOF.get(O) || [...new Set((R2.idx.ofByOF.get(O) || []).map(x => x.atelier))];
      const sans = rapprocherSansOF(lignes, L2, enCours, siteDe, centresDe);
      const prix = new Map(prixF().flatMap(f => f.r.prix.map(([k, v]) => [k.endsWith("|") ? k + f.site : k, v]))), aPrix = prixF().length > 0;
      const pmp = (A, S) => prix.has(A + "|" + S) ? prix.get(A + "|" + S) : null;
      for (const L of [L1, L2]) for (const x of L.values()) { x.pmp = pmp(x.article, x.site); x.valeur = x.pmp === null || x.ecart === null ? null : r2(x.ecart * x.pmp); }
      await etat("Comparaison des deux recoupements…");
      const comp = comparer(L1, L2, clos);
      // ---------- anomalies du deuxième calcul ----------
      const saisis = R2.saisiesParOF(lignes), centresInconnus = new Map(), codes = new Set(ctx.ateliers.map(a => a.code));
      for (const [O, A] of enCours) {
        const S = siteDe.get(O) || "", fo = R2.idx.fluxOf.get(O), q = R2.prevueLigne(A, O) || 0, aSuivre = q > 0 || saisis.has(O);
        for (const c of fluxOF.get(O) || []) if (!codes.has(R2.grp(c, S))) { const k = c + "|" + S; centresInconnus.set(k, (centresInconnus.get(k) || 0) + 1); }
        if (!aSuivre || absents.has(O) || R2.exclu(A, [S], "")) continue;
        if (!fluxOF.has(O)) add(charges().some(f => f.site === S) ? "OF absent de l'encours de charge de son site" : "Site sans encours de charge", S, O, A, fo ? `Flux retenu : ${fluxTxt(fo.ateliers)} (centres de charge de YListOFFerm) ; qté prévue ${fmtQ(r3(q))}` : `Centres de charge non concernés par l'inventaire ; qté prévue ${fmtQ(r3(q))}, OF non attendu`);
        else if (!fo && q > 0) add("Flux sans atelier concerné par l'inventaire", S, O, A, `Opérations restantes : ${opsTxt.get(O)} ; qté prévue ${fmtQ(r3(q))}, OF non attendu`);
      }
      for (const [O, x] of absents) { const fo = R2.idx.fluxOf.get(O); add("OF absent de YListOFFerm, repris de l'encours de charge", x.site, O, x.A, `Opérations restantes : ${opsTxt.get(O) || "aucune"} ; ${L2.has(O + "|" + x.A) ? `intégré au 2e recoupement, qté prévue ${fmtQ(r3(x.reste))}` : R2.exclu(x.A, [x.site], "") ? "article exclu (post-consommation), non attendu" : !fo && x.reste > 0 ? "aucun atelier concerné par l'inventaire, non attendu" : "aucune quantité restante"}`); }
      if (aPrix) { const m = new Map(); for (const L of [L1, L2]) for (const x of L.values()) if (x.ecart && !x.pmp) m.set(x.article + "|" + x.site, x.pmp); for (const [k, v] of m) { const [A, S] = k.split("|"); add(v === 0 ? "Écart valorisé avec un PMP égal à 0" : "Écart non valorisé : article sans PMP", S, "", A, v === 0 ? "PMP = 0 dans le fichier des prix" : `Absent du fichier des prix pour le site ${S}`); } }
      for (const [k, n] of centresInconnus) { const [c, S] = k.split("|"); add("Centre de charge sans atelier dans le site", S, "", "", `Centre ${c} : ${fmtN(n)} OF. Il est ignoré dans les flux ; ajoutez-le dans Administration > Ateliers si nécessaire`); }
      for (const r of L2.values()) for (const p of r.parAtelier) if (p.horsFlux && p.qte > 0) add("Quantité saisie dans un atelier hors du flux", r.site, r.of, r.article, `${nom(p.atelier)} : ${fmtQ(r3(p.qte))} ; flux : ${fluxTxt(r.ateliers)}`);
      for (const [O, m] of saisis) if (!enCours.has(O)) for (const g of m.values()) add("Saisie sur un OF qui n'est plus en cours", siteDe.get(O) || Ref.siteOF(O), O, g.article, `${motif(R2, O, g.article, () => true)} ; saisi ${[...g.parAt].map(([a, q]) => `${nom(a)} : ${fmtQ(r3(q))}`).join(", ")}. Non repris dans le 2e recoupement`);
      const ouverts = [...new Set(t1.attente.flatMap(f => f.ateliers.filter(a => !clos(a))))];
      ouverts.forEach(a => add("Atelier non terminé (1er recoupement incomplet)", "", "", "", nom(a)));
      R = { date: new Date(), lignes: Ref.lignesUtiles(lignes), fiches: fiches || {}, rem: indexRemarques(remarques || {}), sans, aPrix, pmp, L1, L2, comp, ano, opsTxt, ouverts, fichiers: fichiers.filter(f => f.r).map(f => ({ nom: f.nom, type: TYPE[f.r.type], site: f.r.type === "charge" ? f.site : sitesPrix(f), date: f.r.date, lignes: f.r.lignes })) };
      $$("#tabs button").forEach(b => b.disabled = false); $("#xl0").classList.remove("hidden"); $(".suivi").classList.toggle("sans-pmp", !aPrix); preparer(); synthese();
      await etat("Création de l'Excel consolidé…"); await exporter();
      $("#etat").textContent = "Calcul terminé. L'Excel consolidé a été téléchargé."; toast("Deuxième recoupement terminé.", "ok");
    } catch (e) { console.error(e); $("#etat").textContent = ""; msg("Calcul impossible : " + esc(e.message), "err"); }
    finally { occupe = false; dessiner(); }
  }
  // remarques du premier recoupement, par OF et article (la clé d'un article d'OF est l'OF seul)
  function indexRemarques(rq) {
    const m = new Map();
    for (const [k, us] of Object.entries(rq)) for (const x of Object.values(us || {})) if (x && x.texte) {
      const [O, B] = unK(k).split("|"), A = B || x.article || ((Ref.idx.ofByOF.get(O) || [])[0] || {}).article || "", c = O + "|" + A;
      if (!m.has(c)) m.set(c, []); m.get(c).push({ of: O, article: A, texte: x.texte, auteur: x.auteurNom || "", atelier: x.atelier || "", date: x.date || "", auto: !!x.auto });
    }
    for (const l of m.values()) l.sort((a, b) => String(a.date).localeCompare(String(b.date)));
    return m;
  }
  $("#go").onclick = calculer;

  // ---------- 3. affichage ----------
  const des = A => (Ref.idx.art.get(A) || {}).d || "", n0 = v => v === null || v === undefined ? '<span class="muted">—</span>' : fmtQ(v), signe = v => v === null ? '<span class="muted">—</span>' : !v ? "0" : `<span class="dif ${v > 0 ? "p" : "m"}">${v > 0 ? "+" : "−"}${fmtQ(Math.abs(v))}</span>`;
  const chip = r => r ? `<span class="chip ${RES[r.res][0]}">${esc(RES[r.res][1])}${["dep", "moins"].includes(r.res) && r.pct !== null ? " " + fmtQ(Math.abs(r.pct)) + "\u00a0%" : ""}</span>` : '<span class="muted">Absent</span>';
  const artTd = r => `<td><span class="art">${esc(r.article)}</span><br><small class="muted">${esc(des(r.article))}${r.pf ? "" : " · composant"}</small></td>`;
  const compter = (l, f) => l.reduce((n, x) => n + (f(x) ? 1 : 0), 0), lim = { 1: 200, 2: 200, 3: 200, 4: 200, 5: 200 }, filtre = { 1: "", 2: "", diff: "tout" };
  const fmtV = v => v.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }), valeur = v => v === null || v === undefined ? '<span class="muted">—</span>' : !v ? "0" : `<span class="dif ${v > 0 ? "p" : "m"}">${v > 0 ? "+" : "−"}${fmtV(Math.abs(v))}</span>`;
  const fluxDe = x => x.ateliers.length ? fluxTxt(x.ateliers) : x.hors ? `Hors ateliers de l'inventaire (${x.hors.join(", ")})` : "";
  const remDe = r => R.rem.get(r.of + "|" + r.article) || [], remTd = r => `<td class="rqs">${remDe(r).map(x => `<div>${esc(x.texte)}<br><small class="muted">${esc(x.auteur)}${x.atelier ? ", " + esc(nom(x.atelier)) : ""}, ${esc(fmtDate(x.date))}</small></div>`).join("") || '<span class="muted">Aucune remarque</span>'}</td>`;
  // valeur des écarts : net, surplus (saisi > prévu), manquants, lignes à écart sans prix
  const totaux = l => { const t = { net: 0, plus: 0, moins: 0, sans: 0 }; for (const x of l) if (x) { if (x.valeur === null) { if (x.ecart) t.sans++; } else { t.net += x.valeur; if (x.valeur > 0) t.plus += x.valeur; else t.moins += x.valeur; } } return t; };
  const totTxt = t => `net <b>${valeur(r2(t.net))}</b>, surplus ${valeur(r2(t.plus))}, manquants ${valeur(r2(t.moins))}${t.sans ? ` <span class="muted">(${fmtN(t.sans)} ligne(s) sans PMP)</span>` : ""}`;
  const suite = (id, n, f) => { $("#p" + id).innerHTML = n > lim[id] ? `<button class="b">Afficher la suite (${fmtN(n - lim[id])} lignes)</button>` : ""; const b = $(`#p${id} button`); if (b) b.onclick = () => { lim[id] += 200; f(); }; };
  const options = (el, tete, l) => { el.innerHTML = `<option value="">${tete}</option>` + l.map(([v, t]) => `<option value="${esc(v)}">${esc(t)}</option>`).join(""); };
  const carte = (v, t, k, on) => `<button class="kpi ${on ? "on" : ""}" data-k="${k}" aria-pressed="${!!on}"><b>${fmtN(v)}</b><span>${esc(t)}</span></button>`;
  const trouve = (q, r) => !q || r.article.includes(q) || r.of.includes(q) || des(r.article).toUpperCase().includes(q);
  function preparer() {
    const s = [...new Set(R.comp.flatMap(r => [r.a && r.a.site, r.b && r.b.site]).filter(Boolean))].sort().map(x => [x, x]);
    [1, 2, 3].forEach(i => options($("#s" + i), "Tous les sites", s)); options($("#r3"), "Tous les résultats du 2e", Object.entries(RES).map(([k, v]) => [k, v[1]]));
    const ats = l => [...new Set(l.flatMap(ateliersDe))].map(a => [a, nom(a)]).sort((a, b) => a[1].localeCompare(b[1], "fr"));
    options($("#f1"), "Tous les ateliers", ats([...R.L1.values()])); options($("#f2"), "Tous les ateliers", ats([...R.L2.values()])); options($("#f3"), "Tous les ateliers", ats([...R.L1.values(), ...R.L2.values()]));
    options($("#t5"), `Tous les composants (${fmtN(R.sans.length)})`, Object.entries(ETAT).map(([k, v]) => [k, `${v[1]} (${fmtN(compter(R.sans, g => g.etat === k))})`]));
    const n = {}; R.ano.forEach(a => n[a.type] = (n[a.type] || 0) + 1); options($("#t4"), `Toutes les anomalies (${fmtN(R.ano.length)})`, Object.entries(n).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, `${k} (${fmtN(v)})`]));
    filtre[1] = filtre[2] = ""; filtre.diff = "tout"; for (const i in lim) lim[i] = 200; ["#q1", "#q2", "#q3", "#q4", "#q5"].forEach(x => $(x).value = ""); d1(); d2(); d3(); d4(); d5();
  }
  const tri = L => [...L.values()].sort((a, b) => ORD[a.res] - ORD[b.res] || a.article.localeCompare(b.article) || a.of.localeCompare(b.of));
  const PLUS = { so: ["Non compté, article saisi sans OF", r => r.res === "nc" && !!r.sans], ic: ["OF repris de l'encours de charge", r => !!r.integre] };
  const garde12 = (r, k) => !k || (PLUS[k] ? PLUS[k][1](r) : r.res === k);
  function recoupement(i, L) {                              // onglets Premier (1) et Deuxième recoupement (2)
    const q = $("#q" + i).value.trim().toUpperCase(), s = $("#s" + i).value, at = $("#f" + i).value;
    const l = tri(L).filter(r => (!s || r.site === s) && (!at || ateliersDe(r).includes(at)) && trouve(q, r)), v = l.filter(r => garde12(r, filtre[i]));
    $("#k" + i).innerHTML = carte(l.length, "lignes", "", !filtre[i]) + [...Object.entries(RES).map(([k, x]) => [k, x[1]]), ...(i === 2 ? Object.entries(PLUS).map(([k, x]) => [k, x[0]]) : [])].map(([k, t]) => carte(compter(l, r => garde12(r, k)), t, k, filtre[i] === k)).join("");
    $("#v" + i).innerHTML = R.aPrix ? "Valeur des écarts affichés : " + totTxt(totaux(v)) : "";
    $("#tb" + i).innerHTML = v.slice(0, lim[i]).map(r => `<tr>${artTd(r)}<td><b>${esc(r.of)}</b><br><small class="muted">Site ${esc(r.site)}</small></td><td class="fl">${esc(fluxDe(r))}${i === 2 && r.origine !== "encours de charge" ? `<br><small class="moins2">${esc(r.origine.charAt(0).toUpperCase() + r.origine.slice(1))}</small>` : ""}</td><td class="n">${n0(r.prevue)}</td><td class="n">${n0(r.total)}</td><td class="n">${signe(r.ecart)}</td><td class="n vp">${valeur(r.valeur)}</td>
      <td>${r.parAtelier.filter(p => p.qte).map(p => `${esc(nom(p.atelier))}${p.horsFlux ? " <small class='muted'>(hors flux)</small>" : ""} : <b>${fmtQ(r3(p.qte))}</b>`).join("<br>") || '<span class="muted">Aucune saisie</span>'}${r.sans ? `<br><small class="moins2">${esc(r.sans)}</small>` : ""}</td><td>${chip(r)}</td>${remTd(r)}</tr>`).join("") || '<tr><td colspan="10">Aucune ligne ne correspond aux filtres.</td></tr>';
    $("#n" + i).textContent = fmtN(v.length) + " ligne(s)"; suite(i, v.length, i === 1 ? d1 : d2);
  }
  const d1 = () => recoupement(1, R.L1), d2 = () => recoupement(2, R.L2);
  function d5() {
    const q = $("#q5").value.trim().toUpperCase(), t = $("#t5").value, v = R.sans.filter(g => (!t || g.etat === t) && (!q || g.article.includes(q) || des(g.article).toUpperCase().includes(q) || g.ofs.some(x => x.of.includes(q))));
    $("#tb5").innerHTML = v.slice(0, lim[5]).map(g => { const p = R.pmp(g.article, g.site); return `<tr><td><span class="art">${esc(g.article)}</span><br><small class="muted">${esc(des(g.article))}</small></td><td class="n">${esc(g.unTxt)}</td><td class="n vp">${g.qteV === null || p === null ? '<span class="muted">—</span>' : fmtV(g.qteV * p)}</td><td>${[...g.parAt].map(([k, x]) => { const [a, u] = k.split("|"); return `${esc(nom(a))} : <b>${fmtQ(r3(x))}</b> ${esc(u)}`; }).join("<br>")}${g.notes.size ? `<br><small class="muted">${esc([...g.notes].join(" ; "))}</small>` : ""}</td>
      <td>${g.ofs.map(x => `<b>${esc(x.of)}</b> <small class="muted">site ${esc(x.site)}</small> : prévu ${fmtQ(x.prevue)}`).join("<br>") || '<span class="muted">Aucun</span>'}</td><td class="n">${g.ofs.length ? fmtQ(g.prevue) : '<span class="muted">—</span>'}</td><td class="n">${g.reste === null ? '<span class="muted">—</span>' : fmtQ(g.reste)}</td><td><span class="chip ${ETAT[g.etat][0]}">${ETAT[g.etat][1]}</span></td></tr>`; }).join("") || '<tr><td colspan="8">Aucun composant sans OF.</td></tr>';
    $("#n5").textContent = fmtN(v.length) + " composant(s)"; suite(5, v.length, d5);
  }
  const garde3 = (r, k) => k === "tout" ? r.d.length > 0 : k === "ident" ? !r.d.length : k === "" ? true : r.d.includes(k);
  function d3() {
    const q = $("#q3").value.trim().toUpperCase(), s = $("#s3").value, rs = $("#r3").value, at = $("#f3").value;
    const l = R.comp.filter(r => (!s || (r.a && r.a.site === s) || (r.b && r.b.site === s)) && (!rs || (r.b && r.b.res === rs)) && (!at || ateliersDe(r.a).includes(at) || ateliersDe(r.b).includes(at)) && trouve(q, r)), v = l.filter(r => garde3(r, filtre.diff));
    $("#k3").innerHTML = [["tout", "avec différence"], ...Object.entries(DIFF).map(([k, t]) => [k, ["s1", "s2"].includes(k) ? t : t + " : changement"]), ["ident", "identiques"], ["", "toutes les lignes"]].map(([k, t]) => carte(compter(l, r => garde3(r, k)), t, k, filtre.diff === k)).join("");
    if (R.aPrix) { const a = totaux(v.map(r => r.a)), b = totaux(v.map(r => r.b)); $("#v3").innerHTML = `Valeur des écarts affichés. 1er : ${totTxt(a)}<br>2e : ${totTxt(b)}<br>Différence nette (2e − 1er) : <b>${valeur(r2(b.net - a.net))}</b>`; } else $("#v3").innerHTML = "";
    const abs = '<span class="muted">Absent</span>';
    $("#tb3").innerHTML = v.slice(0, lim[3]).map(r => { const { a, b } = r;
      return `<tr>${artTd(r)}<td><b>${esc(r.of)}</b><br><small class="muted">Site ${a && b && a.site !== b.site ? `${esc(a.site || "?")} → <b>${esc(b.site || "?")}</b>` : esc((b || a).site)}</small></td>
        <td class="fl gr">${a ? esc(fluxDe(a)) : abs}</td><td class="fl">${b ? esc(fluxDe(b)) : abs}${r.retires.length ? `<br><small class="moins2">Retiré : ${esc(r.retires.map(nom).join(", "))}</small>` : ""}${r.ajoutes.length ? `<br><small class="plus2">Ajouté : ${esc(r.ajoutes.map(nom).join(", "))}</small>` : ""}</td>
        <td class="n gr">${n0(a && a.prevue)}</td><td class="n">${n0(b && b.prevue)}</td><td class="n">${signe(r.dPrevue)}</td><td class="n gr">${n0(a && a.ecart)}</td><td class="n">${n0(b && b.ecart)}</td><td class="n">${signe(r.dEcart)}</td>
        <td class="n gr vp">${valeur(a && a.valeur)}</td><td class="n vp">${valeur(b && b.valeur)}</td><td class="n vp">${valeur(r.dValeur)}</td>
        <td class="gr"><small class="av">1er</small> ${chip(a)}<br><small class="av">2e</small> ${chip(b)}<br><small class="muted">Saisi : ${a && b && !eg(a.total, b.total) ? `${fmtQ(a.total)} → ${fmtQ(b.total)}` : fmtQ((b || a).total)}</small>${b && b.sans ? `<br><small class="moins2">${esc(b.sans)}</small>` : ""}</td>
        <td>${r.d.map(k => `<span class="chip ${["s1", "s2", "res"].includes(k) ? "err" : k === "flux" ? "" : "warn"}">${esc(DIFF[k])}</span>`).join(" ") || '<span class="chip ok">Identique</span>'}${r.cause ? `<br><small class="muted">${esc(r.cause)}</small>` : ""}</td>${remTd(r)}</tr>`; }).join("") || '<tr><td colspan="16">Aucune ligne ne correspond aux filtres.</td></tr>';
    $("#n3").textContent = fmtN(v.length) + " ligne(s)"; suite(3, v.length, d3);
  }
  function d4() {
    const q = $("#q4").value.trim().toUpperCase(), t = $("#t4").value, v = R.ano.filter(a => (!t || a.type === t) && (!q || a.of.includes(q) || a.article.includes(q)));
    $("#tb4").innerHTML = v.slice(0, lim[4]).map(a => `<tr><td>${esc(a.type)}</td><td>${esc(a.site)}</td><td><b>${esc(a.of)}</b></td><td>${esc(a.article)}<br><small class="muted">${esc(a.article ? des(a.article) : "")}</small></td><td>${esc(a.detail)}</td></tr>`).join("") || '<tr><td colspan="5">Aucune anomalie.</td></tr>';
    $("#n4").textContent = fmtN(v.length) + " anomalie(s)"; suite(4, v.length, d4);
  }
  [["#q1", 1, d1], ["#s1", 1, d1], ["#f1", 1, d1], ["#q5", 5, d5], ["#t5", 5, d5], ["#f3", 3, d3], ["#q2", 2, d2], ["#s2", 2, d2], ["#f2", 2, d2], ["#q3", 3, d3], ["#s3", 3, d3], ["#r3", 3, d3], ["#q4", 4, d4], ["#t4", 4, d4]].forEach(([s, i, f]) => $(s).addEventListener("input", () => { lim[i] = 200; if (R) f(); }));
  for (const [i, f] of [[1, d1], [2, d2]]) $("#k" + i).onclick = e => { const b = e.target.closest("[data-k]"); if (b) { filtre[i] = b.dataset.k; lim[i] = 200; f(); } };
  $("#k3").onclick = e => { const b = e.target.closest("[data-k]"); if (b) { filtre.diff = b.dataset.k; lim[3] = 200; d3(); } };
  $("#tabs").onclick = e => { const b = e.target.closest("[data-t]"); if (!b || b.disabled) return; $$("#tabs button").forEach(x => x.classList.toggle("on", x === b)); $$("[data-p]").forEach(p => p.classList.toggle("hidden", p.dataset.p !== b.dataset.t)); };

  // chiffres de synthèse, communs à l'écran et à l'Excel
  function chiffres() {
    const l1 = [...R.L1.values()], l2 = [...R.L2.values()], ofs = l => new Set(l.map(r => r.of)).size;
    return { res: [["OF recoupés", ofs(l1), ofs(l2)], ["Lignes (article / OF)", l1.length, l2.length], ...Object.entries(RES).map(([k, v]) => [v[1], compter(l1, r => r.res === k), compter(l2, r => r.res === k)])],
      plus: [["OF repris de l'encours de charge (absents de YListOFFerm)", compter(l2, r => r.integre && r.pf)], ["Composants saisis sans OF", R.sans.length], ["dont avec des OF non comptés du même article", compter(R.sans, g => g.etat === "nc")], ["Anomalies du 2e calcul", R.ano.length]],
      val: R.aPrix ? (([a, b]) => [["Valeur nette des écarts", r2(a.net), r2(b.net)], ["Valeur des surplus", r2(a.plus), r2(b.plus)], ["Valeur des manquants", r2(a.moins), r2(b.moins)], ["Lignes à écart sans PMP", a.sans, b.sans]])([totaux(l1), totaux(l2)]) : [],
      diff: [...Object.entries(DIFF).map(([k, t]) => [["s1", "s2"].includes(k) ? t + " recoupement" : t + " : changement", compter(R.comp, r => r.d.includes(k))]), ["Lignes identiques", compter(R.comp, r => !r.d.length)], ["Total des lignes comparées", R.comp.length]] };
  }
  function synthese() {
    const c = chiffres();
    $("#synthese").classList.remove("hidden");
    $("#synthese").innerHTML = `<h3 style="margin:0 0 8px;color:var(--navy)">Synthèse</h3>${R.ouverts.length ? `<div class="msg warn">Ateliers non terminés : ${R.ouverts.map(a => esc(nom(a))).join(", ")}. Leurs flux manquent dans le premier recoupement.</div>` : ""}<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(340px,1fr));gap:16px;align-items:start">
      <table class="t"><thead><tr><th class="l">Résultat</th><th class="n">1er</th><th class="n">2e</th><th class="n">Diff.</th></tr></thead><tbody>${c.res.map(([t, a, b]) => `<tr><td class="l">${esc(t)}</td><td class="n">${fmtN(a)}</td><td class="n">${fmtN(b)}</td><td class="n">${b - a > 0 ? "+" : ""}${fmtN(b - a)}</td></tr>`).join("")}${c.val.map(([t, a, b], i) => { const f = i < 3 ? fmtV : fmtN; return `<tr><td class="l">${esc(t)}</td><td class="n">${f(a)}</td><td class="n">${f(b)}</td><td class="n">${b - a > 0 ? "+" : ""}${f(r2(b - a))}</td></tr>`; }).join("")}</tbody></table>
      <table class="t"><thead><tr><th class="l">Différences entre les deux</th><th class="n">Lignes</th></tr></thead><tbody>${c.diff.map(([t, n]) => `<tr><td class="l">${esc(t)}</td><td class="n">${fmtN(n)}</td></tr>`).join("")}${c.plus.map(([t, n]) => `<tr><td class="l">${esc(t)}</td><td class="n">${fmtN(n)}</td></tr>`).join("")}</tbody></table></div>`;
  }

  // ---------- 4. Excel consolidé ----------
  const rem = r => remDe(r).map(x => `${x.auteur}${x.atelier ? " (" + nom(x.atelier) + ")" : ""} : ${x.texte}${x.date ? " (" + fmtDate(x.date) + ")" : ""}`).join(" | ");
  const parAt = r => r.parAtelier.filter(p => p.qte).map(p => `${nom(p.atelier)}${p.horsFlux ? " (hors flux)" : ""} : ${r3(p.qte)}`).join(" | "), detC = r => r.det.map(d => `${d.article} (${nom(d.atelier)}) : ${r3(d.qte)} ${d.unite}${d.lien === null ? "" : ` ÷ lien ${Math.round(d.lien * 1e4) / 1e4} = ${r3(d.conv)}`}`).join(" | "), v0 = x => x ?? "";
  function feuilles() {
    const c = chiffres(), col = (r, f) => r ? v0(f(r)) : "";
    const consol = r => [(r.b || r.a).site, r.article, des(r.article), r.pf ? "Article de l'OF" : "Composant", r.of, r.d.map(k => DIFF[k]).join(", ") || "Identique", r.cause,
      col(r.a, x => x.site), col(r.b, x => x.site), col(r.a, fluxDe), col(r.b, fluxDe), r.nature, r.retires.map(nom).join(", "), r.ajoutes.map(nom).join(", "),
      col(r.a, x => x.qteOF), col(r.b, x => x.qteOF), col(r.a, x => x.realise), col(r.b, x => x.realise),
      col(r.a, x => x.prevue), col(r.b, x => x.prevue), v0(r.dPrevue), col(r.a, x => x.total), col(r.b, x => x.total), v0(r.dTotal), col(r.a, x => x.ecart), col(r.b, x => x.ecart), v0(r.dEcart), col(r.a, x => x.pct), col(r.b, x => x.pct), col(r.a, x => x.pmp), col(r.b, x => x.pmp), col(r.a, x => x.valeur), col(r.b, x => x.valeur), v0(r.dValeur),
      col(r.a, x => RES[x.res][1]), col(r.b, x => RES[x.res][1]), parAt(r.b || r.a), col(r.b, x => x.sans), rem(r)];
    const hC = ["Site", "Article", "Désignation", "Type", "OF", "Différences", "Cause ou motif", "Site 1er", "Site 2e", "Flux 1er (gamme)", "Flux 2e (encours de charge)", "Changement de flux", "Ateliers retirés", "Ateliers ajoutés", "Qté de l'OF 1er", "Qté de l'OF 2e", "Qté réalisée 1er", "Qté réalisée 2e",
      "Qté prévue 1er", "Qté prévue 2e", "Diff. qté prévue", "Total saisi 1er", "Total saisi 2e", "Diff. total saisi", "Écart 1er", "Écart 2e", "Diff. écart", "Écart % 1er", "Écart % 2e", "PMP 1er", "PMP 2e", "Valeur écart 1er", "Valeur écart 2e", "Diff. valeur", "Résultat 1er", "Résultat 2e", "Saisie par atelier", "Article saisi sans OF", "Remarques des superviseurs"];
    const wC = [7, 15, 38, 15, 14, 34, 48, 8, 8, 44, 44, 22, 26, 26, 11, 11, 11, 11, 11, 11, 11, 11, 11, 11, 11, 11, 11, 10, 10, 11, 11, 14, 14, 14, 20, 20, 44, 44, 60];
    const hR = ["Site", "Article", "Désignation", "Type", "OF", "Flux", "Origine du flux", "Qté de l'OF", "Qté réalisée", "Qté prévue (restante)", "Total saisi", "Écart", "Écart %", "PMP", "Valeur écart", "Résultat", "Saisie par atelier", "Détail du cumul composant", "Remarques des superviseurs"], wR = [7, 15, 38, 15, 14, 48, 34, 11, 11, 13, 11, 11, 10, 11, 14, 24, 48, 48, 60];
    const rec = (L, plus) => tri(L).map(r => [r.site, r.article, des(r.article), r.pf ? "Article de l'OF" : "Composant", r.of, fluxDe(r), r.origine, v0(r.qteOF), v0(r.realise), v0(r.prevue), r.total, v0(r.ecart), v0(r.pct), v0(r.pmp), v0(r.valeur), RES[r.res][1], parAt(r), detC(r), rem(r), ...plus(r)]);
    const art = new Map(); for (const r of R.comp) { if (!art.has(r.article)) art.set(r.article, { n1: 0, n2: 0, p1: 0, p2: 0, t1: 0, t2: 0, e1: 0, e2: 0, d: 0, v1: null, v2: null }); const g = art.get(r.article); if (r.a) { g.n1++; g.p1 += r.a.prevue || 0; g.t1 += r.a.total || 0; g.e1 += r.a.ecart || 0; if (r.a.valeur !== null) g.v1 = (g.v1 || 0) + r.a.valeur; } if (r.b) { g.n2++; g.p2 += r.b.prevue || 0; g.t2 += r.b.total || 0; g.e2 += r.b.ecart || 0; if (r.b.valeur !== null) g.v2 = (g.v2 || 0) + r.b.valeur; } if (r.d.length) g.d++; }
    const L = Object.entries(R.lignes).filter(([, l]) => !l.supprime).map(([, l]) => l).sort((a, b) => String(a.article).localeCompare(String(b.article)) || String(a.of || "").localeCompare(String(b.of || "")));
    return [
      { name: "Synthèse", widths: [52, 26, 26, 18, 14], rows: [["Deuxième recoupement et comparaison", "1er recoupement", "2e recoupement", "Différence"], ["Campagne", C.libelle], ["Date du calcul", fmtDate(R.date.toISOString())], ["Calculé par", ctx.user.nom], ["Flux", "Gamme de fabrication", "Encours de charge"], [], ...c.res.map(([t, a, b]) => [t, a, b, b - a]), ...c.val.map(([t, a, b]) => [t, a, b, r2(b - a)]), [], ["Différences entre les deux", "Lignes"], ...c.diff, ...c.plus, [], ["Fichiers du 2e calcul", "Type", "Site", "Extraction", "Lignes"], ...R.fichiers.map(f => [f.nom, f.type, f.site, f.date ? fmtDay(f.date) : "", f.lignes]), ...(R.ouverts.length ? [[], ["Ateliers non terminés au 1er recoupement", R.ouverts.map(nom).join(", ")]] : [])] },
      { name: "Consolidé", widths: wC, rows: [hC, ...R.comp.map(consol)] },
      { name: "Différences", widths: wC, rows: [hC, ...R.comp.filter(r => r.d.length).map(consol)] },
      { name: "Par article", widths: [15, 40, 9, 9, 14, 12, 12, 12, 12, 12, 12, 12, 12, 12, 15, 15], rows: [["Article", "Désignation", "OF 1er", "OF 2e", "Lignes différentes", "Qté prévue 1er", "Qté prévue 2e", "Diff. prévue", "Total saisi 1er", "Total saisi 2e", "Diff. saisi", "Écart 1er", "Écart 2e", "Diff. écart", "Valeur écart 1er", "Valeur écart 2e"], ...[...art].sort((a, b) => a[0].localeCompare(b[0])).map(([A, g]) => [A, des(A), g.n1, g.n2, g.d, r3(g.p1), r3(g.p2), r3(g.p2 - g.p1), r3(g.t1), r3(g.t2), r3(g.t2 - g.t1), r3(g.e1), r3(g.e2), r3(g.e2 - g.e1), g.v1 === null ? "" : r2(g.v1), g.v2 === null ? "" : r2(g.v2)])] },
      { name: "1er recoupement", widths: wR, rows: [hR, ...rec(R.L1, () => [])] },
      { name: "2e recoupement", widths: [...wR, 44, 60], rows: [[...hR, "Article saisi sans OF", "Opérations restantes (centre) : qté"], ...rec(R.L2, r => [r.sans || "", R.opsTxt.get(r.of) || ""])] },
      { name: "Composants sans OF", widths: [15, 38, 18, 14, 44, 34, 14, 12, 14, 12, 14, 40], rows: [["Article", "Désignation", "Qté saisie sans OF", "Valeur", "Saisie par atelier", "Rapprochement", "OF non compté", "Site", "Qté prévue de l'OF", "OF trouvés", "Reste à justifier (article)", "Commentaires"], ...R.sans.flatMap(g => { const p = R.pmp(g.article, g.site), t = [...g.parAt].map(([k, x]) => `${nom(k.split("|")[0])} : ${r3(x)} ${k.split("|")[1]}`).join(" | "); return (g.ofs.length ? g.ofs : [null]).map((x, i) => [g.article, des(g.article), i ? "" : g.qte ?? g.unTxt, i || g.qteV === null || p === null ? "" : r2(g.qteV * p), i ? "" : t, ETAT[g.etat][1], x ? x.of : "", x ? x.site : g.site, x ? x.prevue : "", i ? "" : g.ofs.length, i ? "" : v0(g.reste), i ? "" : [...g.notes].join(" ; ")]); })] },
      { name: "Remarques", widths: [14, 15, 38, 26, 30, 18, 70, 34], rows: [["OF", "Article", "Désignation", "Superviseur", "Atelier", "Date", "Remarque", "Présent dans"], ...[...R.rem].flatMap(([k, l]) => l.map(x => [x.of, x.article, des(x.article), x.auteur, x.atelier ? nom(x.atelier) : "", fmtDate(x.date), x.texte, [R.L1.has(k) ? "1er" : "", R.L2.has(k) ? "2e" : ""].filter(Boolean).join(" et ") || "Aucun des deux recoupements"]))] },
      { name: "Anomalies", widths: [50, 8, 14, 15, 38, 90], rows: [["Anomalie", "Site", "OF", "Article", "Désignation", "Détail"], ...R.ano.map(a => [a.type, a.site, a.of, a.article, a.article ? des(a.article) : "", a.detail])] },
      { name: "Saisies d'inventaire", widths: [30, 12, 26, 8, 14, 15, 38, 14, 12, 8, 30, 40, 18], rows: [["Atelier", "Poste", "Responsable d'inventaire", "Lot", "Emplacement", "Article", "Désignation", "OF", "Quantité", "Unité", "Remarque", "Commentaire", "Saisie le"], ...L.map(l => { const f = R.fiches[l.fiche] || {}; return [nom(l.atelier), f.poste || "", f.compteurNom || l.auteurNom || "", v0(l.lot), v0(l.emplacement), l.article, l.designation || des(l.article), l.sansOF ? "Sans OF" : l.of || "", Ref.num(l.qte) ?? "", l.unite || "", l.alertes || "", l.commentaire || "", fmtDate(l.modifieLe || l.creeLe)]; })] }
    ];
  }
  // « Télécharger Excel » de chaque onglet : toutes les lignes, quels que soient les filtres affichés
  const EXPORTS = { 0: ["Recoupement_consolide_1er_et_2e", null], 1: ["Premier_recoupement", ["1er recoupement", "Remarques"]], 2: ["Deuxieme_recoupement", ["2e recoupement", "Composants sans OF", "Anomalies"]], 3: ["Comparaison_1er_et_2e_recoupement", null] };
  const exporter = async (i = 0) => { const [n, l] = EXPORTS[i], f = feuilles(); await XL.download(`${n}_${App.stamp()}`, l ? l.map(x => f.find(y => y.name === x)) : f); };
  for (const i of [0, 1, 2, 3]) $("#xl" + i).onclick = async e => { if (!R) return; const b = e.currentTarget; b.disabled = true; try { await exporter(i); } catch (er) { toast("Export impossible : " + er.message, "err", 7000); } finally { b.disabled = false; } };
  // la page est prête : les fichiers choisis (ou gardés par le navigateur) avant la fin du chargement sont repris
  $("#zone-txt").textContent = "Déposez tous les fichiers ici, ou choisissez-les (.xlsx, .xls, .csv)"; $("#files").disabled = false;
  if ($("#files").files.length) { ajouter([...$("#files").files]); $("#files").value = ""; }
  dessiner();
})().catch(e => { console.error(e); document.querySelector("#msg").innerHTML = '<div class="msg err">La page n\'a pas pu démarrer : ' + App.esc(e.message) + ". Faites Ctrl+F5 ; si le message reste, vérifiez que tous les fichiers de la version sont en ligne.</div>"; });

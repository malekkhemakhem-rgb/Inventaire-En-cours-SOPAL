/* Suivi de l'inventaire (sections de la v1, calculs v2) */
(async function () {
  const { $, $$, esc, fmtN, fmtQ, fmtDate, fmtDay, toast } = App;
  const ctx = await App.boot({ page: "suivi" });
  const C = ctx.campagne;
  if (!C) { $("#msg").innerHTML = '<div class="msg warn">Aucune campagne d\'inventaire n\'est ouverte.</div>'; return; }
  const base = `campagnes/${C.id}`;
  $("#msg").innerHTML = '<div class="msg info">Chargement des données…</div>';
  await Ref.load(["articles", "ofs", "encours", "pmp"]);
  $("#msg").innerHTML = "";
  const m = Ref.meta;
  $("#cmp-info").textContent = `Comparaison automatique des saisies avec le stock encours X3 (${m.encours.initial ? "données v1" : "extraction du " + fmtDay(m.encours.dateExtraction)}), par article et OF. Écarts valorisés au PMP du site de l'atelier (${m.pmp.initial ? "données v1" : "extraction du " + fmtDay(m.pmp.dateExtraction)}).`;

  const visibles = App.can.voirTout(ctx) ? null : new Set(ctx.mesAteliers());
  const vis = at => !visibles || visibles.has(at);
  const siteOf = at => (ctx.ateliers.find(a => a.code === at) || {}).site || "";
  const lab = at => ctx.atelierLabel(at) || "(non affecté)";
  const labC = at => { const a = ctx.ateliers.find(x => x.code === at); return a ? (a.libelle || a.code) : (at || "(non affecté)"); };   // graphiques : désignation seule
  const fname = s => s.replace(/[\\/:*?"<>| ]+/g, "_");
  const S1 = Charts.COL.s1, S2 = Charts.COL.s2, REST = Charts.COL.reste;
  let lignes = {}, justifs = {}, clotures = {}, fiches = {};
  const closed = at => !!(clotures[K(at)] && clotures[K(at)].statut === "cloture");

  function ateliersList(cov) {
    const off = new Set(ctx.ateliers.filter(a => a.actif === false).map(a => a.code));   // ateliers désactivés : masqués
    return [...new Set([...ctx.ateliers.filter(a => a.actif !== false).map(a => a.code), ...Object.keys(cov)])].filter(at => vis(at) && !off.has(at));
  }
  const live = () => Object.values(lignes).filter(l => !l.supprime && vis(l.atelier));

  // ---------- sections de suivi ----------
  function renderSuivi() {
    const cov = Ref.coverage(lignes, justifs, ctx.ateliers.map(a => a.code)).parAtelier;
    const ats = ateliersList(cov);
    const L = live();
    const T = { att: 0, c: 0, j: 0, r: 0 };
    ats.forEach(at => { const v = cov[at] || {}; T.att += v.attendus || 0; T.c += v.comptes || 0; T.j += v.justifies || 0; T.r += v.nbRestants || 0; });
    const nbClos = ats.filter(closed).length, actifs = ats.filter(at => (cov[at] || {}).attendus || (cov[at] || {}).lignes);
    $("#kpis").innerHTML = [[fmtN(T.att), "OF attendus"], [fmtN(T.c), "OF comptés"], [fmtN(T.j), "OF justifiés"], [fmtN(T.r), "OF manquants"],
      [T.att ? fmtN((T.c + T.j) / T.att * 100, 1) + " %" : "—", "avancement"], [fmtN(L.length), "lignes saisies"], [`${nbClos} / ${actifs.length}`, "ateliers clôturés"]]
      .map(([v, t]) => `<div class="kpi"><b>${v}</b><span>${t}</span></div>`).join("");

    // lignes saisies par atelier
    const nl = {}; L.forEach(l => nl[l.atelier] = (nl[l.atelier] || 0) + 1);
    Charts.bars($("#chart-lignes"), ats.filter(at => nl[at]).sort((a, b) => nl[b] - nl[a]).map(at => ({ label: labC(at), parts: [nl[at]], tip: `${esc(lab(at))}<br>${fmtN(nl[at])} ligne(s) saisie(s)` })), [{ name: "Lignes saisies", color: S1 }], { title: "Lignes saisies par atelier" });

    // OF prévus vs saisis
    const withOF = ats.filter(at => (cov[at] || {}).attendus).sort((a, b) => cov[b].attendus - cov[a].attendus);
    Charts.bars($("#chart-of"), withOF.map(at => { const v = cov[at]; const pct = Math.round(v.taux * 1000) / 10;
      return { label: labC(at), parts: [v.comptes, v.justifies, v.nbRestants], end: fmtN(pct, 1) + " %" + (closed(at) ? " 🔒" : ""),
        tip: `<b>${esc(lab(at))}</b>${closed(at) ? " — clôturé" : ""}<br>${fmtN(v.attendus)} OF prévus<br>${fmtN(v.comptes)} comptés · ${fmtN(v.justifies)} justifiés · ${fmtN(v.nbRestants)} manquants<br>Avancement ${fmtN(pct, 1)} %` }; }),
      [{ name: "OF comptés", color: S1 }, { name: "OF justifiés", color: S2 }, { name: "OF manquants", color: REST }], { title: "OF prévus vs saisis" });
    const comp = {}; L.forEach(l => { comp[l.atelier] = comp[l.atelier] || new Set(); comp[l.atelier].add(l.auteurNom); });
    $("#tb-av").innerHTML = ats.filter(at => (cov[at] || {}).attendus || nl[at]).map(at => { const v = cov[at] || { attendus: 0, comptes: 0, justifies: 0, nbRestants: 0, taux: null };
      return `<tr><td class="l">${App.can.saisir(ctx, at) && ctx.user.role === "admin" ? `<a href="inventaire.html?atelier=${encodeURIComponent(at)}" title="Saisir pour cet atelier">${esc(lab(at))}</a>` : esc(lab(at))}</td><td>${closed(at) ? '<span class="chip ok">Clôturé</span>' : nl[at] || v.justifies ? '<span class="chip info">En cours</span>' : '<span class="chip">Non commencé</span>'}</td><td class="n">${fmtN(v.attendus)}</td><td class="n">${fmtN(v.comptes)}</td><td class="n">${fmtN(v.justifies)}</td><td class="n">${fmtN(v.nbRestants)}</td><td class="n">${v.taux === null ? "" : fmtN(v.taux * 100, 1) + " %"}</td><td class="n">${fmtN(nl[at] || 0)}</td><td class="l">${esc([...(comp[at] || [])].join(", "))}</td></tr>`; }).join("");

    // OF manquants
    const withR = withOF.filter(at => cov[at].nbRestants).sort((a, b) => cov[b].nbRestants - cov[a].nbRestants);
    Charts.bars($("#chart-manquants"), withR.map(at => ({ label: labC(at), parts: [cov[at].nbRestants], tip: `<b>${esc(lab(at))}</b><br>${fmtN(cov[at].nbRestants)} OF manquants sur ${fmtN(cov[at].attendus)} prévus` })), [{ name: "OF manquants", color: S1 }], { title: "OF manquants par atelier" });

    // composants sans OF
    const ns = {}; L.filter(l => l.sansOF).forEach(l => ns[l.atelier] = (ns[l.atelier] || 0) + 1);
    Charts.bars($("#chart-sans"), Object.keys(ns).sort((a, b) => ns[b] - ns[a]).map(at => ({ label: labC(at), parts: [ns[at]], tip: `<b>${esc(lab(at))}</b><br>${fmtN(ns[at])} composant(s) sans OF` })), [{ name: "Composants sans OF", color: S1 }], { title: "Composants sans OF par atelier" });

    // fichiers finaux par atelier
    $("#excelAtelierBody").innerHTML = ats.filter(at => nl[at]).map(at => `<tr><td class="l">${esc(lab(at))}</td><td class="n">${fmtN(nl[at])}</td><td><button class="b" data-dl="${esc(at)}">📥 Excel</button></td></tr>`).join("") || `<tr><td colspan="3" class="muted">Aucune saisie.</td></tr>`;

    // détails de saisie
    const dsel = $("#det-at"), dcur = dsel.value;
    dsel.innerHTML = `<option value="">Tous les ateliers</option>` + App.ateliersOptions(ctx, ats.filter(at => nl[at]), dcur);
    const st = {}; L.forEach(l => { const s = st[l.fiche] = st[l.fiche] || { n: 0, a: 0 }; s.n++; if (l.alertes) s.a++; });
    const fl = Object.entries(fiches).filter(([, f]) => vis(f.atelier) && (!dsel.value || f.atelier === dsel.value)).sort((a, b) => String(b[1].creeLe).localeCompare(a[1].creeLe));
    $("#table-fiches-body").innerHTML = fl.map(([id, f]) => `<tr><td>${esc(f.atelier)}</td><td class="l">${esc((ctx.ateliers.find(a => a.code === f.atelier) || {}).libelle || "")}</td><td>${esc(f.compteurNom)}</td><td>${esc(f.poste)}</td><td>${esc(f.page || "")}</td><td>${fmtDate(f.creeLe)}</td><td class="n">${fmtN((st[id] || {}).n || 0)}</td><td class="n">${(st[id] || {}).a ? `<span class="chip warn">${(st[id] || {}).a}</span>` : ""}</td>
      <td><a href="inventaire.html?f=${id}">Ouvrir</a> · <button class="lnk" style="color:var(--blue)" data-fiche="${id}">📥 Excel</button></td></tr>`).join("") || `<tr><td colspan="9" class="muted">Aucune fiche.</td></tr>`;

    // alertes
    const ty = $("#a-type").value;
    const al = Object.entries(lignes).filter(([, l]) => !l.supprime && l.alertes && vis(l.atelier) && (!ty || l.alertes.includes(ty))).sort((a, b) => String(b[1].modifieLe).localeCompare(a[1].modifieLe));
    $("#a-count").textContent = fmtN(al.length) + " ligne(s)";
    $("#ta").innerHTML = al.slice(0, 500).map(([, l]) => `<tr><td class="l">${esc(lab(l.atelier))}</td><td>${esc((fiches[l.fiche] || {}).poste || "")}</td><td>${esc(l.article)}</td><td class="l">${esc(l.designation)}</td><td>${esc(l.of)}</td><td class="n">${fmtQ(l.qte)} ${esc(l.unite)}</td><td class="l">${esc(l.alertes)}${l.commentaire ? `<div class="muted">« ${esc(l.commentaire)} »</div>` : ""}</td><td>${esc(l.auteurNom)}</td><td><a href="inventaire.html?f=${l.fiche}">Fiche</a></td></tr>`).join("") || `<tr><td colspan="9" class="muted">Aucune alerte.</td></tr>`;
  }

  // ---------- comparaison physique / informatique ----------
  let cmpRows = [], cmpFilter = "";
  function computeCmp() {
    const counted = new Map();
    for (const l of Object.values(lignes)) {
      if (l.supprime || l.sansOF) continue;
      const k = Ref.norm(l.article) + "|" + Ref.norm(l.of), c = counted.get(k) || { q: 0, at: l.atelier }; c.q += Ref.num(l.qte) || 0; counted.set(k, c);
    }
    cmpRows = [];
    for (const k of new Set([...counted.keys(), ...Ref.idx.enc.keys()])) {
      const [A, O] = k.split("|"), c = counted.get(k), x = Ref.idx.enc.get(k), oi = Ref.idx.ofKey.get(k);
      const at = c ? c.at : (oi || {}).atelier || ((Ref.idx.ofByOF.get(O) || [])[0] || {}).atelier || "";
      const site = siteOf(at) || (x && x.site) || "", pmp = site ? Ref.idx.pmp.get(site + "|" + A) : undefined;
      const qX = x ? x.qte : null, qC = c ? c.q : null, ec = (qC || 0) - (qX || 0);
      cmpRows.push({ at, A, O, qX, qC, ec, pmp: pmp ?? null, val: pmp != null ? ec * pmp : null, d: (Ref.idx.art.get(A) || {}).d || "", dernier: (oi || {}).dernier || "" });
    }
  }
  function cat(r, tol) {
    if (r.qX === null) return "Compté, absent de X3";
    if (r.qC === null) return r.qX === 0 ? "Concordant" : "Inexistant";
    return (r.ec === 0 || Math.abs(r.ec) <= Math.abs(r.qX) * tol / 100 + 1e-9) ? "Concordant" : "Écart";
  }
  function cmpFiltered(withCat) {
    const tol = +$("#cmp-tol").value || 0, at = $("#cmp-at").value, clos = $("#cmp-clos").checked, q = $("#cmp-q").value.trim().toUpperCase();
    return cmpRows.map(r => Object.assign(r, { cat: cat(r, tol) })).filter(r => vis(r.at) && (!at || r.at === at) && (!clos || closed(r.at)) && (!q || r.A.includes(q) || r.O.includes(q))
      && (!withCat || !cmpFilter || (cmpFilter === "rouge" ? r.cat === "Inexistant" : cmpFilter === "blanc" ? r.qC !== null : r.cat === "Écart" || r.cat === "Compté, absent de X3")));
  }
  function renderCmp() {
    const all = cmpFiltered(false), shown = cmpFiltered(true).sort((a, b) => Math.abs(b.val ?? b.ec) - Math.abs(a.val ?? a.ec));
    const n = k => all.filter(r => r.cat === k).length;
    const net = all.filter(r => r.cat !== "Concordant" && r.val !== null).reduce((s, r) => s + r.val, 0);
    $("#cmp-kpis").innerHTML = [[fmtN(all.length), "couples article / OF"], [fmtN(n("Concordant")), "concordants"], [fmtN(n("Écart")), "écarts"], [fmtN(n("Inexistant")), "inexistants (X3 non comptés)"], [fmtN(n("Compté, absent de X3")), "comptés hors X3"], [fmtN(net, 0), "écart valorisé net"]]
      .map(([v, t]) => `<div class="kpi"><b>${v}</b><span>${t}</span></div>`).join("");
    $("#cmp-count").textContent = `${fmtN(shown.length)} ligne(s)${shown.length > 1000 ? " — 1 000 premières affichées, toutes dans l'Excel" : ""}`;
    $$("[data-f]").forEach(b => b.classList.toggle("primary", b.dataset.f === cmpFilter && !!cmpFilter));
    const ex = r => r.cat === "Inexistant" ? "Non" : r.cat === "Compté, absent de X3" ? "Hors X3" : r.cat === "Écart" ? "Oui — écart" : "Oui";
    $("#resultCompareBody").innerHTML = shown.slice(0, 1000).map(r => `<tr class="${r.cat === "Inexistant" ? "rouge" : ""}"><td>${esc(r.A)}</td><td class="l">${esc(r.d)}</td><td>${esc(r.at)}</td><td>${esc(r.O)}</td><td>${esc(r.dernier)}</td><td class="n">${r.qX === null ? "" : fmtQ(r.qX)}</td><td class="n">${r.qC === null ? "" : fmtQ(r.qC)}</td><td class="n"><b>${fmtQ(r.ec)}</b></td><td class="n">${r.val === null ? '<span class="chip warn">PMP manquant</span>' : fmtN(r.val, 2)}</td><td>${ex(r)}</td></tr>`).join("") || `<tr><td colspan="10" class="muted">Aucune ligne.</td></tr>`;
  }
  $$("[data-f]").forEach(b => b.onclick = () => { cmpFilter = b.dataset.f; renderCmp(); });
  ["#cmp-at", "#cmp-clos", "#cmp-tol", "#cmp-q"].forEach(s => $(s).addEventListener("input", renderCmp));
  $("#cmp-at").innerHTML = `<option value="">Tous les ateliers</option>` + App.ateliersOptions(ctx, ctx.ateliers.map(a => a.code).filter(vis));
  $("#a-type").onchange = renderSuivi; $("#det-at").onchange = renderSuivi;

  // ---------- exports ----------
  const HD = ["Atelier", "Poste", "Page", "Responsable d'inventaire", "Lot", "Inventaire/emplacement", "Code + Version", "Désignation", "OF de destination", "Quantité", "Unité", "Sans OF", "Commentaire", "Remarque", "Saisie par", "Créée le"];
  const lineRow = l => { const f = fiches[l.fiche] || {}; return [l.atelier, f.poste || "", f.page || "", f.compteurNom || "", l.lot, l.emplacement, l.article, l.designation, l.of, l.qte, l.unite, l.sansOF ? "Oui" : "Non", l.commentaire, l.alertes, l.auteurNom, fmtDate(l.creeLe)]; };
  const sorted = list => list.sort((a, b) => (a.atelier + (fiches[a.fiche] || {}).poste + String(a.ordre ?? a.creeLe)).localeCompare(b.atelier + (fiches[b.fiche] || {}).poste + String(b.ordre ?? b.creeLe)));
  document.addEventListener("click", async ev => {
    const b = ev.target.closest("[data-dl],[data-fiche]"); if (!b) return;
    if (b.dataset.dl) { const at = b.dataset.dl; await XL.download(fname(`Inventaire_${at}_${App.stamp()}`), [{ name: at, rows: [HD, ...sorted(live().filter(l => l.atelier === at)).map(lineRow)] }]); }
    else { const id = b.dataset.fiche, f = fiches[id]; await XL.download(fname(`Inventaire_${f.atelier}_${f.poste}_${f.compteurNom}`), [{ name: "Fiche", rows: [HD, ...sorted(live().filter(l => l.fiche === id)).map(lineRow)] }]); }
  });
  $("#dl-tout").onclick = async () => {
    const cov = Ref.coverage(lignes, justifs, ctx.ateliers.map(a => a.code)).parAtelier, ats = ateliersList(cov);
    const synth = [["Atelier", "Libellé", "Statut", "OF prévus", "Comptés", "Justifiés", "Manquants", "Avancement (%)", "Lignes"]];
    const nl = {}; live().forEach(l => nl[l.atelier] = (nl[l.atelier] || 0) + 1);
    for (const at of ats) { const v = cov[at] || {}; if (!v.attendus && !nl[at]) continue; synth.push([at, (ctx.ateliers.find(a => a.code === at) || {}).libelle || "", closed(at) ? "Clôturé" : "En cours", v.attendus || 0, v.comptes || 0, v.justifies || 0, v.nbRestants || 0, v.taux == null ? "" : Math.round(v.taux * 1000) / 10, nl[at] || 0]); }
    await XL.download(fname(`Inventaire_${C.libelle}_${App.stamp()}`), [{ name: "Synthèse", rows: synth }, { name: "Toutes les saisies", rows: [HD, ...sorted(live()).map(lineRow)] }]);
    toast("Export généré.", "ok");
  };
  $("#dl-manquants").onclick = async () => {
    const cov = Ref.coverage(lignes, justifs, ctx.ateliers.map(a => a.code)).parAtelier;
    const rows = [["Atelier", "OF", "Article(s)", "Qté OF", "Qté attendue dans l'atelier", "Opération(s) / dernier suivi", "Statut", "Motif", "Commentaire", "Justifié par", "Date"]];
    for (const at of ateliersList(cov)) {
      for (const r of (cov[at] || { restants: [] }).restants) rows.push([lab(at), r.of, r.arts.map(a => a.article).join(", "), r.arts.reduce((s, a) => s + a.qte, 0), r.arts[0].attendu ?? "", r.arts[0].ops || r.arts[0].dernier || "", "Manquant", "", "", "", ""]);
      for (const j of Object.values(justifs[K(at)] || {})) rows.push([lab(at), j.of, j.articles, "", "", "", "Justifié", j.motif, j.commentaire, j.parNom, fmtDate(j.date)]);
    }
    await XL.download(fname(`OF_manquants_${App.stamp()}`), [{ name: "OF manquants", rows }]);
  };
  $("#download-sans-of").onclick = async () => {
    await XL.download(fname(`Composants_sans_OF_${App.stamp()}`), [{ name: "Sans OF", rows: [HD, ...sorted(live().filter(l => l.sansOF)).map(lineRow)] }]);
  };
  $("#cmp-xlsx").onclick = async () => {
    const all = cmpFiltered(true);
    const det = [["Article", "Désignation", "Atelier", "Site", "OF", "Dernier suivi", "Stock X3", "Compté", "Écart", "PMP", "Écart valorisé", "Catégorie"], ...all.map(r => [r.A, r.d, r.at, siteOf(r.at), r.O, r.dernier, r.qX ?? "", r.qC ?? "", r.ec, r.pmp ?? "", r.val ?? "", r.cat])];
    const S = {}; for (const r of cmpFiltered(false)) { const s = S[r.at] = S[r.at] || [0, 0, 0, 0, 0, 0]; s[0]++; s[["Concordant", "Écart", "Inexistant", "Compté, absent de X3"].indexOf(r.cat) + 1]++; if (r.val !== null && r.cat !== "Concordant") s[5] += r.val; }
    const syn = [["Atelier", "Site", "Couples", "Concordants", "Écarts", "Inexistants", "Comptés hors X3", "Écart valorisé net"], ...Object.entries(S).map(([at, s]) => [at, siteOf(at), ...s.slice(0, 5), Math.round(s[5] * 100) / 100])];
    await XL.download(fname(`Comparaison_OF_${App.stamp()}`), [{ name: "Synthèse", rows: syn }, { name: "Comparaison", rows: det }]);
    toast("Comparaison générée.", "ok");
  };

  // ---------- temps réel ----------
  let t = null;
  const refresh = () => { clearTimeout(t); t = setTimeout(() => { renderSuivi(); computeCmp(); renderCmp(); }, 120); };
  Store.on(base + "/lignes", v => { lignes = v || {}; refresh(); });
  Store.on(base + "/justifs", v => { justifs = v || {}; refresh(); });
  Store.on(base + "/clotures", v => { clotures = v || {}; refresh(); });
  Store.on(base + "/fiches", v => { fiches = v || {}; refresh(); });
})();

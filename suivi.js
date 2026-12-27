/* Suivi de l'inventaire (sections de la v1, calculs v2) */
(async function () {
  const { $, $$, esc, fmtN, fmtQ, fmtDate, fmtDay, toast } = App;
  const ctx = await App.boot({ page: "suivi" });
  const C = ctx.campagne;
  if (!C) { $("#msg").innerHTML = '<div class="msg warn">Aucune campagne d\'inventaire n\'est ouverte.</div>'; return; }
  const base = `campagnes/${C.id}`;
  $("#msg").innerHTML = '<div class="msg info">Chargement des données…</div>';
  await Ref.load(["articles", "ofs", "encours", "exclus"]);
  $("#msg").innerHTML = "";
  const m = Ref.meta;
  $("#cmp-info").textContent = `Comparaison automatique des saisies avec le stock encours X3 (${m.encours.initial ? "données v1" : "extraction du " + fmtDay(m.encours.dateExtraction)}), par article et OF. Écarts en quantité.`;

  const visibles = App.can.voirTout(ctx) ? null : new Set(ctx.mesAteliers());
  const vis = at => !visibles || visibles.has(at);
  const siteOf = at => (ctx.ateliers.find(a => a.code === at) || {}).site || "";
  const lab = at => ctx.atelierLabel(at) || "(non affecté)";
  const labC = at => { const a = ctx.ateliers.find(x => x.code === at); return a ? (a.libelle || a.code) : (at || "(non affecté)"); };   // graphiques : désignation seule
  const fname = s => s.replace(/[\\/:*?"<>| ]+/g, "_");
  const S1 = Charts.COL.s1, S2 = Charts.COL.s2, REST = Charts.COL.reste;
  let lignes = {}, justifs = {}, clotures = {}, fiches = {}, remarques = {};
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
    // flux de fabrication : chaque OF compte une fois, même s'il est attendu dans plusieurs ateliers de son flux
    const rec = Ref.recoupementFlux(lignes);
    if (rec) { const vus = new Map(); for (const f of rec.values()) if (f.ateliers.some(vis)) f.ofs.forEach(o => vus.set(o.of, o.compte)); T.att = vus.size; T.c = [...vus.values()].filter(Boolean).length; T.j = 0; T.r = T.att - T.c; }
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
      const qX = x ? x.qte : null, qC = c ? c.q : null, ec = (qC || 0) - (qX || 0);
      cmpRows.push({ at, A, O, qX, qC, ec, d: (Ref.idx.art.get(A) || {}).d || "", dernier: (oi || {}).dernier || "" });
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
    const all = cmpFiltered(false), shown = cmpFiltered(true).sort((a, b) => Math.abs(b.ec) - Math.abs(a.ec));
    const n = k => all.filter(r => r.cat === k).length;
    $("#cmp-kpis").innerHTML = [[fmtN(all.length), "couples article / OF"], [fmtN(n("Concordant")), "concordants"], [fmtN(n("Écart")), "écarts"], [fmtN(n("Inexistant")), "inexistants (X3 non comptés)"], [fmtN(n("Compté, absent de X3")), "comptés hors X3"]]
      .map(([v, t]) => `<div class="kpi"><b>${v}</b><span>${t}</span></div>`).join("");
    $("#cmp-count").textContent = `${fmtN(shown.length)} ligne(s)${shown.length > 1000 ? " — 1 000 premières affichées, toutes dans l'Excel" : ""}`;
    $$("[data-f]").forEach(b => b.classList.toggle("primary", b.dataset.f === cmpFilter && !!cmpFilter));
    const ex = r => r.cat === "Inexistant" ? "Non" : r.cat === "Compté, absent de X3" ? "Hors X3" : r.cat === "Écart" ? "Oui — écart" : "Oui";
    $("#resultCompareBody").innerHTML = shown.slice(0, 1000).map(r => `<tr class="${r.cat === "Inexistant" ? "rouge" : ""}"><td>${esc(r.A)}</td><td class="l">${esc(r.d)}</td><td>${esc(r.at)}</td><td>${esc(r.O)}</td><td>${esc(r.dernier)}</td><td class="n">${r.qX === null ? "" : fmtQ(r.qX)}</td><td class="n">${r.qC === null ? "" : fmtQ(r.qC)}</td><td class="n"><b>${fmtQ(r.ec)}</b></td><td>${ex(r)}</td></tr>`).join("") || `<tr><td colspan="9" class="muted">Aucune ligne.</td></tr>`;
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
    const det = [["Article", "Désignation", "Atelier", "Site", "OF", "Dernier suivi", "Stock X3", "Compté", "Écart", "Catégorie"], ...all.map(r => [r.A, r.d, r.at, siteOf(r.at), r.O, r.dernier, r.qX ?? "", r.qC ?? "", r.ec, r.cat])];
    const S = {}; for (const r of cmpFiltered(false)) { const s = S[r.at] = S[r.at] || [0, 0, 0, 0, 0, 0]; s[0]++; s[["Concordant", "Écart", "Inexistant", "Compté, absent de X3"].indexOf(r.cat) + 1]++; if (r.cat !== "Concordant") s[5] += r.ec; }
    const syn = [["Atelier", "Site", "Couples", "Concordants", "Écarts", "Inexistants", "Comptés hors X3", "Écart net en quantité"], ...Object.entries(S).map(([at, s]) => [at, siteOf(at), ...s.slice(0, 5), Math.round(s[5] * 1000) / 1000])];
    await XL.download(fname(`Comparaison_OF_${App.stamp()}`), [{ name: "Synthèse", rows: syn }, { name: "Comparaison", rows: det }]);
    toast("Comparaison générée.", "ok");
  };

  // ---------- temps réel ----------
  let t = null;
  // ---------- recoupement par flux ----------
  const etatAt = at => closed(at) ? "terminee" : Object.values(lignes).some(l => !l.supprime && l.atelier === at) ? "encours" : "attente";
  const ETATS = { terminee: ["ok", "Terminée"], encours: ["warn", "En cours"], attente: ["", "En attente"] };
  function fluxData() {
    const rec = Ref.recoupementFlux(lignes); if (!rec) return null;
    return [...rec.values()].filter(f => f.ateliers.some(vis)).map(f => {
      const et = f.ateliers.map(etatAt), ok = et.every(e => e === "terminee");
      const nVal = f.nonComptes.filter(o => Object.values(remarques[K(o.of)] || {}).some(r => r.texte)).length;
      return { f, et, ok, nVal };
    }).sort((a, b) => (b.ok - a.ok) || (b.f.nonComptes.length - a.f.nonComptes.length) || (b.f.ofs.length - a.f.ofs.length));
  }
  function renderFlux() {
    const d = fluxData(); $("#bloc-flux").classList.toggle("hidden", !d); if (!d) return;
    $("#tb-flux").innerHTML = d.map(({ f, et, ok, nVal }) => `<tr><td class="l"><b>${f.ateliers.map(a => esc(lab(a))).join(" → ")}</b></td>
      <td class="l">${f.ateliers.map((a, i) => `<span class="chip ${ETATS[et[i]][0]}" title="${esc(lab(a))}">${esc(labC(a))} : ${ETATS[et[i]][1]}</span>`).join(" ")}</td>
      <td class="n">${fmtN(f.ofs.length)}</td><td class="n">${fmtN(f.ofs.length - f.nonComptes.length)}</td>
      <td class="n">${ok ? (f.nonComptes.length ? `<b style="color:var(--err)">${fmtN(f.nonComptes.length)}</b>` : "0") : '<span class="muted">—</span>'}</td>
      <td class="n">${ok && f.nonComptes.length ? fmtN(nVal) + " / " + fmtN(f.nonComptes.length) : '<span class="muted">—</span>'}</td>
      <td>${ok ? '<span class="chip ok">Disponible</span>' : '<span class="chip warn">En attente de fin de saisie</span>'}</td></tr>`).join("") || `<tr><td colspan="7" class="muted">Aucun flux.</td></tr>`;
  }
  $("#dl-flux").onclick = async () => {
    const d = fluxData() || [], rows = [["Flux", "Ateliers terminés", "État du flux", "OF", "Article", "Qté prévue", "Calcul", "Qté comptée", "Compté dans", "Statut", "Remarques des superviseurs"]];
    for (const { f, et, ok } of d) for (const o of f.ofs) {
      const r = Object.values(remarques[K(o.of)] || {});
      rows.push([f.ateliers.map(lab).join(" → "), et.filter(e => e === "terminee").length + "/" + f.ateliers.length, ok ? "Terminé" : "En cours", o.of, o.article, o.prevue, o.source, o.compte ? o.qte : "", o.ou.map(lab).join(", "),
        o.compte ? "Compté" : ok ? "OF non compté – À vérifier !" : "Non compté (flux en cours)", r.map(x => `${x.auteurNom}${x.atelier ? " (" + lab(x.atelier) + ")" : ""} : ${x.texte} (${fmtDate(x.date)})`).join(" | ")]);
    }
    await XL.download(fname(`Recoupement_flux_${App.stamp()}`), [{ name: "Recoupement par flux", rows }]);
  };
  // ---------- détail des quantités prévues (une ligne par article / composant, OF et atelier) ----------
  const STAT = { "Dépassement": "err", "Non compté": "err", "Écart (en moins)": "warn", "Saisie en cours": "warn", "Dans la tolérance": "ok", "Conforme": "ok" };
  const desA = A => (Ref.idx.art.get(A) || {}).d || "";
  let prevRows = [], prevLim = 200;
  function computePrev() {
    const d = Ref.detailPrevues(lignes, closed); $("#bloc-prev").classList.toggle("hidden", !d); if (!d) return;
    prevRows = d.filter(r => r.parAtelier.some(p => vis(p.atelier))).flatMap(r => r.parAtelier.map(p => ({ r, p })));
    const tol = String(Ref.MP.tolerance).replace(".", ",");
    $("#prev-info").textContent = `Matières premières : prévue restante = qté prévue − qté réalisée de l'OF, tolérance de dépassement ${tol} %. Autres : qté consommée − qté réalisée. La quantité prévue restante vaut pour l'ensemble du flux : elle est comparée au total saisi dans tous ses ateliers. L'article et son composant avant transformation sont cumulés. Les composants post-consommation (articles exclus) ne sont pas affichés.`;
    const at = $("#pv-at").value, st = $("#pv-st").value;
    $("#pv-at").innerHTML = '<option value="">Tous les ateliers</option>' + [...new Set(prevRows.map(x => x.p.atelier))].sort().map(a => `<option value="${esc(a)}">${esc(lab(a))}</option>`).join(""); $("#pv-at").value = at;
    $("#pv-st").innerHTML = '<option value="">Tous les statuts</option>' + [...new Set([...prevRows.map(x => x.r.statut), ...(st ? [st] : [])])].sort().map(s => `<option>${esc(s)}</option>`).join(""); $("#pv-st").value = st;
  }
  const prevFiltre = () => { const q = $("#pv-q").value.trim().toUpperCase(), mp = $("#pv-mp").value, at = $("#pv-at").value, st = $("#pv-st").value;
    return prevRows.filter(({ r, p }) => (!mp || r.mp) && (!at || p.atelier === at) && (!st || r.statut === st) && (!q || r.article.includes(q) || r.composants.some(c => c.includes(q)) || r.of.includes(q))); };
  function renderPrev() {
    const l = prevFiltre(), n = (v, u) => v === null ? '<span class="muted">—</span>' : fmtQ(Math.round(v * 1000) / 1000);
    $("#tb-prev").innerHTML = l.slice(0, prevLim).map(({ r, p }) => `<tr><td><span class="art">${esc(r.article)}</span><br><small class="muted">${esc(desA(r.article))}</small></td>
      <td>${r.composants.map(c => `<div><span class="art">${esc(c)}</span><br><small class="muted">${esc(desA(c))}</small></div>`).join("") || '<span class="muted">Article lui-même</span>'}</td>
      <td class="fl">${r.ateliers.map(a => esc(lab(a))).join(" → ")}</td><td><b>${esc(r.of)}</b></td><td>${esc(lab(p.atelier))}${p.horsFlux ? ' <small class="muted">(hors flux)</small>' : ""}</td>
      <td class="n">${n(r.prevue)}</td><td class="n">${n(r.realisee)}</td><td class="n" title="${esc(r.formule)}"><b>${n(r.reste)}</b></td><td class="n">${n(p.qte)}</td><td class="n">${n(r.vu ? r.total : null)}</td>
      <td class="n">${r.ecart === null ? n(null) : (r.ecart > 0 ? "+" : "") + n(r.ecart)}</td><td><span class="chip ${STAT[r.statut] || ""}">${esc(r.statut === "Dépassement" ? Ref.msgDep(r.pct) : r.statut === "Écart (en moins)" ? Ref.msgMoins(r.pct) : r.statut)}</span></td></tr>`).join("") || '<tr><td colspan="12">Aucune ligne ne correspond aux filtres.</td></tr>';
    $("#pv-n").textContent = fmtN(l.length) + " ligne(s)";
    $("#pv-plus").innerHTML = l.length > prevLim ? `<button class="b">Afficher la suite (${fmtN(l.length - prevLim)} lignes)</button>` : "";
    if ($("#pv-plus button")) $("#pv-plus button").onclick = () => { prevLim += 200; renderPrev(); };
  }
  ["#pv-q", "#pv-mp", "#pv-at", "#pv-st"].forEach(s => $(s).addEventListener("input", () => { prevLim = 200; renderPrev(); }));
  $("#pv-xlsx").onclick = async () => {
    const r3 = x => x === null ? "" : Math.round(x * 1000) / 1000;
    await XL.download(fname(`Quantites_prevues_${App.stamp()}`), [{ name: "Quantités prévues", rows: [["Code article", "Désignation", "Composant", "Désignation du composant", "Flux", "OF", "Atelier concerné", "Hors flux", "Qté prévue", "Qté réalisée", "Qté prévue restante dans l'atelier", "Formule", "Tolérance (%)", "Qté saisie par l'atelier", "Qté totale saisie dans le flux", "Écart", "Écart (%)", "Statut"],
      ...prevFiltre().map(({ r, p }) => [r.article, desA(r.article), r.composants.join(", ") || "Article lui-même", r.composants.map(desA).join(", "), r.ateliers.map(lab).join(" → "), r.of, lab(p.atelier), p.horsFlux ? "Oui" : "", r3(r.prevue), r3(r.realisee), r3(r.reste), r.formule, r.tol, r3(p.qte), r.vu ? r3(r.total) : "", r3(r.ecart), r.pct === null ? "" : Math.round(r.pct * 10) / 10, r.statut])] }]);
  };
  const refresh = () => { clearTimeout(t); t = setTimeout(() => { renderSuivi(); renderFlux(); computePrev(); renderPrev(); computeCmp(); renderCmp(); }, 120); };
  Store.on(base + "/remarquesFlux", v => { remarques = v || {}; refresh(); });
  Store.on(base + "/lignes", v => { lignes = v || {}; refresh(); });
  Store.on(base + "/justifs", v => { justifs = v || {}; refresh(); });
  Store.on(base + "/clotures", v => { clotures = v || {}; refresh(); });
  Store.on(base + "/fiches", v => { fiches = v || {}; refresh(); });
})();

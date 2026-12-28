/* Recoupement centralisé : un seul tableau pour tous les flux (OF non comptés, dépassements et écarts sur le cumul des ateliers).
   Page ouverte par « Terminer saisie » ; la fiche d'inventaire reste consultable. */
(async function () {
  const { $, $$, esc, fmtDate, fmtN, fmtQ, nowIso, toast, journal } = App;
  const ctx = await App.boot({ page: "recoupement" });
  const C = ctx.campagne, msg = (t, type = "warn") => { $("#msg").innerHTML = t ? `<div class="msg ${type}">${t}</div>` : ""; };
  if (!C) { msg("Aucune campagne d'inventaire n'est ouverte."); return; }
  const base = `campagnes/${C.id}`;
  await Ref.load(["articles", "ofs", "liens", "exclus"]);
  if (!Ref.idx.flux) { msg("Le recoupement par flux demande la gamme de fabrication (GAMMEFAB) et YListOFFerm dans Référentiels X3."); return; }

  const admin = ctx.user.role === "admin", tous = App.can.piloter(ctx) || admin || ctx.user.role === "planification";
  const mes = tous ? ctx.ateliers.filter(a => a.actif !== false && Ref.idx.fluxByAtelier.has(a.code)).map(a => a.code) : ctx.mesAteliers();
  const P = App.param("atelier");
  let AT = P && mes.includes(P) ? P : tous ? "" : mes[0] || "";          // "" : tous les ateliers (administration, planification)
  $("#atelier").innerHTML = (tous ? `<option value="">Tous les ateliers</option>` : "") + App.ateliersOptions(ctx, mes, AT);
  if (!AT) $("#atelier").value = "";
  if (App.param("fin")) toast("Saisie de l'atelier terminée : l'atelier est clôturé.", "ok", 6000);

  let lignes = {}, clotures = {}, remarques = {}, T = null, limite = 200;
  const brouillons = new Map();
  const isClosed = a => !!(clotures[K(a)] && clotures[K(a)].statut === "cloture");
  const nom = a => ctx.atelierLabel(a), L = a => esc(nom(a)), fluxNom = ats => ats.map(nom).join(" → ");
  const ETATS = { terminee: ["ok", "Terminée"], encours: ["warn", "En cours"], attente: ["", "En attente"] };
  const etatAtelier = a => isClosed(a) ? "terminee" : Object.values(lignes).some(l => !l.supprime && l.atelier === a) ? "encours" : "attente";
  const rq = r => Object.values(remarques[K(r.id)] || {}).filter(x => x.texte).sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const maRq = r => (remarques[K(r.id)] || {})[ctx.user.uid];
  const r3 = x => Math.round(x * 1000) / 1000, des = A => (Ref.idx.art.get(A) || {}).d || "";
  const visible = r => !AT || r.ateliers.includes(AT) || (r.parAtelier || []).some(p => p.atelier === AT);
  const peutRemarquer = () => admin || (!!AT && App.can.saisir(ctx, AT));

  function calcul() {
    const t = Ref.tableauRecoupement(lignes, isClosed), ordre = { dep: 0, nc: 1, moins: 2 };
    t.rows = t.rows.filter(visible).sort((a, b) => (ordre[a.type] - ordre[b.type]) || a.key.localeCompare(b.key) || a.article.localeCompare(b.article) || a.of.localeCompare(b.of));
    t.detail = t.detail.filter(visible); t.attente = t.attente.filter(visible).sort((a, b) => b.n - a.n);
    t.nFluxOk = new Set([...t.termines].filter(k => !AT || k.split(" → ").includes(AT))).size;
    return t;
  }
  const filtre = r => { const q = $("#f-q").value.trim().toUpperCase(), ty = $("#f-type").value, fx = $("#f-flux").value;
    return (!ty || r.type === ty) && (!$("#f-site").value || r.site === $("#f-site").value) && (!fx || r.key === fx) && (!q || r.article.includes(q) || r.of.includes(q) || des(r.article).toUpperCase().includes(q)) && (!$("#f-sans").checked || !rq(r).length); };

  const detTxt = d => `${d.article} (${nom(d.atelier)}) : ${fmtQ(r3(d.qte))} ${d.unite}` + (d.lien === null ? "" : ` ÷ lien ${fmtQ(Math.round(d.lien * 1e4) / 1e4)} = ${fmtQ(r3(d.conv))}`);
  function ligne(r) {
    const m = maRq(r), txt = brouillons.has(r.id) ? brouillons.get(r.id) : m ? m.texte : "", saisi = r.type !== "nc" || r.total > 0;
    return `<tr data-id="${esc(r.id)}"><td><span class="art">${esc(r.article)}</span><br><small class="muted">${esc(des(r.article))}${r.pf ? "" : " · composant"}</small></td>
      <td class="fl">${r.ateliers.map(L).join(" → ")}</td><td><b>${esc(r.of)}</b>${r.site ? `<br><small class="muted">Site ${esc(r.site)}</small>` : ""}</td>
      <td><span class="chip ${r.type === "moins" ? "warn" : "err"}">${esc(r.remarque)}</span>${saisi ? `<div class="tot">Quantité totale saisie : <b>${fmtQ(r3(r.total))}</b></div>
        <ul>${r.parAtelier.map(p => `<li><span>${L(p.atelier)}${p.horsFlux ? ' <small class="muted">(hors flux)</small>' : ""}</span><b>${fmtQ(r3(p.qte))}</b></li>`).join("")}</ul>${r.det.map(d => `<small class="muted" style="display:block">dont composant ${esc(detTxt(d))}</small>`).join("")}` : ""}</td>
      <td class="rq-l">${rq(r).filter(x => !peutRemarquer() || x !== m).map(x => `<div><b>${esc(x.auteurNom)}</b>${x.atelier ? " · " + L(x.atelier) : ""}<br>${esc(x.texte)}<br><small class="muted">${esc(fmtDate(x.date))}</small></div>`).join("") || (peutRemarquer() ? "" : '<span class="muted">Aucune remarque</span>')}${peutRemarquer() ? `<div class="moi"><textarea rows="2" data-rq="${esc(r.id)}" aria-label="Remarque pour ${esc(r.of)}" placeholder="Votre remarque">${esc(txt)}</textarea><button class="b primary" data-act="save">Enregistrer</button>${m && m.texte ? ` <small class="muted">Enregistrée par <b>${esc(m.auteurNom)}</b>${m.atelier ? " · " + L(m.atelier) : ""}, ${esc(fmtDate(m.date))}</small>` : ""}</div>` : ""}</td></tr>`;
  }
  const ligneAttente = f => `<tr class="att"><td>—</td><td class="fl">${f.ateliers.map(a => { const e = ETATS[etatAtelier(a)]; return `<span class="chip ${e[0]}">${L(a)} : ${e[1]}</span>`; }).join(" → ")}</td><td>${fmtN(f.n)} OF</td>
      <td>En attente de la fin de saisie de : <b>${f.ateliers.filter(a => !isClosed(a)).map(L).join(", ")}</b></td>
      <td class="rq-l">${peutRemarquer() ? '<textarea rows="1" disabled placeholder="Désactivée : flux non terminé" title="Disponible quand tous les ateliers concernés du flux auront terminé leur saisie"></textarea><button class="b" disabled>Enregistrer</button>' : ""}</td></tr>`;

  function render() {
    if (!tous && !AT) { $("#tb").innerHTML = '<tr><td colspan="5" class="muted">Aucun atelier ne vous est affecté.</td></tr>'; return; }
    T = calcul();
    const cl = clotures[K(AT)], closed = !!AT && isClosed(AT);
    if (AT) { const e = ETATS[etatAtelier(AT)]; $("#etat-at").innerHTML = `<span class="chip ${e[0]}">${e[1]}</span>` + (closed ? ` <small class="muted">le ${esc(fmtDate(cl.date))} par ${esc(cl.parNom)}</small>` : ""); } else $("#etat-at").innerHTML = "";
    $("#lien-fiche").classList.toggle("hidden", !AT); $("#lien-fiche").href = "inventaire.html?atelier=" + encodeURIComponent(AT);
    $("#b-close").classList.toggle("hidden", !AT || closed || !App.can.justifier(ctx, AT));
    $("#b-reopen").classList.toggle("hidden", !closed || !App.can.rouvrir(ctx));
    const n = t => T.rows.filter(r => r.type === t).length;
    $("#resume").innerHTML = [[`${fmtN(T.nFluxOk)} / ${fmtN(T.nFluxOk + T.attente.length)}`, "flux terminés"], [fmtN(n("nc")), "OF non comptés"], [fmtN(n("dep")), "dépassements"], [fmtN(n("moins")), "écarts en moins"], [`${fmtN(T.rows.filter(r => rq(r).length).length)} / ${fmtN(T.rows.length)}`, "lignes avec remarque"]]
      .map(([v, t]) => `<div class="kpi"><b>${v}</b><span>${t}</span></div>`).join("");
    const nc = Ref.idx.ateliersNonConcernes || [];
    $("#hors").innerHTML = nc.length ? `Ateliers non concernés par l'inventaire, exclus des flux : ${nc.map(L).join(", ")}` : "";
    const cle = $("#f-flux").value, keys = new Map([...T.rows, ...T.attente].map(r => [r.key, r.ateliers]));
    $("#f-flux").innerHTML = '<option value="">Tous les flux</option>' + [...keys].sort((a, b) => a[0].localeCompare(b[0])).map(([k, ats]) => `<option value="${esc(k)}">${esc(fluxNom(ats))}</option>`).join("");
    $("#f-flux").value = keys.has(cle) ? cle : "";
    const st = $("#f-site").value, sites = [...new Set([...T.rows.map(r => r.site).filter(Boolean), ...(st ? [st] : [])])].sort();
    $("#f-site").innerHTML = '<option value="">Tous les sites</option>' + sites.map(x => `<option>${esc(x)}</option>`).join(""); $("#f-site").value = st; $("#f-site").classList.toggle("hidden", sites.length < 2 && !st);
    // le champ en cours de saisie garde son focus quand une autre saisie arrive en direct
    const act = document.activeElement, foc = act && act.dataset && act.dataset.rq ? [act.dataset.rq, act.selectionStart, act.selectionEnd] : null, wrap = $(".rec-wrap"), haut = wrap.scrollTop;
    const ty = $("#f-type").value, fx = $("#f-flux").value, q = $("#f-q").value.trim();
    const rows = T.rows.filter(filtre), att = (!ty || ty === "att") && !q && !st && !$("#f-sans").checked ? T.attente.filter(f => !fx || f.key === fx) : [];
    $("#tb").innerHTML = rows.slice(0, limite).map(ligne).join("") + (rows.length <= limite ? att.map(ligneAttente).join("") : "")
      || `<tr><td colspan="5">${T.rows.length || T.attente.length ? "Aucune ligne ne correspond aux filtres." : "Aucun OF non compté, dépassement ou écart."}</td></tr>`;
    $("#compte").textContent = `${fmtN(rows.length)} ligne(s)${att.length ? ` · ${fmtN(att.length)} flux en attente` : ""}`;
    $("#plus").innerHTML = rows.length > limite ? `<button class="b" id="b-plus">Afficher la suite (${fmtN(rows.length - limite)} lignes)</button>` : "";
    if ($("#b-plus")) $("#b-plus").onclick = () => { limite += 200; render(); };
    wrap.scrollTop = haut;
    if (foc) { const t = $$("#tb textarea[data-rq]").find(x => x.dataset.rq === foc[0]); if (t) { t.focus({ preventScroll: true }); t.setSelectionRange(foc[1], foc[2]); } }
  }
  const recharge = () => { limite = 200; $(".rec-wrap").scrollTop = 0; render(); };
  $("#atelier").onchange = () => { AT = $("#atelier").value; $("#f-flux").value = ""; history.replaceState(null, "", "recoupement.html" + (AT ? "?atelier=" + encodeURIComponent(AT) : "")); recharge(); };
  $("#f-q").oninput = recharge; ["#f-type", "#f-site", "#f-flux", "#f-sans"].forEach(s => $(s).onchange = recharge);
  $("#tb").addEventListener("input", ev => { if (ev.target.dataset.rq) brouillons.set(ev.target.dataset.rq, ev.target.value); });
  $("#tb").addEventListener("click", async ev => {
    const b = ev.target.closest("[data-act=save]"); if (!b) return;
    const tr = b.closest("tr"), r = T.rows.find(x => x.id === tr.dataset.id), t = $("textarea", tr).value.trim();
    if (!r || !r.ateliers.every(isClosed)) return toast("Un atelier du flux a rouvert sa saisie : la remarque n'est pas disponible.", "warn");
    if (!t) return toast("Saisissez une remarque.", "warn");
    const avant = maRq(r), v = { of: r.of, article: r.article, flux: r.key, type: r.remarque, texte: t, auteur: ctx.user.uid, auteurNom: ctx.user.nom, atelier: AT, date: nowIso(), valide: true, valideLe: nowIso() };
    b.disabled = true;
    try { await Store.set(`${base}/remarquesFlux/${K(r.id)}/${ctx.user.uid}`, v); brouillons.delete(r.id);
      await journal(ctx, "remarque", r.of, avant ? "remarque modifiée" : "remarque enregistrée", avant, v); toast("Remarque enregistrée.", "ok"); }
    catch (e) { b.disabled = false; toast("Enregistrement impossible : " + e.message, "err", 7000); }
  });
  $("#b-close").onclick = async () => {
    if (!confirm("Terminer la saisie de l'atelier " + nom(AT) + " ? Ses fiches passeront en lecture seule.")) return;
    const cl = clotures[K(AT)], v = Object.assign({}, cl || {}, { statut: "cloture", date: nowIso(), par: ctx.user.uid, parNom: ctx.user.nom });
    try { await Store.set(`${base}/clotures/${K(AT)}`, v); await journal(ctx, "cloture", AT, "fin de saisie", cl, v); toast("Saisie de l'atelier terminée.", "ok"); } catch (e) { toast(e.message, "err", 7000); }
  };
  $("#b-reopen").onclick = async () => {
    const motif = prompt("Motif de la réouverture (ex. écart à recompter) :"); if (!motif) return;
    const cl = clotures[K(AT)];
    await Store.update(`${base}/clotures/${K(AT)}`, { statut: "ouvert", ["reouvertures/" + Store.key()]: { date: nowIso(), parNom: ctx.user.nom, motif } });
    await journal(ctx, "cloture", AT, "réouverture", cl, { motif }); toast("Atelier rouvert.", "ok");
  };
  $("#b-xlsx").onclick = async () => {
    if (!T) return;
    const hd = ["Site", "Article", "Désignation", "Flux", "OF", "Remarque", "Quantité totale saisie", "Quantité saisie par atelier", "Dont composants", "Qté prévue", "Écart", "Écart (%)", "Remarques des superviseurs"];
    const lg = r => [r.site, r.article, des(r.article), fluxNom(r.ateliers), r.of, r.remarque, r3(r.total), r.parAtelier.map(p => `${nom(p.atelier)}${p.horsFlux ? " (hors flux)" : ""} : ${r3(p.qte)}`).join(" | "), r.det.map(detTxt).join(" | "), r.prevue ?? "", r.prevue === null ? "" : r3(r.total - r.prevue), r.pct === null ? "" : Math.round(r.pct * 10) / 10,
      rq(r).map(x => `${x.auteurNom}${x.atelier ? " (" + nom(x.atelier) + ")" : ""} : ${x.texte} (${fmtDate(x.date)})`).join(" | ")];
    await XL.download(`Recoupement_${AT || "tous"}_${App.stamp()}`.replace(/[\\/:*?"<>| ]+/g, "_"), [
      { name: "Recoupement", rows: [hd, ...T.rows.map(lg)] }, { name: "Détail tous les OF", rows: [hd, ...T.detail.map(lg)] },
      { name: "Flux en attente", rows: [["Flux", "Nombre d'OF", "Ateliers non terminés"], ...T.attente.map(f => [fluxNom(f.ateliers), f.n, f.ateliers.filter(a => !isClosed(a)).map(nom).join(", ")])] }]);
  };
  let t = null; const refresh = () => { clearTimeout(t); t = setTimeout(render, 120); };
  Store.on(base + "/lignes", v => { lignes = Ref.lignesUtiles(v); refresh(); });
  Store.on(base + "/clotures", v => { clotures = v || {}; refresh(); });
  Store.on(base + "/remarquesFlux", v => { remarques = v || {}; refresh(); });
})();

/* Recoupement centralisé : un seul tableau pour tous les flux (OF non comptés, dépassements et écarts sur le cumul des ateliers).
   Page ouverte par « Terminer saisie » ; la fiche d'inventaire reste consultable. */
(async function () {
  const CFG = APP_CONFIG;
  const { $, $$, esc, fmtDate, fmtN, fmtQ, nowIso, toast, journal } = App;
  const ctx = await App.boot({ page: "recoupement" });
  const C = ctx.campagne, msg = (t, type = "warn") => { $("#msg").innerHTML = t ? `<div class="msg ${type}">${t}</div>` : ""; };
  if (!C) { msg("Aucune campagne d'inventaire n'est ouverte."); return; }
  const base = `campagnes/${C.id}`;
  await Ref.load(["articles", "ofs", "liens", "exclus"]);
  if (!Ref.idx.flux) { msg("Le recoupement par flux demande la gamme de fabrication (GAMMEFAB) et YListOFFerm dans Référentiels X3."); return; }

  const admin = ctx.user.role === "admin", manager = ctx.user.role === "manager", tous = admin || manager || ctx.user.role === "planification";
  const mes = tous ? ctx.mesAteliers().filter(a => Ref.idx.fluxByAtelier.has(a)) : ctx.mesAteliers();
  const P = App.param("atelier");
  let AT = P && mes.includes(P) ? P : tous ? "" : mes[0] || "";          // "" : tous les ateliers (administration, planification)
  $("#atelier").innerHTML = (tous ? `<option value="">Tous les ateliers</option>` : "") + App.ateliersOptions(ctx, mes, AT);
  if (!AT) $("#atelier").value = "";
  if (App.param("fin")) toast("Saisie de l'atelier terminée : l'atelier est clôturé.", "ok", 6000);

  let lignes = {}, clotures = {}, remarques = {}, validations = {}, histo = {}, T = null, BRUT = null, limite = 200, occupe = false;
  const brouillons = new Map();
  const isClosed = a => !!(clotures[K(a)] && clotures[K(a)].statut === "cloture");
  const nom = a => ctx.atelierLabel(a), L = a => esc(nom(a)), fluxNom = ats => ats.map(nom).join(" → ");
  const ETATS = { terminee: ["ok", "Terminée"], encours: ["warn", "En cours"], attente: ["", "En attente"] };
  const etatAtelier = a => isClosed(a) ? "terminee" : Object.values(lignes).some(l => !l.supprime && l.atelier === a) ? "encours" : "attente";
  const rq = r => Object.values(remarques[K(r.id)] || {}).filter(x => x.texte).sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const nonArgumente = r => rq(r).every(x => x.auto);          // aucune remarque, ou seulement la remarque automatique
  const maRq = r => (remarques[K(r.id)] || {})[ctx.user.uid];
  const r3 = x => Math.round(x * 1000) / 1000, des = A => (Ref.idx.art.get(A) || {}).d || "";
  const deAtelier = (r, at) => r.ateliers.includes(at) || (r.parAtelier || []).some(p => p.atelier === at);
  const visible = r => AT ? deAtelier(r, AT) : !manager || mes.some(a => deAtelier(r, a));
  // validation globale d'un atelier : « attente » (du manager), « valide » (par le manager) ; annulée : la liste redevient modifiable
  const vld = a => { const v = validations[K(a)]; return v && v.statut !== "annulee" ? v : null; };
  const peutRemarquer = () => (admin || (!!AT && App.can.saisir(ctx, AT))) && !(AT && vld(AT));
  const verrou = m => !!(m && m.atelier && vld(m.atelier));          // remarque d'un atelier déjà validé : figée

  function calcul() {
    BRUT = Ref.tableauRecoupement(lignes, isClosed);
    const t = Object.assign({}, BRUT), ordre = { dep: 0, nc: 1, moins: 2 };
    t.rows = t.rows.filter(visible).sort((a, b) => (ordre[a.type] - ordre[b.type]) || a.key.localeCompare(b.key) || a.article.localeCompare(b.article) || a.of.localeCompare(b.of));
    t.detail = t.detail.filter(visible); t.attente = t.attente.filter(visible).sort((a, b) => b.n - a.n);
    t.nFluxOk = new Set([...t.termines].filter(k => !AT || k.split(" → ").includes(AT))).size;
    return t;
  }
  const filtre = r => { const q = $("#f-q").value.trim().toUpperCase(), ty = $("#f-type").value, fx = $("#f-flux").value;
    return (!ty || r.type === ty) && (!$("#f-site").value || r.site === $("#f-site").value) && (!fx || r.key === fx) && (!q || r.article.includes(q) || r.of.includes(q) || des(r.article).toUpperCase().includes(q)) && (!$("#f-sans").checked || nonArgumente(r)); };

  const detTxt = d => `${d.article} (${nom(d.atelier)}) : ${fmtQ(r3(d.qte))} ${d.unite}` + (d.lien === null ? "" : ` ÷ lien ${fmtQ(Math.round(d.lien * 1e4) / 1e4)} = ${fmtQ(r3(d.conv))}`);
  function ligne(r) {
    const m = maRq(r), txt = brouillons.has(r.id) ? brouillons.get(r.id) : m ? m.texte : "", saisi = r.type !== "nc" || r.total > 0, ecrit = peutRemarquer() && !verrou(m);
    return `<tr data-id="${esc(r.id)}"><td><span class="art">${esc(r.article)}</span><br><small class="muted">${esc(des(r.article))}${r.pf ? "" : " · composant"}</small></td>
      <td class="fl">${r.ateliers.map(L).join(" → ")}</td><td><b>${esc(r.of)}</b>${r.site ? `<br><small class="muted">Site ${esc(r.site)}</small>` : ""}</td>
      <td><span class="chip ${r.type === "moins" ? "warn" : "err"}">${esc(r.remarque)}</span>${saisi ? `<div class="tot">Quantité totale saisie : <b>${fmtQ(r3(r.total))}</b></div>
        <ul>${r.parAtelier.map(p => `<li><span>${L(p.atelier)}${p.horsFlux ? ' <small class="muted">(hors flux)</small>' : ""}</span><b>${fmtQ(r3(p.qte))}</b></li>`).join("")}</ul>${r.det.map(d => `<small class="muted" style="display:block">dont composant ${esc(detTxt(d))}</small>`).join("")}` : ""}</td>
      <td class="rq-l">${rq(r).filter(x => !ecrit || x !== m).map(x => `<div><b>${esc(x.auteurNom)}</b>${x.atelier ? " · " + L(x.atelier) : ""}<br>${esc(x.texte)}<br><small class="muted">${esc(fmtDate(x.date))}</small></div>`).join("") || (ecrit ? "" : '<span class="muted">Aucune remarque</span>')}${ecrit ? `<div class="moi"><textarea rows="2" data-rq="${esc(r.id)}" aria-label="Remarque pour ${esc(r.of)}" placeholder="Votre remarque">${esc(txt)}</textarea><button class="b primary" data-act="save">Enregistrer</button>${m && m.texte ? ` <small class="muted">Enregistrée par <b>${esc(m.auteurNom)}</b>${m.atelier ? " · " + L(m.atelier) : ""}, ${esc(fmtDate(m.date))}</small>` : ""}</div>` : ""}</td></tr>`;
  }
  const ligneAttente = f => `<tr class="att"><td>—</td><td class="fl">${f.ateliers.map(a => { const e = ETATS[etatAtelier(a)]; return `<span class="chip ${e[0]}">${L(a)} : ${e[1]}</span>`; }).join(" → ")}</td><td>${fmtN(f.n)} OF</td>
      <td>En attente de la fin de saisie de : <b>${f.ateliers.filter(a => !isClosed(a)).map(L).join(", ")}</b></td>
      <td class="rq-l">${peutRemarquer() ? '<textarea rows="1" disabled placeholder="Désactivée : flux non terminé" title="Disponible quand tous les ateliers concernés du flux auront terminé leur saisie"></textarea><button class="b" disabled>Enregistrer</button>' : ""}</td></tr>`;

  function render() {
    if (!tous && !AT) { $("#tb").innerHTML = '<tr><td colspan="5" class="muted">Aucun atelier ne vous est affecté.</td></tr>'; return; }
    T = calcul();
    const cl = clotures[K(AT)], closed = !!AT && isClosed(AT);
    if (AT) { const e = ETATS[etatAtelier(AT)]; $("#etat-at").innerHTML = `<span class="chip ${e[0]}">${e[1]}</span>` + (closed ? ` <small class="muted">le ${esc(fmtDate(cl.date))} par ${esc(cl.parNom)}</small>` : ""); } else $("#etat-at").innerHTML = "";
    $("#lien-fiche").classList.toggle("hidden", !AT || manager); $("#lien-fiche").href = "inventaire.html?atelier=" + encodeURIComponent(AT);
    $("#b-close").classList.toggle("hidden", !AT || closed || !App.can.justifier(ctx, AT));
    $("#b-reopen").classList.toggle("hidden", !closed || !App.can.rouvrir(ctx) || !!vld(AT));
    renderValidation();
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
    const avant = maRq(r), v = { of: r.of, article: r.article, flux: r.key, type: r.remarque, texte: t, auteur: ctx.user.uid, auteurNom: ctx.user.nom, atelier: AT, atelierKey: AT ? K(AT) : null, date: nowIso(), valide: true, valideLe: nowIso() };
    if ((AT && vld(AT)) || verrou(avant)) return toast("Le recoupement de l'atelier est validé : les remarques ne sont plus modifiables.", "warn", 6000);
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
  // ---------- validation globale de l'atelier et mail au manager ----------
  const STATUTS = { attente: ["warn", "En attente de validation manager"], valide: ["ok", "Validé par le manager"] };
  const statutTxt = v => v ? `<span class="chip ${STATUTS[v.statut][0]}">${STATUTS[v.statut][1]}</span>` : '<span class="chip">Non validé</span>';
  const lignesDe = a => BRUT.rows.filter(r => deAtelier(r, a)), attenteDe = a => BRUT.attente.filter(f => deAtelier(f, a));
  // empreinte de la liste : signale un recoupement qui a changé après la validation (réouverture d'un autre atelier, nouvel import…)
  const empreinte = rows => { let x = 5381; for (const c of rows.map(r => [r.id, r.type, r3(r.total), r.prevue === null ? "" : r3(r.prevue)].join("~")).sort().join("|")) x = ((x * 33) ^ c.charCodeAt(0)) >>> 0; return rows.length + "-" + x.toString(36); };
  const change = a => { const v = vld(a); return !!v && (attenteDe(a).length > 0 || empreinte(lignesDe(a)) !== v.empreinte); };
  const peutValider = () => !!AT && App.can.justifier(ctx, AT);          // superviseur de l'atelier ou administrateur
  const evt = (action, detail) => ({ [`validationsHistorique/${K(AT)}/${Store.key()}`]: { date: nowIso(), auteur: ctx.user.uid, auteurNom: ctx.user.nom, role: ctx.user.role, action, detail: detail || "" } });

  function renderValidation() {
    const box = $("#val");
    if (!AT) {
      box.innerHTML = `<div class="val-tete"><strong>Validation du recoupement par atelier</strong></div><div class="tbl-wrap" style="max-height:320px"><table class="t"><thead><tr><th class="l">Atelier</th><th>Saisie</th><th>Statut</th><th class="l">Validé par le superviseur</th><th class="n">Lignes</th><th class="n">Sans argument</th><th>Mail envoyé le</th><th class="l">Validé par le manager</th></tr></thead><tbody>${mes.map(a => { const v = vld(a), e = ETATS[etatAtelier(a)];
        return `<tr><td class="l"><a href="recoupement.html?atelier=${encodeURIComponent(a)}">${L(a)}</a></td><td><span class="chip ${e[0]}">${e[1]}</span></td><td>${statutTxt(v)}${change(a) ? ' <span class="chip err">Modifié depuis</span>' : ""}</td><td class="l">${v ? `${esc(v.valideParNom)}, ${esc(fmtDate(v.valideLe))}` : ""}</td><td class="n">${v ? fmtN(v.nbLignes) : ""}</td><td class="n">${v ? fmtN(v.nbAuto) : ""}</td><td>${v ? (v.mailEnvoyeLe ? esc(fmtDate(v.mailEnvoyeLe)) : '<span class="muted">Non confirmé</span>') : ""}</td><td class="l">${v && v.managerLe ? `${esc(v.managerNom)}, ${esc(fmtDate(v.managerLe))}` : ""}</td></tr>`; }).join("")}</tbody></table></div>`;
      return;
    }
    const v = vld(AT), att = attenteDe(AT), rows = lignesDe(AT), h = Object.values(histo[K(AT)] || {}).sort((a, b) => String(b.date).localeCompare(String(a.date))), ouvert = !!$("#val details[open]");
    const sans = rows.filter(r => !rq(r).length).length, auto = rows.filter(r => rq(r).length && nonArgumente(r)).length, bt = (id, t, cls = "", dis = false) => `<button class="b ${cls}" id="${id}" ${dis || occupe ? "disabled" : ""}>${t}</button>`, b = [];
    let infos = "";
    if (!v) {
      const manque = !isClosed(AT) ? "Terminez d'abord la saisie de l'atelier." : att.length ? `Validation possible quand tous les flux seront terminés. En attente de : ${[...new Set(att.flatMap(f => f.ateliers.filter(a => !isClosed(a))))].map(nom).join(", ")}.` : "";
      if (peutValider()) b.push(bt("v-ok", "✅ Valider toute la liste", "primary", !!manque));
      infos = `<p class="infos">${manque ? esc(manque) : `${fmtN(rows.length)} ligne(s) à valider, dont ${fmtN(sans)} sans remarque${auto ? ` et ${fmtN(auto)} « ${esc(CFG.REMARQUE_AUTO)} »` : ""}.${sans && peutValider() ? ` À la validation, les lignes sans remarque recevront « ${esc(CFG.REMARQUE_AUTO)} ».` : ""}`}</p>`;
    } else {
      b.push(bt("v-recap", "📥 Récapitulatif validé"));
      if (peutValider() && v.statut === "attente") { b.push(bt("v-mail", v.mailGenereLe ? "📧 Régénérer le mail" : "📧 Générer le mail", v.mailGenereLe ? "" : "primary")); if (v.mailGenereLe && !v.mailEnvoyeLe) b.push(bt("v-envoye", "✔ Confirmer l'envoi du mail", "primary")); }
      if (App.can.validerManager(ctx, AT) && v.statut === "attente") b.push(bt("v-manager", manager ? "✅ Valider le recoupement" : "✅ Enregistrer la validation du manager", manager ? "primary" : ""), bt("v-annule", manager ? "↩️ Renvoyer au superviseur" : "↩️ Annuler la validation"));
      else if (admin) b.push(bt("v-annule", "↩️ Annuler la validation"));
      infos = `<p class="infos">Validé par <b>${esc(v.valideParNom)}</b> · ${L(AT)} · le ${esc(fmtDate(v.valideLe))} : ${fmtN(v.nbLignes)} ligne(s), dont ${fmtN(v.nbAuto)} « ${esc(CFG.REMARQUE_AUTO)} ».${v.managerLe ? `<br>Validé par le manager : <b>${esc(v.managerNom)}</b>, le ${esc(fmtDate(v.managerLe))}.` : ""}<br>Mail au manager : ${v.mailEnvoyeLe ? `envoyé le ${esc(fmtDate(v.mailEnvoyeLe))}` : v.mailGenereLe ? `généré le ${esc(fmtDate(v.mailGenereLe))}, envoi à confirmer` : "non généré"}${v.mailGenereLe ? ` (${v.mailA ? esc(v.mailA) : "destinataire à saisir"})` : ""}.</p>`
        + (peutValider() && v.statut === "attente" && v.mailGenereLe && !v.mailEnvoyeLe ? `<ol><li>Ouvrez le fichier <b>.eml</b> téléchargé : le mail s'affiche dans Outlook avec le récapitulatif Excel joint.</li><li>${v.mailA ? "" : "Saisissez l'adresse du manager, puis "}${v.mailA ? "C" : "c"}liquez sur Envoyer.</li><li>Revenez ici et cliquez sur « Confirmer l'envoi du mail » : la date est enregistrée.</li></ol><p class="infos muted">Le fichier ne s'ouvre pas en mode envoi ? <a href="#" id="v-simple">Ouvrir un mail sans pièce jointe</a>, puis joignez le « Récapitulatif validé ».</p>` : "")
        + (change(AT) ? `<div class="msg err" style="margin-top:8px">Le recoupement a changé depuis la validation (atelier rouvert, saisie ou référentiel modifié). Le récapitulatif validé ne correspond plus à la liste affichée : l'administrateur doit annuler la validation, puis le superviseur valide à nouveau.</div>` : "");
    }
    box.innerHTML = `<div class="val-tete"><strong>Validation du recoupement</strong>${statutTxt(v)}<span class="fin">${b.join("")}</span></div>${infos}
      ${h.length ? `<details ${ouvert ? "open" : ""}><summary>Historique des validations et des envois (${fmtN(h.length)})</summary><table class="t"><thead><tr><th>Date</th><th class="l">Action</th><th class="l">Par</th><th class="l">Détail</th></tr></thead><tbody>${h.map(x => `<tr><td>${esc(fmtDate(x.date))}</td><td class="l">${esc(x.action)}</td><td class="l">${esc(x.auteurNom)} <span class="muted">(${esc(App.ROLES[x.role] || x.role)})</span></td><td class="l">${esc(x.detail)}</td></tr>`).join("")}</tbody></table></details>` : ""}`;
    const on = (id, f) => { const e = $("#" + id); if (e) e.onclick = async ev => { ev.preventDefault(); if (occupe) return; occupe = true; try { await f(); } catch (e2) { toast("Opération impossible : " + e2.message, "err", 8000); } finally { occupe = false; render(); } }; };
    on("v-ok", validerTout); on("v-mail", genererMail); on("v-envoye", confirmerEnvoi); on("v-manager", validerManager); on("v-annule", annuler);
    on("v-recap", async () => { const r = await recap(); await XL.download(r.nom, r.feuilles); });
    on("v-simple", async () => { const m = await enTeteMail(), a = document.createElement("a"); a.href = `mailto:${m.a.map(encodeURIComponent).join(",")}?subject=${encodeURIComponent(m.objet)}&body=${encodeURIComponent(m.corps)}`; a.click(); });
  }

  async function validerTout() {
    if (vld(AT) || !isClosed(AT) || attenteDe(AT).length) return;
    const rows = T.rows.slice(), m = nowIso(), upd = {}, neuves = new Map(); let nbAuto = 0, nbNeuves = 0, nbBr = 0;
    for (const r of rows) {
      const br = (brouillons.get(r.id) || "").trim(), mr = maRq(r), base0 = { of: r.of, article: r.article, flux: r.key, type: r.remarque, auteur: ctx.user.uid, auteurNom: ctx.user.nom, atelier: AT, atelierKey: K(AT), date: m, valide: true, valideLe: m };
      // une remarque tapée mais pas encore enregistrée est gardée ; la remarque automatique ne va que sur les lignes sans aucune remarque
      if (br && !verrou(mr) && (!mr || mr.texte !== br)) { neuves.set(r.id, Object.assign(base0, { texte: br })); nbBr++; }
      else if (!rq(r).length) { neuves.set(r.id, Object.assign(base0, { texte: CFG.REMARQUE_AUTO, auto: true })); nbNeuves++; nbAuto++; }
      else if (nonArgumente(r)) nbAuto++;
    }
    if (!confirm(`Valider toute la liste de l'atelier ${nom(AT)} ?\n\n${fmtN(rows.length)} ligne(s), y compris celles masquées par les filtres.\n${nbNeuves ? `${fmtN(nbNeuves)} ligne(s) sans remarque recevront « ${CFG.REMARQUE_AUTO} ».\n` : ""}${nbBr ? `${fmtN(nbBr)} remarque(s) tapée(s) mais non enregistrée(s) seront enregistrées.\n` : ""}\nAprès validation, la liste et ses remarques ne seront plus modifiables.`)) return;
    const id = Store.key();
    for (const [rid, v] of neuves) upd[`remarquesFlux/${K(rid)}/${ctx.user.uid}`] = v;
    const recapRows = rows.map(r => { const l = rq(r).filter(x => !(neuves.has(r.id) && x === maRq(r))).concat(neuves.get(r.id) || []);
      return { site: r.site, article: r.article, des: des(r.article), flux: fluxNom(r.ateliers), of: r.of, remarque: r.remarque, total: r3(r.total), detail: r.parAtelier.map(p => `${nom(p.atelier)}${p.horsFlux ? " (hors flux)" : ""} : ${r3(p.qte)}`).join(" | "), prevue: r.prevue === null ? null : r3(r.prevue), pct: r.pct === null ? null : Math.round(r.pct * 10) / 10,
        rq: l.map(x => `${x.auteurNom}${x.atelier ? " (" + nom(x.atelier) + ")" : ""} : ${x.texte} (${fmtDate(x.date)})`).join(" | ") }; });
    upd[`validationsRecap/${K(AT)}/${id}`] = { date: m, auteur: ctx.user.uid, auteurNom: ctx.user.nom, atelier: AT, lignes: JSON.stringify(recapRows) };
    const v = { id, statut: "attente", atelier: AT, valideLe: m, validePar: ctx.user.uid, valideParNom: ctx.user.nom, nbLignes: rows.length, nbAuto, empreinte: empreinte(rows) };
    upd[`validations/${K(AT)}`] = v;
    Object.assign(upd, evt("Liste validée par le superviseur", `${rows.length} ligne(s), dont ${nbAuto} « ${CFG.REMARQUE_AUTO} »`));
    await Store.update(base, upd);                                       // tout ou rien
    validations = Object.assign({}, validations, { [K(AT)]: v }); neuves.forEach((x, rid) => brouillons.delete(rid));
    await journal(ctx, "validation", AT, "recoupement validé", undefined, v);
    toast("Liste validée : en attente de validation manager.", "ok", 5000);
    await genererMail();
  }

  async function recap() {
    const v = vld(AT), d = await Store.get(`${base}/validationsRecap/${K(AT)}/${v.id}`), l = JSON.parse((d && d.lignes) || "[]");
    const hd = ["Site", "Article", "Désignation", "Flux", "OF", "Remarque", "Quantité totale saisie", "Quantité saisie par atelier", "Qté prévue", "Écart", "Écart (%)", "Remarques des superviseurs"];
    return { nom: `Recoupement_${nom(AT)}_${v.valideLe.slice(0, 10)}`.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\w.-]+/g, "_").replace(/_+/g, "_"), feuilles: [
      { name: "Recoupement", rows: [hd, ...l.map(r => [r.site, r.article, r.des, r.flux, r.of, r.remarque, r.total, r.detail, r.prevue ?? "", r.prevue === null || r.prevue === undefined ? "" : r3(r.total - r.prevue), r.pct ?? "", r.rq])] },
      { name: "Validation", rows: [["Information", "Valeur"], ["Campagne", C.libelle], ["Atelier", nom(AT)], ["Validé par le superviseur", v.valideParNom], ["Date de validation", fmtDate(v.valideLe)], ["Nombre de lignes", v.nbLignes], [`Lignes « ${CFG.REMARQUE_AUTO} »`, v.nbAuto], ["Statut", STATUTS[v.statut][1]], ...(v.managerLe ? [["Validé par le manager", v.managerNom], ["Date de validation du manager", fmtDate(v.managerLe)]] : [])] }] };
  }
  async function enTeteMail() {
    const us = Object.values(await Store.get("utilisateurs") || {}), rempl = t => t.replace(/\{atelier\}/g, nom(AT));
    return { a: us.filter(u => u.role === "manager" && u.actif !== false && u.email && (!Object.keys(u.ateliers || {}).length || u.ateliers[K(AT)])).map(u => u.email.trim()), objet: rempl(CFG.MAIL_VALIDATION_OBJET), corps: CFG.MAIL_VALIDATION_CORPS.map(rempl).join("\r\n") };
  }
  // Brouillon de mail au format .eml (X-Unsent : Outlook l'ouvre prêt à envoyer), récapitulatif Excel en pièce jointe
  async function genererMail() {
    const m = await enTeteMail(), r = await recap(), xl = new Uint8Array(await (await XL.build(r.feuilles)).arrayBuffer()), enc = new TextEncoder();
    const b64 = u8 => { let s = ""; for (let i = 0; i < u8.length; i += 8190) s += btoa(String.fromCharCode(...u8.subarray(i, i + 8190))); return s; }, plie = s => s.replace(/.{76}/g, "$&\r\n");
    const mots = t => { const out = []; let c = ""; for (const ch of t) { if (enc.encode(c + ch).length > 42) { out.push(c); c = ""; } c += ch; } out.push(c); return out.map(x => `=?UTF-8?B?${b64(enc.encode(x))}?=`).join("\r\n "); };
    const lim = "----=_SOPAL_" + Date.now().toString(36);
    const eml = [`To: ${m.a.join(", ")}`, `Subject: ${mots(m.objet)}`, "X-Unsent: 1", "MIME-Version: 1.0", `Content-Type: multipart/mixed; boundary="${lim}"`, "", `--${lim}`, 'Content-Type: text/plain; charset="utf-8"', "Content-Transfer-Encoding: base64", "", plie(b64(enc.encode(m.corps))), "",
      `--${lim}`, `Content-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet; name="${r.nom}.xlsx"`, "Content-Transfer-Encoding: base64", `Content-Disposition: attachment; filename="${r.nom}.xlsx"`, "", plie(b64(xl)), "", `--${lim}--`, ""].join("\r\n");
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([eml], { type: "message/rfc822" })); a.download = `Mail_${r.nom}.eml`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    const x = { mailGenereLe: nowIso(), mailGenerePar: ctx.user.nom, mailA: m.a.join(", ") };
    await Store.update(base, Object.assign(Object.fromEntries(Object.entries(x).map(([k, y]) => [`validations/${K(AT)}/${k}`, y])), evt("Mail au manager généré", m.a.join(", ") || "destinataire à saisir dans Outlook")));
    toast(m.a.length ? "Mail au manager généré : ouvrez le fichier téléchargé, puis cliquez sur Envoyer." : "Mail généré sans destinataire : aucun compte Manager avec une adresse e-mail pour cet atelier.", m.a.length ? "ok" : "warn", 8000);
  }
  async function confirmerEnvoi() {
    if (!confirm("Avez-vous envoyé le mail au manager depuis Outlook ?")) return;
    const v = vld(AT), d = nowIso();
    await Store.update(base, Object.assign({ [`validations/${K(AT)}/mailEnvoyeLe`]: d, [`validations/${K(AT)}/mailEnvoyePar`]: ctx.user.nom }, evt("Mail au manager envoyé", v.mailA || "")));
    await journal(ctx, "validation", AT, "mail au manager envoyé", undefined, { a: v.mailA, date: d }); toast("Date d'envoi enregistrée.", "ok");
  }
  async function validerManager() {
    if (change(AT) && !confirm("Le recoupement a changé depuis la validation du superviseur. Valider quand même le récapitulatif transmis ?")) return;
    let qui = ctx.user.nom;
    if (!manager) { const mg = prompt("Nom du manager qui a validé la liste :"); if (!mg || !mg.trim()) return; qui = `${mg.trim()} (enregistré par ${ctx.user.nom})`; }
    else if (!confirm(`Valider le recoupement de l'atelier ${nom(AT)} ?`)) return;
    const p = `validations/${K(AT)}/`, d = nowIso();
    await Store.update(base, Object.assign({ [p + "statut"]: "valide", [p + "managerLe"]: d, [p + "managerPar"]: ctx.user.uid, [p + "managerNom"]: qui }, evt("Validé par le manager", qui)));
    await journal(ctx, "validation", AT, "validé par le manager", undefined, { manager: qui, date: d }); toast("Recoupement validé par le manager.", "ok");
  }
  async function annuler() {
    const motif = prompt(manager ? "Motif du renvoi au superviseur :" : "Motif de l'annulation de la validation :"); if (!motif || !motif.trim()) return;
    const p = `validations/${K(AT)}/`, avant = vld(AT);
    await Store.update(base, Object.assign({ [p + "statut"]: "annulee", [p + "annuleLe"]: nowIso(), [p + "annulePar"]: ctx.user.nom }, evt(manager ? "Renvoyé au superviseur" : "Validation annulée", motif.trim())));
    await journal(ctx, "validation", AT, "validation annulée", avant, { motif }); toast("La liste est de nouveau modifiable par le superviseur.", "ok", 5000);
  }

  let t = null; const refresh = () => { clearTimeout(t); t = setTimeout(render, 120); };
  Store.on(base + "/lignes", v => { lignes = Ref.lignesUtiles(v); refresh(); });
  Store.on(base + "/clotures", v => { clotures = v || {}; refresh(); });
  Store.on(base + "/remarquesFlux", v => { remarques = v || {}; refresh(); });
  Store.on(base + "/validations", v => { validations = v || {}; refresh(); });
  Store.on(base + "/validationsHistorique", v => { histo = v || {}; refresh(); });
})();

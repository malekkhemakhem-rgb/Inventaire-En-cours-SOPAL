/* Fiche d'inventaire des encours (interface v1, règles v2) */
(async function () {
  const CFG = APP_CONFIG;
  const { $, $$, esc, h, fmtDate, fmtDay, fmtN, fmtQ, nowIso, toast, journal } = App;
  const ctx = await App.boot({ page: "inventaire" });
  const C = ctx.campagne;
  const msg = (txt, type = "warn") => { $("#fiche-msg").innerHTML = txt ? `<div class="msg ${type}">${txt}</div>` : ""; };

  // ---------- en-tête ----------
  const mes = ctx.mesAteliers();
  $("#responsable").value = ctx.user.nom;
  $("#natures").innerHTML = CFG.NATURES.map((n, i) => `<label for="nat${i}">${esc(n)}</label> <input type="checkbox" id="nat${i}" value="${esc(n)}">`).join("") + ` <label>Autres <input type="text" id="nat-autre" style="width:110px"></label>`;
  if (!C) { msg("Aucune campagne d'inventaire n'est ouverte. " + (App.can.piloter(ctx) ? '<a href="admin.html?tab=campagnes">Créer ou ouvrir une campagne</a>.' : "La Planification doit en ouvrir une."));
    $$("input,select,button", $(".container")).forEach(x => { if (!["b-suivi"].includes(x.id)) x.disabled = true; }); $("#b-suivi").onclick = () => location.href = "suivi.html"; return; }
  $("#camp-label").textContent = C.libelle;
  const base = `campagnes/${C.id}`;
  await Ref.load(["articles", "ofs", "liens", "encours", "exclus"]);

  let clotures = await Store.get(base + "/clotures") || {};
  const isClosed = at => !!(clotures[K(at)] && clotures[K(at)].statut === "cloture");

  let fid = App.param("f"), fiche = null;
  let AT = App.param("atelier") || (mes.length === 1 ? mes[0] : "");
  if (fid) {
    fiche = await Store.get(base + "/fiches/" + fid);
    if (!fiche) { fid = null; msg("Fiche introuvable : une nouvelle fiche est ouverte.", "warn"); }
    else AT = fiche.atelier;
  }
  const atOptions = (mes.includes(AT) || !AT ? mes : [AT, ...mes]);
  $("#atelier").innerHTML = (atOptions.length > 1 ? `<option value="">— choisir —</option>` : "") + App.ateliersOptions(ctx, atOptions, AT);
  $("#atelier").value = AT || "";
  if (fiche) {
    $("#poste").value = fiche.poste || ""; $("#annee").value = fiche.annee || ""; $("#page-num").value = fiche.page || "";
    $("#responsable").value = fiche.compteurNom || "";
    $$("#natures input[type=checkbox]").forEach(c => c.checked = (fiche.natures || []).includes(c.value));
    $("#nat-autre").value = fiche.autre || "";
  } else $("#annee").value = (C.dateInventaire || "").slice(0, 4) || String(new Date().getFullYear());

  // Administrateur : saisit pour le compte de n'importe quel atelier ; le responsable d'inventaire est modifiable
  const pourCompte = ctx.user.role === "admin";
  let respAtelier = {};
  if (pourCompte) {
    $("#responsable").readOnly = false; $("#responsable").placeholder = "Nom du responsable d'inventaire";
    Store.get("utilisateurs").then(u => { Object.values(u || {}).filter(x => x.role === "responsable" && x.actif !== false).forEach(x => Object.keys(x.ateliers || {}).forEach(k => { (respAtelier[unK(k)] = respAtelier[unK(k)] || []).push(x.nom); })); preRemplirResp(); }).catch(() => {});
  }
  function preRemplirResp() {
    if (!pourCompte || fid) return;
    const v = $("#responsable").value.trim();
    if (!v || v === ctx.user.nom || $("#responsable").dataset.auto === "1") { $("#responsable").value = (respAtelier[AT] || []).join(", ") || ctx.user.nom; $("#responsable").dataset.auto = "1"; }
  }
  $("#responsable").addEventListener("input", () => { $("#responsable").dataset.auto = ""; });
  $("#responsable").addEventListener("change", () => { $("#responsable").value = $("#responsable").value.trim(); saveHeader(); });
  const editable = () => !!AT && App.can.saisir(ctx, AT) && !isClosed(AT) && (ctx.user.role !== "compteur" || !fiche || fiche.compteur === ctx.user.uid);
  function etat() {
    let t = "";
    if (!AT) t = '<span class="chip warn">Choisissez l\'atelier</span>';
    else if (isClosed(AT)) t = '<span class="chip ok">Atelier clôturé : lecture seule</span>';
    else if (C.statut !== "ouverte") t = '<span class="chip warn">Campagne non ouverte : lecture seule</span>';
    else if (!editable()) t = '<span class="chip">Consultation seule</span>';
    else if (fid) t = '<span class="chip info">Fiche enregistrée</span>';
    else t = '<span class="chip">Nouvelle fiche</span>';
    $("#fiche-etat").innerHTML = t;
    const ro = !editable();
    ["#poste", "#annee", "#page-num", "#nat-autre"].forEach(s => $(s).disabled = ro);
    if (pourCompte) $("#responsable").disabled = ro;
    $$("#natures input[type=checkbox]").forEach(c => c.disabled = ro);
    $("#atelier").disabled = !!fid || atOptions.length < 2;
    $("#save-button").disabled = ro; $("#btn-inserer-sans-of").disabled = ro;
  }

  // ---------- lignes ----------
  let allLines = {};
  const rows = [];
  const tables = { of: $("#table-inventaire tbody"), sans: $("#table-sans-of tbody") };
  const FIELDS = ["lot", "emplacement", "article", "of", "qte", "unite", "commentaire"];

  function rowHtml(sansOF) {
    const u = `<option value=""></option>` + CFG.UNITES.map(x => `<option>${x}</option>`).join("");
    const act = `<td class="act"><button class="add-button" data-act="add" title="Insérer une ligne en dessous" tabindex="-1" disabled>+</button><button class="delete-button" data-act="del" title="Supprimer la ligne" tabindex="-1">🗑️</button><span class="dot"></span></td>`;
    return sansOF
      ? `<tr><td><input data-k="lot"></td><td><input data-k="emplacement"></td><td><input data-k="article" autocomplete="off"></td><td class="des"><span class="d"></span><div class="rem"></div></td><td><input data-k="qte" inputmode="decimal"></td><td><select data-k="unite">${u}</select></td><td><input data-k="commentaire" style="text-transform:none;text-align:left"></td>${act}</tr>`
      : `<tr><td><input data-k="lot"></td><td><input data-k="emplacement"></td><td><input data-k="article" autocomplete="off"></td><td class="des"><span class="d"></span></td><td><input data-k="of" placeholder="▾" autocomplete="off" title="Liste des OF en cours de l'article (flèche bas)"></td><td><input data-k="qte" inputmode="decimal"></td><td><select data-k="unite">${u}</select></td><td class="rem"><div class="notes"></div><input data-k="commentaire" placeholder="Commentaire"></td>${act}</tr>`;
  }
  function makeRow(line, id, sansOF) {
    const el = h(rowHtml(sansOF));
    const r = { id, sansOF, el, inp: {}, saved: line ? Object.assign({}, line) : null, ordre: line ? (line.ordre ?? Date.parse(line.creeLe)) : null, autoUnit: !line, autoLot: false, saving: false, again: false, dirty: false, tried: false };
    $$("[data-k]", el).forEach(i => r.inp[i.dataset.k] = i);
    if (line) for (const k of FIELDS) if (r.inp[k]) r.inp[k].value = line[k] ?? "";
    if (!id) el.classList.add("nouvelle");
    if (line && line.parent) { el.classList.add("compo"); el.title = "Composant de " + line.parent + " — OF " + (line.of || ""); }
    wire(r);
    return r;
  }
  // atelier choisi après l'ouverture (plusieurs ateliers, administrateur) : faire apparaître les lignes de saisie
  function ensureRows() {
    if (!editable()) return;
    $$("tr > td.muted[colspan]", tables.of).forEach(td => td.parentNode.remove());
    for (const s of [false, true]) if (!rows.some(x => x.sansOF === s && !x.id && isEmpty(x))) addRow(s);
  }
  function applyEditable() { const ro = !editable(); rows.forEach(r => { $$("input,select", r.el).forEach(i => i.disabled = ro); $$("button", r.el).forEach(b => b.classList.toggle("hidden", ro)); }); }
  const vals = r => { const v = { sansOF: r.sansOF }; for (const k of FIELDS) v[k] = r.inp[k] ? r.inp[k].value.trim() : ""; ["lot", "emplacement", "article", "of"].forEach(k => v[k] = (v[k] || "").toUpperCase()); return v; };
  const isEmpty = r => ["article", "of", "qte", "commentaire"].every(k => !r.inp[k] || !r.inp[k].value.trim());
  function setDot(r, s, title) { const d = $(".dot", r.el); d.className = "dot " + (s || ""); d.title = title || ""; }
  const touched = (r, k) => r.inp[k] && r.inp[k].dataset.touched === "1";

  function evaluate(r) {
    const v = vals(r);
    // RG06 : commentaire exigé seulement sur la ligne saisie ou modifiée
    const exiger = !r.id || !r.saved || Ref.num(v.qte) !== Ref.num(r.saved.qte) || v.article !== r.saved.article || v.of !== r.saved.of;
    const res = Ref.check(v, { atelier: AT, lines: allLines, id: r.id, exigerCommentaire: exiger });
    $(".d", r.el).textContent = res.designation || (v.article && res.errors.article === "Code inconnu" ? "Code inconnu" : "");
    if (r.autoUnit && res.uniteStock && CFG.UNITES.includes(res.uniteStock) && r.inp.unite.value !== res.uniteStock) { r.inp.unite.value = res.uniteStock; return evaluate(r); }
    if (r.autoUnit && !r.inp.unite.value && v.article && res.designation) { r.inp.unite.value = "UN"; return evaluate(r); }
    const show = !isEmpty(r) || r.id;
    if (r.pfEntry && !r.id && !v.qte) delete res.errors.qte;
    const showErr = k => !!(r.id || r.tried || r.inp[k].value.trim() || touched(r, k));
    for (const k of FIELDS) if (r.inp[k]) r.inp[k].classList.toggle("error", !!(show && res.errors[k] && showErr(k)));
    $("td.des", r.el).classList.toggle("error", !!(show && res.errors.article && v.article));
    const notes = [];
    if (show) {
      for (const [k, m] of Object.entries(res.errors)) if (r.inp[k] && showErr(k) && !(k === "article" && m === "Code inconnu")) notes.push(`<span class="e">${esc(m)}</span>`);
      for (const a of res.alerts) notes.push(`<span class="a">${esc(a.msg)}</span>`);
      if (r.saved && r.saved.parent) notes.push(`<span class="i">Composant de ${esc(r.saved.parent)}</span>`);
      if (r.pfEntry && !r.id && !v.qte) notes.push(`<span class="i">Composants enregistrés. Saisir la quantité du PF s'il est présent, sinon laisser vide.</span>`);
      if (compEligible(r) && !res.errors.of && !res.errors.article) notes.push(`<button class="b" data-act="comp" tabindex="-1" style="padding:2px 8px;font-size:12px;margin-top:2px">🧩 Composants de l'OF (${Ref.idx.comp.get(vals(r).of).size})</button>`);
      if (!r.sansOF && !r.id && res.errors.of === "L'OF ne correspond pas à cet article" && editable()) notes.push(`<button class="b" data-act="tosans" tabindex="-1" style="padding:2px 8px;font-size:12px;margin-top:2px">Passer en composant sans OF</button>`);
    }
    $(r.sansOF ? ".rem" : ".notes", r.el).innerHTML = notes.join("");
    const b = $("[data-act=tosans]", r.el); if (b) b.onclick = () => toSans(r);
    const bc = $("[data-act=comp]", r.el); if (bc) bc.onclick = () => { r.compShown = compKey(r); openComp(r); };
    $("[data-act=add]", r.el).disabled = !(res.designation && !res.errors.article);
    return res;
  }

  // ---------- fiche (création, en-tête) ----------
  function headerVals() {
    return { atelier: AT, atelierKey: K(AT), poste: $("#poste").value.trim().toUpperCase(), annee: $("#annee").value.trim(), page: $("#page-num").value.trim(),
      natures: $$("#natures input[type=checkbox]:checked").map(c => c.value), autre: $("#nat-autre").value.trim() };
  }
  let creating = null;
  async function ensureFiche() {
    if (fid) return fid;
    const hv = headerVals();
    $("#atelier").classList.toggle("bad", !hv.atelier); $("#poste").classList.toggle("bad", !hv.poste);
    if (!hv.atelier || !hv.poste) { msg("Renseignez l'atelier et le poste de travail avant d'enregistrer des lignes."); throw new Error("en-tête"); }
    if (creating) return creating;
    creating = (async () => {
      const f = Object.assign(hv, { compteur: ctx.user.uid, compteurNom: (pourCompte && $("#responsable").value.trim()) || ctx.user.nom, creeLe: nowIso() });
      if (pourCompte) f.saisiPar = ctx.user.nom;
      const id = await Store.push(base + "/fiches", f);
      await journal(ctx, "fiche", id, "création", undefined, f);
      fid = id; fiche = f; history.replaceState(null, "", "inventaire.html?f=" + id);
      msg(""); etat(); return id;
    })();
    try { return await creating; } finally { creating = null; }
  }
  async function saveHeader() {
    if (!fid || !editable()) return;
    const hv = headerVals(); delete hv.atelier; delete hv.atelierKey;
    if (pourCompte) {
      const n = $("#responsable").value.trim();
      if (n && n !== fiche.compteurNom) { const av = fiche.compteurNom; await Store.update(base + "/fiches/" + fid, { compteurNom: n }); fiche.compteurNom = n; await journal(ctx, "fiche", fid, "modification responsable d'inventaire", { compteurNom: av }, { compteurNom: n }); }
    }
    if (!hv.poste) { $("#poste").classList.add("bad"); return; }
    $("#poste").classList.remove("bad");
    const avant = { poste: fiche.poste, annee: fiche.annee, page: fiche.page, natures: fiche.natures, autre: fiche.autre };
    if (JSON.stringify(avant) === JSON.stringify({ poste: hv.poste, annee: hv.annee, page: hv.page, natures: hv.natures, autre: hv.autre })) return;
    await Store.update(base + "/fiches/" + fid, hv); Object.assign(fiche, hv);
    await journal(ctx, "fiche", fid, "modification en-tête", avant, hv);
  }
  ["#poste", "#annee", "#page-num", "#nat-autre"].forEach(s => $(s).addEventListener("change", () => { $(s).classList.remove("bad"); saveHeader(); if (s === "#poste") findExisting(); }));
  $$("#natures input[type=checkbox]").forEach(c => c.addEventListener("change", saveHeader));
  $("#atelier").addEventListener("change", () => { AT = $("#atelier").value; preRemplirResp(); $("#atelier").classList.remove("bad"); etat(); ensureRows(); applyEditable(); rows.forEach(evaluate); findExisting(); if (!$("#of-missing-block").classList.contains("hidden")) renderPanel(); });
  // Une fiche existe déjà pour cet atelier et ce poste : on la rouvre (comme « Mes saisies précédentes »)
  async function findExisting() {
    if (fid || !AT) return;
    const p = $("#poste").value.trim().toUpperCase(); if (!p) return;
    const all = await Store.get(base + "/fiches") || {};
    const hit = Object.entries(all).find(([, f]) => f.atelier === AT && f.poste === p && f.compteur === ctx.user.uid);
    if (hit && rows.every(r => !r.id && isEmpty(r))) { location.href = "inventaire.html?f=" + hit[0]; }
  }

  // ---------- enregistrement des lignes ----------
  const same = (a, b) => FIELDS.every(k => String(a[k] ?? "") === String(b[k] ?? ""));
  function lineObj(r, res) {
    const v = vals(r);
    return { fiche: fid, atelier: AT, atelierKey: K(AT), sansOF: r.sansOF, lot: v.lot, emplacement: v.emplacement, article: v.article, designation: res.designation, of: r.sansOF ? "" : v.of, qte: Ref.num(v.qte), unite: v.unite, commentaire: v.commentaire, alertes: res.alerts.map(a => a.msg).join(" | "), ordre: r.ordre };
  }
  async function commit(r) {
    if (!editable()) return true;
    if (r.saving) { r.again = true; return true; }
    if (!r.id && isEmpty(r)) { setDot(r, ""); return true; }
    const res = evaluate(r);
    if (res.errors.of === "OF inexistant" && !r.sansOF) { ofInexistant(r); return false; }
    if (!r.id && r.pfEntry && !r.inp.qte.value.trim()) { r.dirty = false; setDot(r, "", "Article PF sans quantité : non enregistré"); return true; }
    if (!res.ok) { if (!r.id && !r.tried) setDot(r, "", "Ligne en cours de saisie"); else setDot(r, "err", "Non enregistrée : à corriger"); r.dirty = true; return false; }
    try { await ensureFiche(); } catch (e) { setDot(r, "err", "En-tête incomplet"); return false; }
    const obj = lineObj(r, res);
    if (r.id && r.saved && same(obj, r.saved) && obj.alertes === r.saved.alertes) { setDot(r, "ok", "Enregistrée"); r.dirty = false; return true; }
    r.saving = true; setDot(r, "wait", "Enregistrement…");
    try {
      const t = nowIso();
      if (!r.id) {
        if (r.ordre == null) r.ordre = Date.now();
        // un PF dont les composants sont déjà dans la fiche se place juste au-dessus d'eux
        const kids = rows.filter(x => x.id && !x.sansOF && x.saved && x.saved.parent === obj.article && Ref.norm(x.saved.of) === obj.of).sort((a, b) => (a.ordre ?? 0) - (b.ordre ?? 0));
        if (kids.length && !(r.ordre < kids[0].ordre && (!prevRow(kids[0]) || prevRow(kids[0]) === r))) {
          const pv = prevRow(kids[0]), lo = pv && pv !== r && pv.ordre != null ? pv.ordre : kids[0].ordre - 1;
          r.ordre = (lo + kids[0].ordre) / 2; kids[0].el.before(r.el);
        }
        obj.ordre = r.ordre;
        Object.assign(obj, { auteur: ctx.user.uid, auteurNom: ctx.user.nom, creeLe: t, modifieLe: t, supprime: false });
        const id = Store.key(); r.id = id; r.saved = obj; allLines[id] = obj;
        await Store.set(`${base}/lignes/${id}`, obj);
        await journal(ctx, "ligne", id, "création", undefined, obj);
        r.el.classList.remove("nouvelle"); r.el.classList.add("flash");
        r.pfEntry = false;
        if (!rows.some(x => x.sansOF === r.sansOF && !x.id && isEmpty(x))) addRow(r.sansOF, null, false);
      } else {
        const avant = r.saved;
        Object.assign(obj, { modifieLe: t, modifiePar: ctx.user.nom });
        r.saved = Object.assign({}, avant, obj); allLines[r.id] = r.saved;
        await Store.update(`${base}/lignes/${r.id}`, obj);
        await journal(ctx, "ligne", r.id, "modification", avant, r.saved);
      }
      r.dirty = false; setDot(r, "ok", "Enregistrée"); return true;
    } catch (e) { setDot(r, "err", "Erreur d'enregistrement"); toast("Enregistrement impossible : " + e.message, "err", 7000); return false; }
    finally { r.saving = false; if (r.again) { r.again = false; commit(r); } }
  }
  // OF absent de YListOFFerm : remarque « OF inexistant », puis la ligne est supprimée automatiquement
  async function ofInexistant(r) {
    if (r.deleting) return; r.deleting = true;
    const O = vals(r).of, sit = Ref.idx.ofRefus && Ref.idx.ofRefus.get(O);
    const pourquoi = sit ? `OF ${O} « ${sit} » dans YListOFFerm, refusé comme OF inexistant` : `OF ${O} inexistant dans YListOFFerm`;
    setDot(r, "err", "OF inexistant"); closeDD();
    $(".notes", r.el).innerHTML = `<span class="e">OF inexistant</span>`;
    toast(pourquoi + " : la ligne est supprimée.", "warn", 6000);
    await new Promise(res => setTimeout(res, 1500));
    try {
      if (r.id) {
        const avant = r.saved;
        await Store.update(`${base}/lignes/${r.id}`, { supprime: true, supprimeLe: nowIso(), supprimePar: ctx.user.nom, motifSuppression: "OF inexistant" });
        await journal(ctx, "ligne", r.id, "suppression automatique (OF inexistant)", avant, null);
        allLines[r.id] = Object.assign({}, avant, { supprime: true });
        r.el.remove(); rows.splice(rows.indexOf(r), 1);
        if (!rows.some(x => !x.sansOF && !x.id && isEmpty(x))) addRow(false);
      } else {
        clearRow(r); r.dirty = false; r.pfEntry = false; r.compShown = null;
        const lst = [...tables.of.children];
        if (lst[lst.length - 1] !== r.el && rows.some(x => x !== r && !x.sansOF && !x.id && isEmpty(x))) { r.el.remove(); rows.splice(rows.indexOf(r), 1); }
        else r.inp.article.focus();
      }
    } finally { r.deleting = false; }
  }
  async function del(r) {
    if (!r.id) { if (rows.filter(x => x.sansOF === r.sansOF).length > 1 && isEmpty(r)) { r.el.remove(); rows.splice(rows.indexOf(r), 1); } else clearRow(r); return; }
    if (!confirm("Supprimer cette ligne ? Elle sera retirée des calculs et conservée dans le journal.")) return;
    try {
      const avant = r.saved;
      await Store.update(`${base}/lignes/${r.id}`, { supprime: true, supprimeLe: nowIso(), supprimePar: ctx.user.nom });
      await journal(ctx, "ligne", r.id, "suppression", avant, null);
      allLines[r.id] = Object.assign({}, avant, { supprime: true });
      r.el.remove(); rows.splice(rows.indexOf(r), 1);
      if (!rows.some(x => x.sansOF === r.sansOF)) addRow(r.sansOF, null, false);
      toast("Ligne supprimée.", "ok");
    } catch (e) { toast("Suppression impossible : " + e.message, "err", 6000); }
  }
  function clearRow(r) { for (const k of FIELDS) if (r.inp[k]) { r.inp[k].value = ""; delete r.inp[k].dataset.touched; } r.autoUnit = true; r.tried = false; prefill(r); evaluate(r); setDot(r, ""); }

  // RG07 / RG08 : lot et emplacement proposés d'après la ligne précédente
  function prevRow(r) { let e = r.el.previousElementSibling; while (e) { const x = rows.find(y => y.el === e); if (x) return x; e = e.previousElementSibling; } return null; }
  const nextLot = lot => /^\d+$/.test(lot) ? String(parseInt(lot, 10) + 1).padStart(Math.max(2, lot.length), "0") : "";
  function prefill(r) {
    const p = prevRow(r);
    if (!p) { r.inp.lot.value = "01"; r.autoLot = true; return; }
    const pv = vals(p);
    r.inp.emplacement.value = pv.emplacement; r.inp.lot.value = nextLot(pv.lot); r.autoLot = !!r.inp.lot.value;
  }
  // ➕ : insère une ligne sous la ligne donnée (ordre conservé à l'enregistrement)
  function addRow(sansOF, after, focus) {
    if (!editable()) return null;
    const r = makeRow(null, null, sansOF);
    const tb = tables[sansOF ? "sans" : "of"];
    if (after) {
      after.el.after(r.el);
      const list = [...tb.children].map(e => rows.find(x => x.el === e)).filter(Boolean);
      const nxt = list[list.indexOf(after) + 1];
      const a = after.ordre ?? Date.now(), b = nxt && nxt.ordre != null ? nxt.ordre : a + 2;
      r.ordre = (a + b) / 2;
    } else tb.appendChild(r.el);
    rows.push(r); prefill(r); evaluate(r);
    if (focus) r.inp.article.focus();
    return r;
  }
  function toSans(r) {
    const v = vals(r);
    showSans(true);
    let s = rows.find(x => x.sansOF && !x.id && isEmpty(x)) || addRow(true);
    for (const k of ["lot", "emplacement", "article", "qte", "unite"]) s.inp[k].value = v[k];
    clearRow(r); evaluate(s); s.inp.commentaire.focus();
    toast("Ligne déplacée dans « Composants sans OF » : ajoutez un commentaire.", "info");
  }

  // ---------- fenêtre des composants (ateliers d'assemblage) ----------
  // L'article saisi est un PF dont l'OF a des composants (YListOFFerm) : le superviseur indique
  // les composants présents dans son atelier, comptés sur le même OF.
  const compKey = r => { const v = vals(r); return v.article + "|" + v.of; };
  function compEligible(r) {
    if (r.sansOF || !AT || !App.isAssemblage(ctx, AT)) return false;
    const v = vals(r);
    return !!(v.article && v.of && Ref.idx.comp && Ref.idx.comp.get(v.of) && Ref.idx.ofKey.has(v.article + "|" + v.of));
  }
  function maybeOpenComp(r) { if (editable() && compEligible(r) && r.compShown !== compKey(r)) { r.compShown = compKey(r); openComp(r); return true; } return false; }
  function openComp(r) {
    const v = vals(r), O = v.of, A = v.article, oi = Ref.idx.ofKey.get(A + "|" + O) || {};
    const r3 = n => Math.round(n * 1000) / 1000;
    const comps = [...Ref.idx.comp.get(O).entries()].map(([C, x]) => ({ C, ...x, ...Ref.attenduComposant(O, C), d: (Ref.idx.art.get(C) || {}).d || "", u: (Ref.idx.art.get(C) || {}).u || "" }));
    const mine = Object.entries(allLines).filter(([, l]) => l.fiche === fid && !l.supprime && !l.sansOF && Ref.norm(l.of) === O && fid);
    const autres = C => Object.values(allLines).filter(l => !l.supprime && !l.sansOF && Ref.norm(l.of) === O && Ref.norm(l.article) === C && l.fiche !== fid).reduce((s, l) => s + (Ref.num(l.qte) || 0), 0);
    const ro = !editable();
    let dlg = $("#dlg-comp"); if (!dlg) { dlg = h('<dialog id="dlg-comp" class="dlg-comp"></dialog>'); document.body.appendChild(dlg); }
    const uopt = sel => CFG.UNITES.map(x => `<option ${x === sel ? "selected" : ""}>${x}</option>`).join("");
    dlg.innerHTML = `<h3 style="margin:0 0 4px;color:var(--navy)">🧩 Composants de l'OF ${esc(O)}</h3>
      <div>Article PF <b>${esc(A)}</b> — ${esc((Ref.idx.art.get(A) || {}).d || "")} · atelier <b>${esc(ctx.atelierLabel(AT))}</b></div>
      <div class="kpis-dlg">
        <span>Qté prévue <b>${oi.qte != null ? fmtQ(oi.qte) : "—"}</b></span><span>Qté réalisée <b>${oi.realise != null ? fmtQ(oi.realise) : "—"}</b></span>
        <span>Qté restante de l'OF <b style="color:var(--navy)">${oi.restante != null ? fmtQ(oi.restante) : "—"}</b></span>
        <span>Lot <b>${esc(v.lot || "—")}</b> · Emplacement <b>${esc(v.emplacement || "—")}</b></span></div>
      <p class="muted" style="margin:6px 0">Indiquez la quantité de chaque composant présent dans votre atelier pour cet OF. Laissez vide les composants absents.</p>
      <div class="tbl-wrap" style="max-height:52vh"><table class="t"><thead><tr><th class="l">Composant</th><th class="l">Désignation</th><th class="n">Qté consommée<br><small>sortie sur l'OF</small></th><th class="n">Qté réalisée<br><small>× lien</small></th><th class="n">Qté attendue<br>dans l'atelier</th><th class="n">Déjà compté<br><small>autres fiches</small></th><th>Qté présente<br>dans l'atelier</th><th class="n">Écart</th><th>Unité</th>${ro ? "" : "<th>Retirer</th>"}</tr></thead><tbody>
      ${comps.map(c => { const ex = mine.find(([, l]) => Ref.norm(l.article) === c.C), att = r3(c.attendu), au = autres(c.C);
        return `<tr data-c="${esc(c.C)}" data-id="${ex ? ex[0] : ""}" data-att="${att}"><td class="l"><b>${esc(c.C)}</b></td><td class="l">${esc(c.d) || '<span class="chip warn">inconnu des articles</span>'}</td>
          <td class="n">${fmtQ(c.consommee)}</td><td class="n" title="Qté réalisée ${fmtQ(oi.realise || 0)} × lien ${fmtQ(r3(c.lien))}">${fmtQ(r3(c.realiseLien))}</td>
          <td class="n"><b style="color:${att < 0 ? "var(--err)" : "var(--navy)"}" title="${att < 0 ? "Consommé inférieur au réalisé × lien : sortie de composant manquante" : "Consommée − réalisée × lien"}">${fmtQ(att)}</b></td><td class="n">${au ? fmtQ(au) : ""}</td>
          <td>${Ref.idx.excl && Ref.idx.excl.has(c.C) && !ex ? `<span class="muted" title="Article exclu de l'inventaire">Exclu : ${esc(Ref.idx.excl.get(c.C))}</span><input data-k="q" type="hidden" value="">` : `<input data-k="q" inputmode="decimal" style="width:90px;text-align:right" value="${ex ? esc(ex[1].qte) : ""}" ${ro || !c.d ? "disabled" : ""}>`}<div class="cmsg"></div></td><td class="n ecart"></td>
          <td><select data-k="u" ${ro ? "disabled" : ""}>${uopt(ex ? ex[1].unite : (CFG.UNITES.includes(c.u) ? c.u : "UN"))}</select></td>
          ${ro ? "" : `<td><button class="delete-button" data-act="rm" title="Retirer ce composant de la liste${ex ? " (sa ligne sera supprimée de la fiche)" : ""}">🗑️</button></td>`}</tr>`; }).join("")}
      </tbody></table></div>
      <div class="row" style="justify-content:flex-end;margin-top:12px;gap:8px">
        ${ro ? "" : `<button class="b" id="comp-att" title="Remplit les quantités vides avec la quantité attendue (si elle est positive)">Reprendre les quantités attendues</button><span class="spacer"></span><button class="b primary" id="comp-ok">Enregistrer les composants</button>`}<button class="b" id="comp-close">Fermer</button></div>`;
    const checkQ = tr => {
      $(".ecart", tr).textContent = "";
      if (tr.dataset.removed === "1") { $(".cmsg", tr).innerHTML = tr.dataset.id ? '<span class="a">Ligne supprimée de la fiche à l\'enregistrement</span>' : ""; return true; }
      const i = $("input[data-k=q]", tr), u = $("select[data-k=u]", tr).value, raw = i.value.trim(), q = Ref.num(raw), m = $(".cmsg", tr), att = +tr.dataset.att;
      let err = "", warn = "";
      if (raw) {
        if (q === null || !/^\s*\d+([.,]\d+)?\s*$/.test(raw)) err = "Nombre attendu"; else if (q <= 0) err = "Doit être positif";
        else if (!Number.isInteger(q) && !CFG.UNITES_DECIMALES.includes(u)) err = "Décimales en " + CFG.UNITES_DECIMALES.join(", ") + " seulement";
        else { const e = Math.round((q - att) * 1000) / 1000, ec = $(".ecart", tr); ec.textContent = (e > 0 ? "+" : "") + fmtQ(e); ec.style.color = e === 0 ? "var(--ok)" : "#b35900"; }
      }
      i.classList.toggle("error", !!err); m.innerHTML = err ? `<span class="e">${err}</span>` : warn ? `<span class="a">${warn}</span>` : "";
      return !err;
    };
    // 🗑️ retirer un composant de la liste (↺ pour le rétablir)
    $$("[data-act=rm]", dlg).forEach(b => b.onclick = () => {
      const tr = b.closest("tr"), off = tr.dataset.removed !== "1", i = $("input[data-k=q]", tr);
      tr.dataset.removed = off ? "1" : ""; tr.classList.toggle("retire", off);
      if (i.type !== "hidden") i.disabled = off || !!i.dataset.lock;
      $("select[data-k=u]", tr).disabled = off;
      b.textContent = off ? "↺" : "🗑️"; b.title = off ? "Rétablir ce composant" : "Retirer ce composant de la liste";
      b.classList.toggle("restore-button", off); checkQ(tr);
    });
    $$("input[data-k=q][disabled]", dlg).forEach(i => i.dataset.lock = "1");
    $$("tbody tr", dlg).forEach(tr => { $("input[data-k=q]", tr).addEventListener("input", () => checkQ(tr)); $("select[data-k=u]", tr).addEventListener("change", () => checkQ(tr)); checkQ(tr);
      $("input[data-k=q]", tr).addEventListener("keydown", ev => { if (ev.key === "Enter") { ev.preventDefault(); const all = $$("input[data-k=q]:not([disabled])", dlg); const n = all[all.indexOf(ev.target) + 1]; if (n) n.focus(); else $("#comp-ok").focus(); } }); });
    $("#comp-close").onclick = () => dlg.close();
    if ($("#comp-att")) $("#comp-att").onclick = () => $$("tbody tr", dlg).forEach(tr => { const i = $("input[data-k=q]", tr), att = +tr.dataset.att;
      if (tr.dataset.removed !== "1" && i.type !== "hidden" && !i.disabled && !i.value.trim() && att > 0) {
        const dec = CFG.UNITES_DECIMALES.includes($("select[data-k=u]", tr).value), v = dec ? att : Math.round(att);
        if (v > 0) { i.value = String(v).replace(".", ","); checkQ(tr); } } });
    if ($("#comp-ok")) $("#comp-ok").onclick = () => saveComp(r, dlg, checkQ);
    dlg.showModal();
    const first = $("input[data-k=q]:not([disabled])", dlg); if (first) first.focus();
  }
  async function saveComp(r, dlg, checkQ) {
    const trs = $$("tbody tr", dlg);
    if (!trs.every(checkQ)) return toast("Corrigez les quantités en rouge.", "warn");
    const v = vals(r);
    if (!v.lot || !v.emplacement) { toast("Renseignez le lot et l'emplacement de la ligne de l'article PF.", "warn"); return; }
    try { await ensureFiche(); } catch (e) { dlg.close(); return; }
    $("#comp-ok").disabled = true;
    const t = nowIso(); let nAdd = 0, nUpd = 0, nDel = 0;
    // ordre : les composants se placent sous la ligne de l'article PF
    if (r.ordre == null) r.ordre = Date.now();
    const list = [...tables.of.children].map(e => rows.find(x => x.el === e)).filter(Boolean);
    let after = r, k = 0;
    const nextOrd = () => { const nx = list[list.indexOf(r) + 1]; const top = nx && nx.ordre != null && nx.ordre > r.ordre ? nx.ordre : r.ordre + 1; k++; return r.ordre + (top - r.ordre) * k / (trs.length + 1); };
    try {
      for (const tr of trs) {
        const C = tr.dataset.c, id = tr.dataset.id, raw = tr.dataset.removed === "1" ? "" : $("input[data-k=q]", tr).value.trim(), unite = $("select[data-k=u]", tr).value;
        const row = id ? rows.find(x => x.id === id) : null;
        if (!raw) {
          if (id) { const avant = allLines[id]; await Store.update(`${base}/lignes/${id}`, { supprime: true, supprimeLe: t, supprimePar: ctx.user.nom }); await journal(ctx, "ligne", id, "suppression", avant, null);
            allLines[id] = Object.assign({}, avant, { supprime: true }); if (row) { row.el.remove(); rows.splice(rows.indexOf(row), 1); } nDel++; }
          continue;
        }
        const qte = Ref.num(raw);
        const probe = { sansOF: false, lot: v.lot, emplacement: v.emplacement, article: C, of: v.of, qte: raw, unite, commentaire: "" };
        const res = Ref.check(probe, { atelier: AT, lines: allLines, id: id || null, exigerCommentaire: false });
        if (!res.ok) { $(".cmsg", tr).innerHTML = `<span class="e">${esc(Object.values(res.errors).join(" · "))}</span>`; throw new Error(`composant ${C} : ${Object.values(res.errors).join(", ")}`); }
        const obj = { fiche: fid, atelier: AT, atelierKey: K(AT), sansOF: false, lot: v.lot, emplacement: v.emplacement, article: C, designation: res.designation, of: v.of, qte, unite, commentaire: "", parent: v.article, alertes: res.alerts.map(a => a.msg).join(" | ") };
        if (id) {
          const avant = allLines[id];
          if (avant && Ref.num(avant.qte) === qte && avant.unite === unite) { after = row || after; continue; }
          Object.assign(obj, { modifieLe: t, modifiePar: ctx.user.nom }); delete obj.lot; delete obj.emplacement;
          await Store.update(`${base}/lignes/${id}`, obj); allLines[id] = Object.assign({}, avant, obj);
          await journal(ctx, "ligne", id, "modification", avant, allLines[id]);
          if (row) { row.saved = allLines[id]; row.inp.qte.value = qte; row.inp.unite.value = unite; evaluate(row); setDot(row, "ok", "Enregistrée"); after = row; }
          nUpd++;
        } else {
          Object.assign(obj, { ordre: nextOrd(), auteur: ctx.user.uid, auteurNom: ctx.user.nom, creeLe: t, modifieLe: t, supprime: false });
          const nid = Store.key(); allLines[nid] = obj;
          await Store.set(`${base}/lignes/${nid}`, obj); await journal(ctx, "ligne", nid, "création (composant)", undefined, obj);
          const nr = makeRow(obj, nid, false); after.el.after(nr.el); rows.push(nr); evaluate(nr); setDot(nr, "ok", "Enregistrée"); nr.el.classList.add("flash"); after = nr;
          nAdd++;
        }
      }
      applyEditable();
      // la ligne de l'article PF sans quantité a servi d'entrée : elle est vidée pour la saisie suivante
      if (!r.id && !r.inp.qte.value.trim()) {
        r.pfEntry = true; r.dirty = false; r.inp.qte.placeholder = "qté PF";
        if (!rows.some(x => !x.sansOF && !x.id && x !== r && isEmpty(x))) addRow(false);
        evaluate(r); setDot(r, "", "Article PF : saisir sa quantité s'il est présent dans l'atelier, sinon laisser vide");
        setTimeout(() => r.inp.qte.focus(), 50);
      }
      dlg.close();
      toast(`Composants : ${nAdd} ajouté(s), ${nUpd} modifié(s), ${nDel} retiré(s).`, "ok");
    } catch (e) { toast("Enregistrement impossible : " + e.message, "err", 8000); $("#comp-ok").disabled = false; }
  }

  // ---------- listes déroulantes : articles (recherche) et OF en cours de l'article ----------
  let dd = null;   // { el, items, i, r, k }
  function closeDD() { if (dd) { dd.el.remove(); dd = null; } }
  function openDD(r, k, items, head, i0) {
    closeDD();
    if (!items.length && !head) return;
    const rect = r.inp[k].getBoundingClientRect();
    const el = h(`<div class="dd" style="left:${rect.left}px;top:${rect.bottom + 2}px">${head ? `<div class="dd-h">${head}</div>` : ""}${items.slice(0, 80).map((x, n) => `<div data-i="${n}" class="dd-i">${x.html}</div>`).join("")}</div>`);
    document.body.appendChild(el);
    dd = { el, items, i: items.length ? i0 : -1, r, k };
    hiDD();
    el.onmousedown = ev => { ev.preventDefault(); const d = ev.target.closest("[data-i]"); if (d) pickDD(+d.dataset.i); };
  }
  function hiDD() { if (!dd) return; $$("[data-i]", dd.el).forEach((d, j) => d.classList.toggle("on", j === dd.i)); const on = $(".dd-i.on", dd.el); if (on) on.scrollIntoView({ block: "nearest" }); }
  function pickDD(n) {
    const { r, k, items } = dd; r.inp[k].value = items[n].v; closeDD(); r.inp[k].dataset.touched = "1"; r.dirty = true; evaluate(r);
    if (k === "article") (r.inp.of || r.inp.qte).focus();
    else if (!maybeOpenComp(r)) { r.inp.qte.focus(); r.inp.qte.select(); }
  }
  function openArticleSug(r) {
    const q = r.inp.article.value.trim();
    if (q.length < 2 || Ref.idx.art.has(q.toUpperCase())) { if (dd && dd.r === r && dd.k === "article") closeDD(); return; }
    openDD(r, "article", Ref.search(q).map(x => ({ v: x.code, html: `<b>${esc(x.code)}</b> — ${esc(x.d)}` })), "", -1);
  }
  // Liste des OF en cours pour l'article saisi (OF attendus, stock encours X3, liens article / OF)
  function openOfList(r, filtre) {
    if (r.sansOF || !editable()) return;
    const A = r.inp.article.value.trim().toUpperCase();
    if (!A || !Ref.idx.art.has(A)) { if (dd && dd.r === r && dd.k === "of") closeDD(); return; }
    const all = Ref.ofsFor(A, AT, { composants: !AT || App.isAssemblage(ctx, AT), estAssemblage: at => App.isAssemblage(ctx, at) }), f = (filtre || "").trim().toUpperCase();
    const masques = all.masques ? ` <span class="muted">· ${all.masques} OF masqué(s) : OF de produit fini ou attendus en assemblage</span>` : "";
    const list = f && !all.some(x => x.of === f) ? all.filter(x => x.of.includes(f)) : all;
    const head = all.length ? `${all.length} OF en cours pour <b>${esc(A)}</b>` + (f && list.length < all.length ? ` · ${list.length} correspondant(s)` : "")
      : `Aucun OF en cours connu pour <b>${esc(A)}</b> : utilisez « Composants sans OF ».`;
    const headM = head + masques;
    const exact = list.findIndex(x => x.of === f);
    openDD(r, "of", list.map(x => ({ v: x.of, html: `<b>${esc(x.of)}</b> <span class="dd-m">${x.atelier ? "· atelier " + esc(x.atelier) : ""}${x.qteOF !== null ? " · qté OF " + fmtQ(x.qteOF) : ""}${x.restante !== null && x.restante !== undefined ? " · reste OF " + fmtQ(x.restante) : ""}${x.parent ? " · composant de " + esc(x.parent) : ""}${x.attenduAtelier !== null && x.attenduAtelier !== undefined ? " · attendu atelier " + fmtQ(Math.round(x.attenduAtelier * 1000) / 1000) : ""}${x.stock !== null ? " · encours X3 " + fmtQ(x.stock) : ""}${x.flux ? " · flux " + x.flux.ateliers.map(a => esc(ctx.atelierLabel(a))).join(" → ") + " · prévu " + fmtQ(Math.round(x.flux.prevue * 1000) / 1000) : ""}</span>${Ref.idx.comp && Ref.idx.comp.get(x.of) && !x.parent ? ` <span class="chip info">${Ref.idx.comp.get(x.of).size} compo.</span>` : ""}${x.atelier === AT ? ' <span class="chip ok">cet atelier</span>' : ""}` })), headM, exact >= 0 ? exact : (f ? -1 : 0));
  }
  window.addEventListener("scroll", ev => { if (!dd || !dd.el.contains(ev.target)) closeDD(); }, true);

  function wire(r) {
    for (const [k, i] of Object.entries(r.inp)) {
      i.addEventListener("input", () => {
        r.dirty = true;
        if (k === "lot") r.autoLot = false;
        if (k === "unite") r.autoUnit = false;
        if (k === "emplacement" && r.autoLot && !r.id) { const p = prevRow(r); if (p && vals(p).emplacement !== i.value.trim().toUpperCase()) r.inp.lot.value = "01"; else if (p) r.inp.lot.value = nextLot(vals(p).lot); }
        if (k === "article") { r.autoUnit = r.autoUnit || !r.id; openArticleSug(r); }
        if (k === "of") openOfList(r, i.value);
        if (["article", "of", "qte"].includes(k)) evaluate(r);
      });
      i.addEventListener("change", () => { i.dataset.touched = "1"; if (k === "qte" || k === "commentaire") r.tried = true; commit(r); if (k === "of" && !r.id) maybeOpenComp(r); });
      i.addEventListener("blur", () => { setTimeout(() => { if (dd && dd.r === r && dd.k === k && document.activeElement !== i) closeDD(); }, 150); });
      if (k === "of") i.addEventListener("focus", () => openOfList(r, ""));
      i.addEventListener("keydown", ev => {
        if (dd && dd.r === r && dd.k === k) {
          if (ev.key === "ArrowDown" || ev.key === "ArrowUp") { ev.preventDefault(); if (dd.items.length) { dd.i = Math.max(0, Math.min(Math.min(dd.items.length, 80) - 1, dd.i + (ev.key === "ArrowDown" ? 1 : -1))); hiDD(); } return; }
          if ((ev.key === "Enter" || ev.key === "Tab") && dd.i >= 0) { ev.preventDefault(); pickDD(dd.i); return; }
          if (ev.key === "Escape") { closeDD(); return; }
        } else if (k === "of" && (ev.key === "ArrowDown" || (ev.key === " " && !i.value))) { ev.preventDefault(); openOfList(r, ""); return; }
        if (ev.key === "Enter") {
          ev.preventDefault();
          const all = $$("input:not([disabled]),select:not([disabled])", r.el.closest("tbody"));
          const n = all[all.indexOf(i) + 1];
          i.dataset.touched = "1";
          if (!n || n.closest("tr") !== r.el) r.tried = true;
          if (n) n.focus(); else i.blur();
          commit(r);
        }
      });
    }
    $("[data-act=del]", r.el).onclick = () => del(r);
    $("[data-act=add]", r.el).onclick = () => addRow(r.sansOF, r, true);
  }

  function showSans(on) { $("#bloc-sans-of").classList.toggle("hidden", !on); $("#btn-inserer-sans-of").textContent = on ? "🛠️ Masquer les composants sans OF" : "🛠️ Insertion des composants sans OF"; }
  function render() {
    rows.length = 0; tables.of.innerHTML = ""; tables.sans.innerHTML = "";
    const mine = fid ? Object.entries(allLines).filter(([, l]) => l.fiche === fid && !l.supprime).sort((a, b) => (a[1].ordre ?? Date.parse(a[1].creeLe)) - (b[1].ordre ?? Date.parse(b[1].creeLe))) : [];
    for (const [id, l] of mine) { const r = makeRow(l, id, !!l.sansOF); rows.push(r); tables[l.sansOF ? "sans" : "of"].appendChild(r.el); setDot(r, "ok", "Enregistrée"); }
    rows.forEach(evaluate);
    for (const s of [false, true]) if (editable() || !rows.some(x => x.sansOF === s)) { if (editable()) addRow(s); }
    if (!editable()) { if (!rows.some(x => !x.sansOF)) tables.of.innerHTML = `<tr><td colspan="9" class="muted" style="padding:8px">Aucune ligne.</td></tr>`; }
    const hasSans = mine.some(([, l]) => l.sansOF);
    showSans(hasSans || !$("#bloc-sans-of").classList.contains("hidden"));
    $("#bloc-sans-of").classList.toggle("vide", !hasSans);
    applyEditable();
  }

  allLines = await Store.get(base + "/lignes") || {};
  etat(); render();
  if (editable()) { const first = rows.find(r => !r.id && !r.sansOF); if (first) (fid || !mes.length ? first.inp.article : ($("#poste").value ? first.inp.article : $("#poste"))).focus(); }
  if (!AT && mes.length) msg("Choisissez l'atelier et le poste de travail, puis saisissez les lignes.", "info");
  if (!mes.length) msg("Aucun atelier ne vous est attribué. Contactez l'administrateur.", "err");

  Store.on(base + "/lignes", v => {
    v = v || {};
    const remote = fid && (Object.entries(v).some(([id, l]) => l.fiche === fid && (!allLines[id] || allLines[id].modifieLe !== l.modifieLe || !!allLines[id].supprime !== !!l.supprime))
      || Object.entries(allLines).some(([id, l]) => l.fiche === fid && !v[id]));
    allLines = v;
    const busy = rows.some(r => r.dirty || r.saving || (!r.id && !isEmpty(r)));
    if (remote && !busy) render(); else rows.forEach(evaluate);
    if (!$("#of-missing-block").classList.contains("hidden")) renderPanel();
  });
  Store.on(base + "/clotures", v => { const was = isClosed(AT); clotures = v || {}; if (was !== isClosed(AT)) { etat(); render(); } if (!$("#of-missing-block").classList.contains("hidden")) renderPanel(); });
  let justifs = {};
  let remarques = {};
  Store.on(base + "/remarquesFlux", v => { remarques = v || {}; if (!$("#of-missing-block").classList.contains("hidden")) renderPanel(); });
  Store.on(base + "/justifs", v => { justifs = v || {}; if (!$("#of-missing-block").classList.contains("hidden")) renderPanel(); });
  window.addEventListener("beforeunload", ev => { if (rows.some(r => r.saving || (r.dirty && !(!r.id && isEmpty(r))))) { ev.preventDefault(); ev.returnValue = ""; } });

  // ---------- boutons ----------
  $("#btn-inserer-sans-of").onclick = () => { const on = $("#bloc-sans-of").classList.contains("hidden"); showSans(on); if (on) { const s = rows.find(x => x.sansOF && !x.id) || addRow(true); s.inp.article.focus(); } };

  $("#save-button").onclick = async () => {
    if (!editable()) return;
    const todo = rows.filter(r => r.id || (!isEmpty(r) && !(r.pfEntry && !r.inp.qte.value.trim())));
    todo.forEach(r => r.tried = true);
    if (!todo.length) { try { await ensureFiche(); await saveHeader(); toast("En-tête de la fiche enregistré.", "ok"); } catch (e) { } return; }
    const res = await Promise.all(todo.map(commit));
    await saveHeader();
    const bad = todo.filter((r, i) => !res[i]);
    if (bad.length) { msg(`${todo.length - bad.length} ligne(s) enregistrée(s). <b>${bad.length} ligne(s) à corriger</b> (en rouge), elles ne sont pas enregistrées.`, "err"); bad[0].el.scrollIntoView({ behavior: "smooth", block: "center" }); }
    else { msg(`Fiche enregistrée : ${todo.length} ligne(s).`, "ok"); setTimeout(() => msg(""), 5000); }
  };

  // ✅ Terminer saisie
  //  - encours de charge importé : fin de saisie de l'atelier + recoupement par flux de fabrication (renderFlux)
  //  - sinon : OF attendus de l'atelier non comptés -> justification -> clôture (renderMissing)
  const renderPanel = () => Ref.idx.flux ? renderFlux() : renderMissing();
  const fluxOuverts = new Set(), brouillons = new Map(); let dejaVu = false;
  function etatAtelier(a) {
    if (isClosed(a)) return "terminee";
    return Object.values(allLines).some(l => !l.supprime && l.atelier === a) ? "encours" : "attente";
  }
  const ETATS = { terminee: ["ok", "Terminée"], encours: ["warn", "En cours"], attente: ["", "En attente"] };
  const chipEtat = e => `<span class="chip ${ETATS[e][0]}">${ETATS[e][1]}</span>`;
  const peutRemarquer = f => ctx.user.role === "admin" || f.ateliers.some(a => App.can.saisir(ctx, a));
  function renderFlux() {
    const box = $("#of-missing-block");
    if (!AT) { box.innerHTML = `<div class="msg warn">Choisissez d'abord l'atelier.</div>`; return; }
    // garder ce qui est en cours de frappe et les flux ouverts
    box.querySelectorAll("textarea[data-rq]").forEach(t => brouillons.set(t.dataset.rq, t.value));
    const rec = Ref.recoupementFlux(allLines), keys = (Ref.idx.fluxByAtelier.get(AT) || []).filter(k => rec.has(k));
    const cl = clotures[K(AT)], closed = isClosed(AT);
    const L = a => esc(ctx.atelierLabel(a));
    const fl = keys.map(k => { const f = rec.get(k), et = f.ateliers.map(etatAtelier), ok = et.every(e => e === "terminee"); return { f, et, ok, nTerm: et.filter(e => e === "terminee").length }; })
      .sort((a, b) => (b.ok - a.ok) || (b.f.nonComptes.length - a.f.nonComptes.length) || (b.f.ofs.length - a.f.ofs.length));
    const tot = fl.reduce((s, x) => s + x.f.ofs.length, 0), cpt = fl.reduce((s, x) => s + x.f.ofs.filter(o => o.compte).length, 0);
    const nc = fl.filter(x => x.ok).reduce((s, x) => s + x.f.nonComptes.length, 0);
    const rq = of => remarques[K(of)] || {};
    box.innerHTML = `<h4>✅ Terminer la saisie — atelier ${L(AT)}</h4>
      <div style="font-size:15px;margin-bottom:8px">État de l'atelier : ${chipEtat(etatAtelier(AT))}${closed ? ` <small class="muted">le ${esc(fmtDate(cl.date))} par ${esc(cl.parNom)}</small>` : ""}
        · <b>${fmtN(fl.length)}</b> flux · <b>${fmtN(tot)}</b> OF en cours dans ces flux · <b>${fmtN(cpt)}</b> comptés dans leur flux
        ${nc ? ` · <b style="color:var(--err)">${fmtN(nc)} OF non comptés à vérifier</b>` : ""}</div>
      <p class="muted" style="margin:4px 0 8px">Un OF est compté s'il est saisi dans l'un des ateliers de son flux. Le recoupement d'un flux s'affiche quand <b>tous</b> ses ateliers ont terminé leur saisie.</p>
      <div style="text-align:center;margin:8px 0 12px">
        ${!closed && App.can.justifier(ctx, AT) ? `<button class="b primary" id="b-close">🔒 Terminer la saisie de l'atelier</button>` : ""}
        ${closed && App.can.rouvrir(ctx) ? `<button class="b" id="b-reopen">🔓 Rouvrir l'atelier</button>` : ""}
        <button class="b" id="b-miss-xlsx">📥 Télécharger Excel</button>
      </div>
      ${fl.map(({ f, et, ok, nTerm }) => `<details class="flux" data-flux="${esc(f.key)}" ${fluxOuverts.has(f.key) || (!dejaVu && ok && f.nonComptes.length) ? "open" : ""} style="border:1px solid var(--line,#d6dbe1);border-radius:8px;padding:6px 10px;margin:6px 0">
        <summary style="cursor:pointer"><b>${f.ateliers.map(L).join(" → ")}</b> · ${fmtN(f.ofs.length)} OF ·
          ${ok ? (f.nonComptes.length ? `<span class="chip err">${fmtN(f.nonComptes.length)} OF non compté(s)</span>` : '<span class="chip ok">Recoupement : tous les OF comptés</span>') : `<span class="chip warn">${nTerm}/${f.ateliers.length} ateliers terminés</span>`}</summary>
        <table class="t" style="margin:8px 0;width:auto"><thead><tr><th class="l">Atelier</th><th>État de saisie</th></tr></thead><tbody>
          ${f.ateliers.map((a, i) => `<tr><td class="l">${L(a)}${a === AT ? " <small class=\"muted\">(cet atelier)</small>" : ""}</td><td>${chipEtat(et[i])}${et[i] === "terminee" && clotures[K(a)] ? ` <small class="muted">${esc(fmtDate(clotures[K(a)].date))}</small>` : ""}</td></tr>`).join("")}
          <tr><td class="l"><b>État du flux</b></td><td>${ok ? '<span class="chip ok">Terminé</span>' : '<span class="chip warn">En cours</span>'}</td></tr></tbody></table>
        ${!ok ? `<div class="msg info">Recoupement disponible quand tous les ateliers du flux auront terminé leur saisie. En attente de : ${f.ateliers.filter((a, i) => et[i] !== "terminee").map(L).join(", ")}.</div>`
        : `${f.nonComptes.length ? `<div class="tbl-wrap" style="max-height:420px"><table class="t"><thead><tr><th>OF</th><th>Article</th><th class="n">Qté prévue</th><th>Remarque</th><th class="l">Remarques des superviseurs</th>${peutRemarquer(f) ? "<th class=\"l\">Ma remarque</th>" : ""}</tr></thead><tbody>
            ${f.nonComptes.map(o => { const r = rq(o.of), mine = r[ctx.user.uid];
              return `<tr data-of="${esc(o.of)}" data-flux="${esc(f.key)}"><td><b>${esc(o.of)}</b></td><td>${esc(o.article)}</td><td class="n" title="${esc(o.source)}">${fmtQ(o.prevue)}</td><td><span class="chip err">OF non compté – À vérifier !</span></td>
              <td class="l">${Object.entries(r).map(([u, x]) => `<div>${x.valide ? "✔" : "✎"} <b>${esc(x.auteurNom)}</b>${x.atelier ? " (" + L(x.atelier) + ")" : ""} : ${esc(x.texte)} <small class="muted">${x.valide ? "validée le " + esc(fmtDate(x.valideLe)) : "non validée · " + esc(fmtDate(x.date))}</small></div>`).join("") || '<span class="muted">—</span>'}</td>
              ${peutRemarquer(f) ? `<td class="l" style="min-width:240px"><textarea data-rq="${esc(o.of)}" rows="2" style="width:100%" ${mine && mine.valide ? "disabled" : ""}>${esc(brouillons.has(o.of) ? brouillons.get(o.of) : mine ? mine.texte : "")}</textarea>
                <div class="row" style="gap:6px">${mine && mine.valide ? '<button class="b" data-act="rq-mod">Modifier</button>' : '<button class="b" data-act="rq-save">Enregistrer</button><button class="b primary" data-act="rq-val">Valider</button>'}</div></td>` : ""}</tr>`; }).join("")}</tbody></table></div>` : `<div class="msg ok">Tous les OF en cours de ce flux ont été comptés dans au moins un de ses ateliers.</div>`}
          <details style="margin-top:6px"><summary>OF comptés : ${fmtN(f.ofs.length - f.nonComptes.length)} — qté comptée et qté prévue</summary>
            <div class="tbl-wrap" style="max-height:300px"><table class="t"><thead><tr><th>OF</th><th>Article</th><th class="n">Qté prévue</th><th class="n">Qté comptée</th><th class="n">Écart</th><th class="l">Compté dans</th></tr></thead><tbody>
            ${f.ofs.filter(o => o.compte).map(o => `<tr><td>${esc(o.of)}</td><td>${esc(o.article)}</td><td class="n" title="${esc(o.source)}">${fmtQ(o.prevue)}</td><td class="n">${fmtQ(o.qte)}</td><td class="n">${fmtQ(Math.round((o.qte - o.prevue) * 1000) / 1000)}</td><td class="l">${o.ou.map(L).join(", ")}</td></tr>`).join("")}</tbody></table></div></details>`}
      </details>`).join("") || `<div class="msg info">Aucun OF en cours de l'encours de charge ne passe par cet atelier.</div>`}`;
    box.querySelectorAll("details.flux").forEach(d => d.addEventListener("toggle", () => { if (d.open) fluxOuverts.add(d.dataset.flux); else fluxOuverts.delete(d.dataset.flux); }));
    if (!dejaVu) { box.querySelectorAll("details.flux[open]").forEach(d => fluxOuverts.add(d.dataset.flux)); dejaVu = true; }
    box.querySelectorAll("textarea[data-rq]").forEach(t => t.addEventListener("input", () => brouillons.set(t.dataset.rq, t.value)));
    const sauver = async (tr, valider) => {
      const of = tr.dataset.of, key = tr.dataset.flux, t = tr.querySelector("textarea").value.trim(), avant = rq(of)[ctx.user.uid];
      if (!t) return toast("Saisissez une remarque.", "warn");
      const v = { of, flux: key, texte: t, auteur: ctx.user.uid, auteurNom: ctx.user.nom, atelier: AT, date: nowIso(), valide: !!valider };
      if (valider) { v.valideLe = nowIso(); }
      try { await Store.set(`${base}/remarquesFlux/${K(of)}/${ctx.user.uid}`, v); brouillons.delete(of);
        await journal(ctx, "remarque", of, valider ? "remarque validée" : "remarque enregistrée", avant, v); toast(valider ? "Remarque validée." : "Remarque enregistrée.", "ok"); }
      catch (e) { toast("Enregistrement impossible : " + e.message, "err", 7000); }
    };
    box.querySelectorAll("[data-act=rq-save]").forEach(b => b.onclick = () => sauver(b.closest("tr"), false));
    box.querySelectorAll("[data-act=rq-val]").forEach(b => b.onclick = () => sauver(b.closest("tr"), true));
    box.querySelectorAll("[data-act=rq-mod]").forEach(b => b.onclick = async () => {
      const tr = b.closest("tr"), of = tr.dataset.of, avant = rq(of)[ctx.user.uid];
      await Store.set(`${base}/remarquesFlux/${K(of)}/${ctx.user.uid}`, Object.assign({}, avant, { valide: false, valideLe: null, date: nowIso() }));
      await journal(ctx, "remarque", of, "remarque rouverte pour modification", avant, null);
    });
    const q = s => box.querySelector(s);
    if (q("#b-close")) q("#b-close").onclick = async () => {
      if (!confirm("Terminer la saisie de l'atelier " + ctx.atelierLabel(AT) + " ? Ses fiches passeront en lecture seule. Le recoupement de chaque flux s'affichera quand tous ses ateliers auront terminé.")) return;
      const v = Object.assign({}, cl || {}, { statut: "cloture", date: nowIso(), par: ctx.user.uid, parNom: ctx.user.nom });
      try { await Store.set(`${base}/clotures/${K(AT)}`, v); await journal(ctx, "cloture", AT, "fin de saisie", cl, v); toast("Saisie de l'atelier terminée.", "ok"); } catch (e) { toast(e.message, "err", 7000); }
    };
    if (q("#b-reopen")) q("#b-reopen").onclick = async () => {
      const motif = prompt("Motif de la réouverture (ex. écart à recompter) :"); if (!motif) return;
      await Store.update(`${base}/clotures/${K(AT)}`, { statut: "ouvert", ["reouvertures/" + Store.key()]: { date: nowIso(), parNom: ctx.user.nom, motif } });
      await journal(ctx, "cloture", AT, "réouverture", cl, { motif }); toast("Atelier rouvert.", "ok");
    };
    q("#b-miss-xlsx").onclick = async () => {
      const out = [["Flux", "État du flux", "OF", "Article", "Qté prévue", "Calcul", "Qté comptée", "Écart", "Compté dans", "Statut", "Remarques"]];
      for (const { f, ok } of fl) for (const o of f.ofs) out.push([f.ateliers.map(a => ctx.atelierLabel(a)).join(" → "), ok ? "Terminé" : "En cours", o.of, o.article, o.prevue, o.source, o.compte ? o.qte : "", o.compte ? Math.round((o.qte - o.prevue) * 1000) / 1000 : "", o.ou.map(a => ctx.atelierLabel(a)).join(", "),
        o.compte ? "Compté" : ok ? "OF non compté – À vérifier !" : "Non compté (flux en cours)", Object.values(rq(o.of)).map(x => `${x.auteurNom} : ${x.texte}${x.valide ? " (validée)" : ""}`).join(" | ")]);
      await XL.download(`Recoupement_flux_${AT}_${App.stamp()}`.replace(/[\\/:*?"<>| ]+/g, "_"), [{ name: "Recoupement par flux", rows: out }]);
    };
  }
  // ✅ (sans encours de charge) OF attendus de l'atelier non comptés -> justification -> clôture
  function missingData() {
    const m = Ref.idx.ofByAtelier.get(AT) || new Map(), counted = new Map(), parAtelier = !!Ref.idx.charge;
    for (const l of Object.values(allLines)) if (!l.supprime && !l.sansOF && l.of && (!parAtelier || l.atelier === AT)) counted.set(Ref.norm(l.of), (counted.get(Ref.norm(l.of)) || 0) + (Ref.num(l.qte) || 0));
    const js = justifs[K(AT)] || {};
    return [...m.entries()].map(([of, arts]) => ({ of, arts, st: counted.has(of) ? "compte" : js[K(of)] ? "justifie" : "restant", qc: counted.get(of), j: js[K(of)] })).sort((a, b) => a.of.localeCompare(b.of));
  }
  let showJust = false;
  function renderMissing() {
    const box = $("#of-missing-block");
    if (!AT) { box.innerHTML = `<div class="msg warn">Choisissez d'abord l'atelier.</div>`; return; }
    const d = missingData(), n = { compte: 0, justifie: 0, restant: 0 }; d.forEach(x => n[x.st]++);
    const cl = clotures[K(AT)], closed = isClosed(AT), canJ = App.can.justifier(ctx, AT) && !closed;
    const motifs = CFG.MOTIFS_OF_NON_COMPTE.map(m => `<option>${esc(m)}</option>`).join("");
    const rest = d.filter(x => x.st === "restant"), just = d.filter(x => x.st === "justifie");
    box.innerHTML = `<h4>✅ Terminer la saisie — atelier ${esc(ctx.atelierLabel(AT))}</h4>
      <div style="font-size:15px;margin-bottom:8px"><b>${fmtN(d.length)}</b> OF attendus · <b>${fmtN(n.compte)}</b> comptés · <b>${fmtN(n.justifie)}</b> justifiés ·
        <b style="color:${n.restant ? "var(--err)" : "var(--ok)"}">${fmtN(n.restant)} OF manquants</b>
        ${closed ? ` · <span class="chip ok">Atelier clôturé le ${esc(fmtDate(cl.date))} par ${esc(cl.parNom)}</span>` : ""}</div>
      ${rest.length ? `<p style="margin:4px 0 8px">Chaque OF manquant doit être compté (ajoutez la ligne dans la fiche) ou justifié par un motif avant la clôture.</p>
        ${canJ ? `<div class="row" style="margin-bottom:8px">Motif pour toutes les lignes : <select id="m-all"><option value="">—</option>${motifs}</select><button class="b" id="m-apply">Appliquer à tous</button></div>` : `<div class="msg info">Seul le responsable de l'atelier peut justifier les OF manquants et clôturer.</div>`}
        <div class="tbl-wrap" style="max-height:380px"><table class="t"><thead><tr><th>OF</th><th>Article(s)</th><th class="n">Qté OF</th>${Ref.idx.charge ? '<th class="n">Qté attendue dans l\'atelier</th><th>Opération(s)</th>' : "<th>Dernier suivi / reste OF</th>"}${canJ ? "<th>Motif</th><th>Commentaire</th>" : ""}</tr></thead><tbody>
        ${rest.map(x => `<tr data-of="${esc(x.of)}"><td><b>${esc(x.of)}</b></td><td>${x.arts.map(a => esc(a.article)).join("<br>")}</td><td class="n">${x.arts.map(a => fmtQ(a.qte)).join("<br>")}</td>${Ref.idx.charge ? `<td class="n"><b>${fmtQ(x.arts[0].attendu)}</b></td><td>${esc(x.arts[0].ops || "")}</td>` : `<td>${esc(x.arts[0].dernier || (x.arts[0].restante != null ? "reste " + fmtQ(x.arts[0].restante) : ""))}</td>`}
          ${canJ ? `<td><select data-k="motif"><option value=""></option>${motifs}</select></td><td><input data-k="com" style="width:100%"></td>` : ""}</tr>`).join("")}</tbody></table></div>
        ${canJ ? `<div style="text-align:center;margin-top:10px"><button class="b primary" id="valider-of-missing">Valider tout</button></div>` : ""}` : (closed ? "" : `<div class="msg ok">Tous les OF attendus sont comptés ou justifiés.</div>`)}
      ${just.length ? `<p><a href="#" id="t-just">${showJust ? "Masquer" : "Afficher"} les ${fmtN(just.length)} OF justifiés</a></p>
        ${showJust ? `<div class="tbl-wrap" style="max-height:300px"><table class="t"><thead><tr><th>OF</th><th>Article(s)</th><th>Motif</th><th>Par</th><th></th></tr></thead><tbody>${just.map(x => `<tr data-of="${esc(x.of)}"><td>${esc(x.of)}</td><td>${esc(x.j.articles || "")}</td><td class="l">${esc(x.j.motif)}${x.j.commentaire ? " — " + esc(x.j.commentaire) : ""}</td><td>${esc(x.j.parNom)}<br><small class="muted">${fmtDate(x.j.date)}</small></td><td>${canJ ? '<button class="b" data-act="unj">Retirer</button>' : ""}</td></tr>`).join("")}</tbody></table></div>` : ""}` : ""}
      <div style="text-align:center;margin-top:12px">
        ${!closed && App.can.justifier(ctx, AT) ? `<button class="b primary" id="b-close" ${n.restant ? "disabled" : ""} title="${n.restant ? n.restant + " OF manquants à compter ou justifier" : ""}">🔒 Clôturer l'atelier</button>` : ""}
        ${closed && App.can.rouvrir(ctx) ? `<button class="b" id="b-reopen">🔓 Rouvrir l'atelier</button>` : ""}
        <button class="b" id="b-miss-xlsx">📥 Télécharger Excel</button>
      </div>`;
    const q = s => box.querySelector(s);
    if (q("#m-apply")) q("#m-apply").onclick = () => { const v = q("#m-all").value; box.querySelectorAll("select[data-k=motif]").forEach(s => s.value = v); };
    if (q("#t-just")) q("#t-just").onclick = ev => { ev.preventDefault(); showJust = !showJust; renderMissing(); };
    if (q("#valider-of-missing")) q("#valider-of-missing").onclick = async () => {
      const trs = [...box.querySelectorAll("tr[data-of]")].filter(tr => tr.querySelector("select[data-k=motif]") && tr.querySelector("select[data-k=motif]").value);
      if (!trs.length) return toast("Choisissez un motif pour au moins un OF.", "warn");
      const sansCom = trs.filter(tr => tr.querySelector("select[data-k=motif]").value === "Autre" && !tr.querySelector("input[data-k=com]").value.trim());
      if (sansCom.length) return toast("Commentaire obligatoire pour le motif « Autre ».", "warn");
      const upd = {}, t = nowIso();
      for (const tr of trs) {
        const of = tr.dataset.of, arts = ((Ref.idx.ofByAtelier.get(AT) || new Map()).get(of) || []).map(a => a.article).join(", ");
        upd[K(of)] = { of, articles: arts, motif: tr.querySelector("select[data-k=motif]").value, commentaire: tr.querySelector("input[data-k=com]").value.trim(), par: ctx.user.uid, parNom: ctx.user.nom, date: t };
      }
      try { await Store.update(`${base}/justifs/${K(AT)}`, upd); await journal(ctx, "justification", AT, "OF justifiés : " + trs.length, undefined, upd); toast(`${trs.length} OF justifié(s).`, "ok"); }
      catch (e) { toast("Enregistrement impossible : " + e.message, "err", 7000); }
    };
    box.querySelectorAll("[data-act=unj]").forEach(b => b.onclick = async () => {
      const of = b.closest("tr").dataset.of, avant = (justifs[K(AT)] || {})[K(of)];
      await Store.remove(`${base}/justifs/${K(AT)}/${K(of)}`); await journal(ctx, "justification", AT + "|" + of, "suppression", avant, null);
    });
    if (q("#b-close")) q("#b-close").onclick = async () => {
      if (!confirm("Clôturer l'atelier " + ctx.atelierLabel(AT) + " ? Toutes ses fiches passeront en lecture seule.")) return;
      const v = Object.assign({}, cl || {}, { statut: "cloture", date: nowIso(), par: ctx.user.uid, parNom: ctx.user.nom });
      try { await Store.set(`${base}/clotures/${K(AT)}`, v); await journal(ctx, "cloture", AT, "clôture", cl, v); toast("Atelier clôturé.", "ok"); } catch (e) { toast(e.message, "err", 7000); }
    };
    if (q("#b-reopen")) q("#b-reopen").onclick = async () => {
      const motif = prompt("Motif de la réouverture (ex. écart à recompter) :"); if (!motif) return;
      await Store.update(`${base}/clotures/${K(AT)}`, { statut: "ouvert", ["reouvertures/" + Store.key()]: { date: nowIso(), parNom: ctx.user.nom, motif } });
      await journal(ctx, "cloture", AT, "réouverture", cl, { motif }); toast("Atelier rouvert.", "ok");
    };
    q("#b-miss-xlsx").onclick = async () => {
      const lab = { compte: "Compté", justifie: "Justifié", restant: "Manquant" };
      const out = [["Atelier", "OF", "Article(s)", "Qté OF", "Qté attendue dans l'atelier", "Opération(s) / dernier suivi", "Statut", "Qté comptée", "Écart compté − attendu", "Motif", "Commentaire", "Justifié par", "Date"]];
      for (const x of missingData()) { const att = x.arts[0].attendu; out.push([AT, x.of, x.arts.map(a => a.article).join(", "), x.arts.reduce((s, a) => s + a.qte, 0), att ?? "", x.arts[0].ops || x.arts[0].dernier || "", lab[x.st], x.qc ?? "", att != null ? (x.qc || 0) - att : "", x.j ? x.j.motif : "", x.j ? x.j.commentaire : "", x.j ? x.j.parNom : "", x.j ? fmtDate(x.j.date) : ""]); }
      await XL.download(`OF_attendus_${AT}_${App.stamp()}`.replace(/[\\/:*?"<>| ]+/g, "_"), [{ name: "OF attendus", rows: out }]);
    };
  }
  $("#terminer-button").onclick = async () => {
    const box = $("#of-missing-block");
    if (!box.classList.contains("hidden")) { box.classList.add("hidden"); return; }
    if (editable()) await $("#save-button").onclick();
    justifs = await Store.get(base + "/justifs") || {};
    box.classList.remove("hidden"); $("#prev-block").classList.add("hidden"); renderPanel();
    box.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  // 📂 Mes saisies précédentes
  $("#charger-button").onclick = async () => {
    const box = $("#prev-block");
    if (!box.classList.contains("hidden")) { box.classList.add("hidden"); return; }
    const [fiches, lignes] = await Promise.all([Store.get(base + "/fiches"), Store.get(base + "/lignes")]);
    const stat = {}; for (const l of Object.values(lignes || {})) if (!l.supprime) { const s = stat[l.fiche] = stat[l.fiche] || { n: 0, a: 0 }; s.n++; if (l.alertes) s.a++; }
    const voit = f => f.compteur === ctx.user.uid || ((ctx.user.role === "responsable" || App.can.voirTout(ctx)) && mes.includes(f.atelier));
    const list = Object.entries(fiches || {}).filter(([, f]) => voit(f) && (!AT || f.atelier === AT || !App.can.voirTout(ctx))).sort((a, b) => String(b[1].creeLe).localeCompare(a[1].creeLe));
    box.innerHTML = `<h4>📂 Saisies précédentes${AT && App.can.voirTout(ctx) ? " — atelier " + esc(ctx.atelierLabel(AT)) : ""}</h4>
      <div class="tbl-wrap" style="max-height:380px"><table class="t"><thead><tr><th>Atelier</th><th>Poste</th><th>Page</th><th>Responsable d'inventaire</th><th>Créée le</th><th class="n">Lignes</th><th class="n">Alertes</th><th></th></tr></thead><tbody>
      ${list.map(([id, f]) => `<tr${id === fid ? ' style="font-weight:bold"' : ""}><td>${esc(ctx.atelierLabel(f.atelier))}</td><td>${esc(f.poste)}</td><td>${esc(f.page || "")}</td><td>${esc(f.compteurNom)}</td><td>${fmtDate(f.creeLe)}</td><td class="n">${fmtN((stat[id] || {}).n || 0)}</td><td class="n">${(stat[id] || {}).a ? `<span class="chip warn">${(stat[id] || {}).a}</span>` : ""}</td><td>${id === fid ? "Ouverte" : `<a href="inventaire.html?f=${id}">Ouvrir</a>`}</td></tr>`).join("") || `<tr><td colspan="8" class="muted">Aucune saisie précédente.</td></tr>`}
      </tbody></table></div>`;
    box.classList.remove("hidden"); $("#of-missing-block").classList.add("hidden");
    box.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  $("#b-new").onclick = () => location.href = "inventaire.html" + (AT ? "?atelier=" + encodeURIComponent(AT) : "");
  $("#b-suivi").onclick = () => location.href = "suivi.html";

  // 🖨️ impression : texte complet des champs, signatures
  window.addEventListener("beforeprint", () => {
    $$("table.inv input").forEach(i => { let sp = i.nextElementSibling; if (!sp || !sp.classList.contains("pv")) { sp = document.createElement("span"); sp.className = "pv"; i.after(sp); } sp.textContent = i.value; });
    $("#p-sig1").textContent = $("#responsable").value;
  });
  Store.get("utilisateurs").then(u => { $("#p-sig2").textContent = Object.values(u || {}).filter(x => x.role === "responsable" && x.ateliers && x.ateliers[K(AT)]).map(x => x.nom).join(", "); }).catch(() => {});
  $("#b-print").onclick = () => window.print();

  // 📊 Télécharger Excel (fiche)
  $("#b-xlsx").onclick = async () => {
    if (!fid) return toast("Aucune ligne enregistrée sur cette fiche.", "warn");
    const hd = ["Campagne", "Année", "Page", "Atelier", "Poste", "Responsable d'inventaire", "Lot", "Inventaire/emplacement", "Code + Version", "Désignation", "OF de destination", "Quantité", "Unité", "Sans OF", "Commentaire", "Remarque", "Saisie le"];
    const lines = Object.values(allLines).filter(l => l.fiche === fid && !l.supprime).sort((a, b) => (a.sansOF - b.sansOF) || ((a.ordre ?? 0) - (b.ordre ?? 0)));
    const data = [hd, ...lines.map(l => [C.libelle, fiche.annee || "", fiche.page || "", AT, fiche.poste, fiche.compteurNom, l.lot, l.emplacement, l.article, l.designation, l.of, l.qte, l.unite, l.sansOF ? "Oui" : "Non", l.commentaire, l.alertes, fmtDate(l.creeLe)])];
    await XL.download(`Inventaire_${AT}_${fiche.poste}_${fiche.compteurNom}_${App.stamp()}`.replace(/[\\/:*?"<>| ]+/g, "_"), [{ name: "Fiche", rows: data }]);
  };
})();

/* Administration : campagnes, utilisateurs, ateliers, référentiels X3, journal */
(async function () {
  const { $, $$, esc, fmtDate, fmtDay, fmtN, fmtQ, nowIso, toast, journal, ROLES } = App;
  const ctx = await App.boot({ page: "admin", roles: ["admin"] });
  const isAdmin = ctx.user.role === "admin";
  const INIT = App.param("init"), IMP = App.param("imp");

  // ---------- onglets ----------
  const tabs = $$("#tabs button").filter(b => isAdmin || !b.hasAttribute("data-admin"));
  $$("#tabs button").forEach(b => { if (!tabs.includes(b)) b.remove(); });
  const loaded = {};
  function openTab(t) {
    if (!tabs.some(b => b.dataset.t === t)) t = tabs[0].dataset.t;
    tabs.forEach(b => b.classList.toggle("on", b.dataset.t === t));
    $$("section[data-p]").forEach(s => s.classList.toggle("hidden", s.dataset.p !== t));
    history.replaceState(null, "", "admin.html?tab=" + t);
    if (!loaded[t]) { loaded[t] = true; ({ campagnes, utilisateurs, ateliers, referentiels, journal: journalTab })[t](); }
  }
  tabs.forEach(b => b.onclick = () => openTab(b.dataset.t));

  const genPwd = () => { const a = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789"; const r = crypto.getRandomValues(new Uint32Array(10)); return [...r].map(x => a[x % a.length]).join(""); };
  const dlg = $("#dlg"), dlgForm = $("#dlg-form");
  function dialog(html, onOk) {
    dlgForm.innerHTML = html + `<div class="row" style="margin-top:16px;justify-content:flex-end"><button class="btn" value="cancel" formnovalidate>Annuler</button><button class="btn primary" value="ok">Enregistrer</button></div>`;
    dlg.showModal();
    dlgForm.onsubmit = async ev => {
      if (ev.submitter && ev.submitter.value === "cancel") return;
      ev.preventDefault();
      try { if (await onOk() !== false) dlg.close(); } catch (e) { toast(e.message, "err", 6000); }
    };
  }

  // =================== CAMPAGNES ===================
  async function campagnes() {
    const render = async () => {
      const all = await Store.get("campagnes") || {}, cur = await Store.get("config/campagneCourante");
      const list = Object.entries(all).map(([id, c]) => [id, c.meta || {}]).sort((a, b) => String(b[1].creeLe).localeCompare(a[1].creeLe));
      const openOne = list.find(([, m]) => m.statut === "ouverte");
      $("#c-list").innerHTML = list.map(([id, m]) => {
        const acts = [];
        if (m.statut === "preparation" || m.statut === "cloturee") acts.push(`<button class="btn small primary" data-a="ouvrir" data-id="${id}" ${openOne && openOne[0] !== id ? "disabled title='Une autre campagne est ouverte'" : ""}>${m.statut === "cloturee" ? "Rouvrir" : "Ouvrir à la saisie"}</button>`);
        if (m.statut === "ouverte") acts.push(`<button class="btn small" data-a="cloturer" data-id="${id}">Clôturer la campagne</button>`);
        if (m.statut === "cloturee") acts.push(`<button class="btn small" data-a="archiver" data-id="${id}">Archiver</button>`);
        if (id !== cur) acts.push(`<button class="btn small" data-a="afficher" data-id="${id}">Afficher</button>`);
        return `<tr><td><strong>${esc(m.libelle)}</strong></td><td>${fmtDay(m.dateInventaire)}</td><td>${esc(App.statutCampagne(m.statut))}</td><td>${fmtDate(m.creeLe)} <small class="muted">${esc(m.creeParNom || "")}</small></td><td>${id === cur ? '<span class="chip ok">oui</span>' : ""}</td><td class="row" style="gap:6px">${acts.join("")}</td></tr>`;
      }).join("") || `<tr><td colspan="6" class="muted">Aucune campagne. Créez-en une ci-dessous.</td></tr>`;
      const mc = (list.find(([id]) => id === cur) || [])[1], admin = ctx.user.role === "admin";
      Ref.setRegleMP(mc); $("#mp-camp").textContent = mc ? mc.libelle : "aucune"; $("#mp-tol").value = Ref.MP.tolerance; $("#mp-mode").value = Ref.MP.mode;
      ["#mp-tol", "#mp-mode", "#mp-ok"].forEach(s => $(s).disabled = !admin || !mc);
    };
    $("#mp-form").onsubmit = async ev => {
      ev.preventDefault();
      const id = await Store.get("config/campagneCourante"), t = Number($("#mp-tol").value); if (!id || !(t >= 0)) return toast("Tolérance invalide.", "warn");
      try { const m = await Store.get(`campagnes/${id}/meta`), n = Object.assign({}, m, { conversionLien: null, toleranceMP: t, articlesMP: $("#mp-mode").value });
        await Store.set(`campagnes/${id}/meta`, n); await journal(ctx, "campagne", id, "règles matières premières et cumul", m, n); toast("Réglages enregistrés : ils s'appliquent au prochain chargement des pages.", "ok", 6000); render(); }
      catch (e) { toast(e.message, "err", 6000); }
    };
    $("#c-list").onclick = async ev => {
      const b = ev.target.closest("button[data-a]"); if (!b) return;
      const id = b.dataset.id, a = b.dataset.a, m = await Store.get(`campagnes/${id}/meta`);
      const set = async (statut, msg) => { const n = Object.assign({}, m, { statut }); await Store.set(`campagnes/${id}/meta`, n); await journal(ctx, "campagne", id, msg, m, n); };
      try {
        if (a === "ouvrir") { await set("ouverte", "ouverture"); await Store.set("config/campagneCourante", id); toast("Campagne ouverte à la saisie.", "ok"); }
        if (a === "cloturer") { if (!confirm("Clôturer la campagne ? Plus aucune saisie ne sera possible. Pensez à exporter la campagne depuis le Suivi (sauvegarde).")) return; await set("cloturee", "clôture"); toast("Campagne clôturée.", "ok"); }
        if (a === "archiver") { await set("archivee", "archivage"); }
        if (a === "afficher") { await Store.set("config/campagneCourante", id); toast("Campagne affichée sur toutes les pages.", "ok"); }
        render();
      } catch (e) { toast(e.message, "err", 6000); }
    };
    $("#c-new").onsubmit = async ev => {
      ev.preventDefault();
      const meta = { libelle: $("#c-lib").value.trim(), dateInventaire: $("#c-date").value, statut: "preparation", creeLe: nowIso(), creePar: ctx.user.uid, creeParNom: ctx.user.nom };
      const id = Store.key();
      await Store.set(`campagnes/${id}/meta`, meta);
      if (!await Store.get("config/campagneCourante")) await Store.set("config/campagneCourante", id);
      await journal(ctx, "campagne", id, "création", undefined, meta);
      ev.target.reset(); toast("Campagne créée.", "ok"); render();
    };
    render();
  }

  // =================== UTILISATEURS ===================
  const atCodes = () => ctx.ateliers.map(a => a.code);
  function roleFrom(s) {
    s = String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").trim();
    if (s.startsWith("admin")) return "admin"; if (s.startsWith("planif")) return "planification"; if (s.startsWith("manag")) return "manager";
    if (s.startsWith("resp")) return "responsable"; if (s.startsWith("compt")) return "compteur"; return "";
  }
  function userForm(u = {}, withPwd) {
    const at = new Set(Object.keys(u.ateliers || {}).map(unK));
    return `<h3 style="margin-top:0">${u.login ? "Modifier " + esc(u.login) : "Créer un compte"}</h3>
      <div style="display:grid;gap:10px">
      ${u.login ? "" : `<label class="f">Identifiant (prenom.nom)<input name="login" required pattern="[a-z0-9._\\-]+"></label>`}
      <label class="f">Nom affiché<input name="nom" required value="${esc(u.nom || "")}"></label>
      <label class="f">Adresse e-mail (mail d'accès ; pour un manager : reçoit les recoupements à valider)<input name="email" type="email" value="${esc(u.email || "")}" placeholder="prenom.nom@sopal.com"></label>
      <label class="f">Rôle<select name="role">${Object.entries(ROLES).map(([k, v]) => `<option value="${k}" ${u.role === k ? "selected" : ""}>${v}</option>`).join("")}</select></label>
      <div class="f">Ateliers (manager : aucun coché = tous les ateliers)<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:4px;max-height:200px;overflow:auto;color:var(--ink)">${ctx.ateliers.map(a => `<label style="display:flex;gap:5px;align-items:center"><input type="checkbox" name="at" value="${esc(a.code)}" ${at.has(a.code) ? "checked" : ""} style="min-height:0">${esc(a.code)}</label>`).join("")}</div></div>
      ${withPwd ? `<label class="f">Mot de passe<input name="pwd" required minlength="8" value="${genPwd()}"></label>` : ""}
      ${u.login ? `<label style="display:flex;gap:6px;align-items:center"><input type="checkbox" name="actif" ${u.actif !== false ? "checked" : ""} style="min-height:0"> Compte actif</label>` : ""}
      </div>`;
  }
  const formAteliers = () => { const o = {}; $$("input[name=at]:checked", dlgForm).forEach(i => o[K(i.value)] = true); return o; };

  async function createUser(login, nom, role, ateliersObj, pwd, email) {
    let uid;
    try { uid = await Auth.createAccount(login, pwd); }
    catch (e) {
      if (!/existe déjà/.test(e.message)) throw e;
      try { uid = await Auth.uidFor(login, pwd); }
      catch (e2) { throw new Error(`le compte existe déjà dans Firebase avec un autre mot de passe : supprimez ${loginToEmail(login)} dans la console Firebase (Authentication > Users) puis réimportez`); }
    }
    const p = { login, nom, role, ateliers: ateliersObj, actif: true, mustChange: false, creeLe: nowIso(), creePar: ctx.user.nom };
    if (email) p.email = email;
    await Store.set("utilisateurs/" + uid, p);
    await Store.set("motsDePasse/" + uid, { login, mdp: pwd, modifieLe: nowIso(), par: ctx.user.nom });
    await journal(ctx, "utilisateur", login, "création", undefined, p);
    return uid;
  }

  async function utilisateurs() {
    if (IMP) $("#u-init").innerHTML = `<div class="msg ok">${esc(IMP)}</div>`;
    if (INIT) $("#u-init").innerHTML = `<div class="msg ok">Compte administrateur créé et ateliers par défaut chargés. Étape suivante : importez le fichier des comptes (comptes_utilisateurs.csv), puis créez une campagne dans l'onglet Campagnes.</div>`;
    let users = {}, mdp = {}, showAll = false;
    const shown = new Set();
    const render = async () => {
      users = await Store.get("utilisateurs") || {};
      try { mdp = await Store.get("motsDePasse") || {}; } catch (e) { mdp = {}; }
      const list = Object.entries(users).sort((a, b) => (a[1].role + a[1].nom).localeCompare(b[1].role + b[1].nom));
      $("#u-list").innerHTML = list.map(([uid, u]) => `<tr><td>${esc(u.login)}</td><td>${esc(u.nom)}${u.email ? `<br><small class="muted">${esc(u.email)}</small>` : ""}${u.mailEnvoyeLe ? `<br><small class="chip ok" title="Mail d'accès ouvert dans la messagerie">✉ ${esc(fmtDate(u.mailEnvoyeLe))}</small>` : ""}</td><td>${esc(ROLES[u.role] || u.role)}</td><td>${esc(Object.keys(u.ateliers || {}).map(unK).join(", "))}</td>
        <td>${u.actif === false ? '<span class="chip err">Désactivé</span>' : '<span class="chip ok">Actif</span>'}</td>
        <td style="white-space:nowrap">${mdp[uid] ? `<code class="pw">${showAll || shown.has(uid) ? esc(mdp[uid].mdp) : "••••••••"}</code> <button class="lnk" data-a="voir" data-id="${uid}" title="Afficher / masquer">${showAll || shown.has(uid) ? "masquer" : "voir"}</button>` : '<span class="muted" title="Compte créé avant le coffre des mots de passe : utilisez « Nouveau mot de passe »">inconnu</span>'}</td>
        <td class="row" style="gap:6px"><button class="btn small" data-a="mail" data-id="${uid}" ${mdp[uid] ? "" : 'disabled title="Mot de passe inconnu : utilisez d\'abord « Nouveau mot de passe »"'}>✉ Mail</button><button class="btn small" data-a="edit" data-id="${uid}">Modifier</button><button class="btn small" data-a="pwd" data-id="${uid}">${uid === ctx.user.uid ? "Changer mon mot de passe" : "Nouveau mot de passe"}</button></td></tr>`).join("");
    };
    // Mail d'accès : ouvre un message prêt dans Outlook (messagerie par défaut du poste) avec le lien, l'identifiant et le mot de passe
    const siteUrl = () => APP_CONFIG.SITE_URL || location.href.replace(/[?#].*$/, "").replace(/[^/]*$/, "");
    const mailLink = (uid, u) => {
      const ats = Object.keys(u.ateliers || {}).map(k => ctx.atelierLabel(unK(k))).join(", ");
      const val = { lien: siteUrl(), identifiant: u.login, mot_de_passe: mdp[uid].mdp, atelier: ats || "—", nom: u.nom };
      const remplir = t => String(t).replace(/\{(\w+)\}/g, (m, k) => k in val ? val[k] : m);
      const corpsT = APP_CONFIG.MAIL_CORPS || ["Bonjour {nom},", "", "Lien du site : {lien}", "Identifiant : {identifiant}", "Mot de passe : {mot_de_passe}", "Atelier : {atelier}"];
      const corps = (Array.isArray(corpsT) ? corpsT : String(corpsT).split("\n")).map(remplir).join("\r\n");
      const objet = remplir(APP_CONFIG.MAIL_OBJET || "Accès au site Inventaire des encours SOPAL");
      return `mailto:${encodeURIComponent(u.email || "")}?subject=${encodeURIComponent(objet)}&body=${encodeURIComponent(corps)}`;
    };
    async function ouvrirMail(uid) {
      const u = users[uid]; if (!mdp[uid]) { toast("Mot de passe inconnu pour " + u.login + " : utilisez « Nouveau mot de passe ».", "warn"); return; }
      const a = document.createElement("a"); a.href = mailLink(uid, u); a.style.display = "none"; document.body.appendChild(a); a.click(); a.remove();
      await Store.set(`utilisateurs/${uid}/mailEnvoyeLe`, nowIso()); users[uid].mailEnvoyeLe = nowIso();
      await journal(ctx, "utilisateur", u.login, "mail d'accès préparé" + (u.email ? " pour " + u.email : ""));
    }
    $("#u-mails").onclick = () => {
      const sup = Object.entries(users).filter(([, u]) => u.role === "responsable" && u.actif !== false).sort((a, b) => a[1].nom.localeCompare(b[1].nom));
      const dl = dialog(`<h3 style="margin-top:0">Mails d'accès aux superviseurs (${sup.length})</h3>
        <p class="muted" style="margin:0 0 8px">Chaque bouton ouvre un mail prêt dans Outlook (lien du site, identifiant, mot de passe) : vérifiez-le puis cliquez sur Envoyer dans Outlook. Lien mis dans les mails : <b>${esc(siteUrl())}</b></p>
        <div class="tbl-wrap" style="max-height:380px"><table class="t"><thead><tr><th class="l">Superviseur</th><th class="l">E-mail</th><th class="l">Atelier</th><th></th></tr></thead><tbody>
        ${sup.map(([uid, u]) => `<tr><td class="l">${esc(u.nom)}</td><td class="l">${u.email ? esc(u.email) : '<span class="chip warn">à saisir dans Outlook</span>'}</td><td class="l">${esc(Object.keys(u.ateliers || {}).map(k => ctx.atelierLabel(unK(k))).join(", "))}</td>
          <td>${mdp[uid] ? `<button type="button" class="btn small" data-mail="${uid}">✉ Ouvrir le mail</button>${u.mailEnvoyeLe ? ` <small class="muted" data-fait="${uid}">déjà ouvert le ${esc(fmtDate(u.mailEnvoyeLe))}</small>` : `<small class="muted" data-fait="${uid}"></small>`}` : '<span class="chip err">mot de passe inconnu</span>'}</td></tr>`).join("")}</tbody></table></div>`, async () => { render(); });
      const ok = dlgForm.querySelector("button[value=ok]"); ok.textContent = "Fermer"; dlgForm.querySelector("button[value=cancel]").classList.add("hidden");
      dlgForm.querySelectorAll("button[data-mail]").forEach(b => b.onclick = async () => { await ouvrirMail(b.dataset.mail); const f = dlgForm.querySelector(`[data-fait="${b.dataset.mail}"]`); if (f) f.textContent = "✔ ouvert"; b.classList.add("primary"); });
    };
    // Réinitialisation des mots de passe : nouveaux mots de passe générés pour les comptes cochés
    $("#u-reset").onclick = () => {
      const list = Object.entries(users).filter(([uid, u]) => uid !== ctx.user.uid && u.actif !== false).sort((a, b) => (a[1].role + a[1].nom).localeCompare(b[1].role + b[1].nom));
      dialog(`<h3 style="margin-top:0">Réinitialiser les mots de passe</h3>
        <p class="muted" style="margin:0 0 8px">Un nouveau mot de passe est généré pour chaque compte coché. Vos propres accès ne changent pas. Ensuite, envoyez les accès avec « ✉ Mails d'accès aux superviseurs » ou « Exporter les comptes ».</p>
        <label style="display:flex;gap:6px;align-items:center;margin-bottom:6px"><input type="checkbox" id="rs-all" checked style="min-height:0"> Tout cocher</label>
        <div class="tbl-wrap" style="max-height:360px"><table class="t"><thead><tr><th></th><th class="l">Compte</th><th>Rôle</th><th class="l">Résultat</th></tr></thead><tbody>
        ${list.map(([uid, u]) => `<tr><td><input type="checkbox" name="rs" value="${uid}" ${mdp[uid] || Auth.canResetOthers ? "checked" : "disabled"} style="min-height:0"></td><td class="l">${esc(u.nom)} <small class="muted">${esc(u.login)}</small></td><td>${esc(ROLES[u.role] || u.role)}</td>
          <td class="l" data-rs="${uid}">${mdp[uid] || Auth.canResetOthers ? "" : '<span class="chip warn">mot de passe actuel inconnu : « Nouveau mot de passe » sur sa ligne</span>'}</td></tr>`).join("")}</tbody></table></div>`, async () => {
        const ids = [...dlgForm.querySelectorAll("input[name=rs]:checked")].map(i => i.value);
        if (!ids.length) throw new Error("Aucun compte coché.");
        if (!confirm(`Générer un nouveau mot de passe pour ${ids.length} compte(s) ? Les anciens ne fonctionneront plus.`)) return false;
        const ok = dlgForm.querySelector("button[value=ok]"); ok.disabled = true;
        let n = 0, ko = 0;
        for (const uid of ids) {
          const u = users[uid], np = genPwd(), cell = dlgForm.querySelector(`[data-rs="${uid}"]`);
          cell.textContent = "…";
          try {
            await Auth.setPasswordFor(u.login, mdp[uid] ? mdp[uid].mdp : "", np);
            await Store.set("motsDePasse/" + uid, { login: u.login, mdp: np, modifieLe: nowIso(), par: ctx.user.nom });
            if (u.mustChange) await Store.set(`utilisateurs/${uid}/mustChange`, false);
            mdp[uid] = { login: u.login, mdp: np }; n++;
            cell.innerHTML = `<span class="chip ok">✔ ${esc(np)}</span>`;
          } catch (e) { ko++; cell.innerHTML = `<span class="chip err">${esc(e.message)}</span>`; }
        }
        await journal(ctx, "utilisateur", ids.length + " comptes", `réinitialisation des mots de passe (${n} réussis, ${ko} échecs)`);
        toast(`${n} mot(s) de passe réinitialisé(s)${ko ? ", " + ko + " échec(s)" : ""}.`, ko ? "warn" : "ok", 8000);
        ok.textContent = "Fermer"; ok.disabled = false; dlgForm.querySelector("button[value=cancel]").classList.add("hidden");
        dlgForm.onsubmit = ev => { ev.preventDefault(); dlg.close(); render(); };
        return false;
      });
      $("#rs-all").onchange = e => dlgForm.querySelectorAll("input[name=rs]:not([disabled])").forEach(i => i.checked = e.target.checked);
    };
    $("#u-showpw").onclick = () => {
      showAll = !showAll; $("#u-showpw").textContent = showAll ? "🙈 Masquer les mots de passe" : "👁 Afficher les mots de passe";
      if (showAll) journal(ctx, "utilisateur", "tous", "affichage des mots de passe");
      render();
    };
    $("#u-xlsx").onclick = async () => {
      const rows = [["identifiant", "nom", "role", "ateliers", "etat", "mot_de_passe", "modifie_le"]];
      for (const [uid, u] of Object.entries(users).sort((a, b) => (a[1].role + a[1].nom).localeCompare(b[1].role + b[1].nom)))
        rows.push([u.login, u.nom, u.role, Object.keys(u.ateliers || {}).map(unK).join(", "), u.actif === false ? "désactivé" : "actif", mdp[uid] ? mdp[uid].mdp : "", mdp[uid] ? fmtDate(mdp[uid].modifieLe) : ""]);
      await journal(ctx, "utilisateur", "tous", "export des comptes et mots de passe");
      await XL.download(`Comptes_inventaire_${App.stamp()}.xlsx`, [{ name: "Comptes", rows }]);
    };
    $("#u-list").onclick = ev => {
      const b = ev.target.closest("button[data-a]"); if (!b) return;
      const uid = b.dataset.id, u = users[uid];
      if (b.dataset.a === "mail") { ouvrirMail(uid).then(render); return; }
      if (b.dataset.a === "voir") {
        if (shown.has(uid) || showAll) { shown.delete(uid); if (showAll) { showAll = false; $("#u-showpw").textContent = "👁 Afficher les mots de passe"; } }
        else { shown.add(uid); journal(ctx, "utilisateur", u.login, "affichage du mot de passe"); }
        render(); return;
      }
      if (b.dataset.a === "pwd" && uid === ctx.user.uid) { location.href = "index.html?changer=1"; return; }
      if (b.dataset.a === "pwd" && mdp[uid]) {
        // mot de passe actuel connu : changement direct, sans passer par la console Firebase
        dialog(`<h3 style="margin-top:0">Nouveau mot de passe — ${esc(u.nom)}</h3>
          <label class="f">Nouveau mot de passe<input name="pwd" required minlength="8" value="${genPwd()}"></label>
          <p class="muted" style="margin:8px 0 0">C'est ce mot de passe que la personne utilisera : elle ne peut pas le changer elle-même.</p>`, async () => {
          const f = new FormData(dlgForm), np = f.get("pwd");
          await Auth.setPasswordFor(u.login, mdp[uid].mdp, np);
          await Store.set("motsDePasse/" + uid, { login: u.login, mdp: np, modifieLe: nowIso(), par: ctx.user.nom });
          if (u.mustChange) await Store.set(`utilisateurs/${uid}/mustChange`, false);
          await journal(ctx, "utilisateur", u.login, "nouveau mot de passe");
          toast(`Mot de passe de ${u.login} changé : ${np}`, "ok", 15000); render();
        });
        return;
      }
      if (b.dataset.a === "edit") dialog(userForm(u), async () => {
        const f = new FormData(dlgForm);
        const n = Object.assign({}, u, { nom: f.get("nom").trim(), email: String(f.get("email") || "").trim(), role: f.get("role"), ateliers: formAteliers(), actif: f.get("actif") === "on", mustChange: false });
        if (uid === ctx.user.uid && (n.role !== "admin" || !n.actif)) throw new Error("Vous ne pouvez pas retirer vos propres droits d'administrateur.");
        await Store.set("utilisateurs/" + uid, n); await journal(ctx, "utilisateur", u.login, "modification", u, n); toast("Compte mis à jour.", "ok"); render();
      });
      if (b.dataset.a === "pwd" && !Auth.canResetOthers) {
        // Firebase : un administrateur ne peut pas changer le mot de passe d'un autre compte depuis le navigateur.
        // On supprime l'accès dans la console Firebase, puis le site recrée l'accès avec le même identifiant et le même profil.
        const pwd = genPwd(), email = loginToEmail(u.login);
        dialog(`<h3 style="margin-top:0">Nouveau mot de passe — ${esc(u.nom)}</h3>
          <ol style="margin:0 0 10px 18px;line-height:1.6">
            <li>Console Firebase &gt; Authentication &gt; Users : supprimez l'utilisateur <b>${esc(email)}</b> (menu ⋮ &gt; Supprimer le compte).</li>
            <li>Cliquez sur « Enregistrer » ci-dessous : l'accès est recréé avec le même identifiant, le même profil et ses ateliers.</li>
          </ol>
          <label class="f">Nouveau mot de passe<input name="pwd" required minlength="8" value="${pwd}"></label>
          <p class="muted" style="margin:8px 0 0">Ses saisies déjà faites restent à son nom.</p>`, async () => {
          const np = new FormData(dlgForm).get("pwd");
          let nuid;
          try { nuid = await Auth.createAccount(u.login, np); }
          catch (e) { if (/existe déjà/.test(e.message)) throw new Error(`L'accès ${email} existe encore : supprimez-le d'abord dans la console Firebase (Authentication > Users), puis recommencez.`); throw e; }
          const n = Object.assign({}, u, { mustChange: false, ancienUid: uid, recreeLe: nowIso(), recreePar: ctx.user.nom });
          await Store.set("utilisateurs/" + nuid, n);
          await Store.set("motsDePasse/" + nuid, { login: u.login, mdp: np, modifieLe: nowIso(), par: ctx.user.nom });
          await Store.remove("utilisateurs/" + uid);
          try { await Store.remove("motsDePasse/" + uid); } catch (e) { /* rien à retirer */ }
          await journal(ctx, "utilisateur", u.login, "nouveau mot de passe (accès recréé)", { uid }, { uid: nuid });
          prompt("Nouveau mot de passe (à transmettre à la personne) :", np); render();
        });
        return;
      }
      if (b.dataset.a === "pwd") {
        const pwd = genPwd();
        if (!confirm(`Attribuer un nouveau mot de passe à ${u.nom} ?`)) return;
        Auth.resetPassword(u.login, pwd).then(async () => { await Store.set(`utilisateurs/${uid}/mustChange`, false); await Store.set("motsDePasse/" + uid, { login: u.login, mdp: pwd, modifieLe: nowIso(), par: ctx.user.nom }); await journal(ctx, "utilisateur", u.login, "réinitialisation mot de passe"); prompt("Mot de passe provisoire (à transmettre à la personne) :", pwd); render(); }).catch(e => toast(e.message, "err", 8000));
      }
    };
    $("#u-add").onclick = () => dialog(userForm({}, true), async () => {
      const f = new FormData(dlgForm), login = f.get("login").trim().toLowerCase();
      if (Object.values(users).some(u => u.login === login)) throw new Error("Cet identifiant existe déjà.");
      await createUser(login, f.get("nom").trim(), f.get("role"), formAteliers(), f.get("pwd"), String(f.get("email") || "").trim());
      toast(`Compte ${login} créé. Mot de passe : ${f.get("pwd")}`, "ok", 15000); render();
    });

    // import CSV / Excel : comptes + ateliers (désignation, N° de centres de charge YListOFFerm)
    let pending = [], groups = [], dupes = [], absents = [];
    const fold = x => String(x ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
    $("#u-file").onchange = async ev => {
      const file = ev.target.files[0]; if (!file) return;
      try {
        const { headers, rows } = await XL.read(file);
        const H = headers.map(fold);
        const col = (...n) => H.findIndex(x => n.some(y => x.includes(y)));
        const ci = { login: col("identifiant", "login"), nom: H.findIndex(x => x === "nom" || x.startsWith("nom ")), role: col("role"), des: col("designation"), at: H.findIndex(x => x.includes("atelier") && !x.includes("designation")), pwd: col("mot", "pass", "pwd"), mail: col("mail", "courriel") };
        if (ci.nom < 0) ci.nom = col("nom");
        if (ci.login < 0 || ci.pwd < 0) throw new Error("Colonnes « identifiant » et « mot_de_passe_provisoire » introuvables.");
        const existing = new Map(Object.entries(users).map(([uid, u]) => [u.login, { uid, u }]));
        // ateliers du fichier : une désignation = un groupe de centres de charge
        const gmap = new Map(), owner = new Map(); dupes = [];
        if (ci.des >= 0) for (const r of rows) {
          const lib = String(r[ci.des] ?? "").trim(), cs = String(r[ci.at] ?? "").split(/[|,;/]/).map(x => x.trim().toUpperCase()).filter(Boolean);
          if (!lib || !cs.length) continue;
          const g = gmap.get(fold(lib)) || { libelle: lib, centres: [] }; cs.forEach(c => { if (!g.centres.includes(c)) g.centres.push(c); }); gmap.set(fold(lib), g);
        }
        groups = [...gmap.values()].map(g => Object.assign(g, { code: App.codeAtelier(g.libelle, g.centres) }));
        for (const g of groups) for (const c of g.centres) { if (owner.has(c) && owner.get(c) !== g.code) dupes.push(c + " (" + owner.get(c) + " et " + g.code + ")"); owner.set(c, g.code); }
        pending = rows.map(r => {
          const login = String(r[ci.login] || "").trim().toLowerCase(), role = roleFrom(r[ci.role]);
          let ats;
          if (ci.des >= 0) { const g = gmap.get(fold(r[ci.des])); ats = g && role !== "admin" && role !== "planification" ? [g.code] : []; }
          else ats = String(r[ci.at] ?? "").split(/[|,;]/).map(x => x.trim()).filter(Boolean);
          const ex = existing.get(login), pwd = String(r[ci.pwd] ?? "").trim(), email = ci.mail >= 0 ? String(r[ci.mail] ?? "").trim() : "";
          let st = "nouveau";
          if (!login) st = "identifiant vide"; else if (!role) st = "rôle inconnu";
          else if (ex) st = "maj"; else if (pwd.length < 8) st = "mot de passe < 8 caractères";
          const p = { login, nom: String(r[ci.nom] || login).trim(), role, ats, pwd, email, st, ex, chg: [] };
          if (st === "maj") {
            const u = ex.u, cur = Object.keys(u.ateliers || {}).map(unK).sort().join(",");
            if (u.nom !== p.nom) p.chg.push("nom");
            if (ex.uid !== ctx.user.uid && u.role !== role) p.chg.push("rôle");
            if (cur !== [...ats].sort().join(",")) p.chg.push("atelier");
            if (email && email !== (u.email || "")) p.chg.push("e-mail");
            if (u.actif === false) p.chg.push("réactivé");
            // le mot de passe du compte connecté ne change pas à l'import (il se change par le lien « Mot de passe »)
            if (pwd && ex.uid !== ctx.user.uid && (!mdp[ex.uid] || mdp[ex.uid].mdp !== pwd)) p.chg.push(pwd.length < 8 ? "mot de passe < 8 caractères (ignoré)" : "mot de passe");
          }
          return p;
        }).filter(p => p.login);
        // comptes actifs absents du nouveau fichier
        const dansFichier = new Set(pending.map(p => p.login));
        absents = Object.entries(users).filter(([uid, u]) => !dansFichier.has(u.login) && u.actif !== false && uid !== ctx.user.uid && u.role !== "admin" && u.role !== "manager");
        const nNew = pending.filter(p => p.st === "nouveau").length, nMaj = pending.filter(p => p.st === "maj" && p.chg.length).length;
        const resp = code => pending.filter(p => p.role !== "manager" && p.ats.includes(code)).map(p => p.nom).join(", ");
        $("#u-preview").innerHTML = (groups.length ? `<h3 style="margin-top:14px">Ateliers du fichier (${groups.length})</h3>
          <div class="msg info">La liste des ateliers sera remplacée par ces ${groups.length} ateliers. Les ateliers absents du fichier sont supprimés, ou désactivés s'ils ont déjà des saisies.</div>
          ${dupes.length ? `<div class="msg err">Centres de charge en double : ${esc(dupes.join(" ; "))}. Corrigez le fichier avant l'import.</div>` : ""}
          <div class="tbl-wrap" style="max-height:300px"><table class="t"><thead><tr><th class="l">Désignation</th><th>Code</th><th class="l">N° centres de charge</th><th class="l">Superviseur</th></tr></thead><tbody>
          ${groups.map(g => `<tr><td class="l"><b>${esc(g.libelle)}</b></td><td>${esc(g.code)}</td><td class="l">${esc(g.centres.join(", "))}</td><td class="l">${esc(resp(g.code)) || '<span class="chip warn">aucun</span>'}</td></tr>`).join("")}</tbody></table></div>` : "")
          + `<h3 style="margin-top:14px">Comptes (${pending.length})</h3><div class="tbl-wrap" style="max-height:340px"><table class="t"><thead><tr><th>Identifiant</th><th>Nom</th><th>Rôle</th><th>Atelier</th><th>Statut</th></tr></thead><tbody>${pending.map(p => `<tr><td>${esc(p.login)}</td><td>${esc(p.nom)}</td><td>${esc(ROLES[p.role] || "?")}</td><td>${esc(p.ats.map(c => (groups.find(g => g.code === c) || {}).libelle || c).join(", "))}</td><td>${p.st === "nouveau" ? '<span class="chip ok">à créer</span>' : p.st === "maj" ? (p.chg.length ? `<span class="chip info">mis à jour : ${esc(p.chg.join(", "))}</span>` : '<span class="muted">inchangé</span>') : `<span class="chip err">${esc(p.st)}</span>`}</td></tr>`).join("")}</tbody></table></div>`
          + (absents.length ? `<h3 style="margin-top:14px">Comptes absents du fichier (${absents.length})</h3>
            <label style="display:flex;gap:6px;align-items:center"><input type="checkbox" id="u-off" checked style="min-height:0"> Les désactiver (ils ne pourront plus se connecter ; leurs saisies sont gardées)</label>
            <div class="muted">${absents.map(([, u]) => esc(u.nom) + " (" + esc(u.login) + ")").join(" · ")}</div>` : "");
        $("#u-go").textContent = `Importer : ${groups.length ? groups.length + " ateliers, " : ""}${nNew} compte(s) à créer, ${nMaj} à mettre à jour${absents.length ? ", " + absents.length + " absent(s)" : ""}`;
        $("#u-go").classList.toggle("hidden", !(nNew || nMaj || groups.length || absents.length) || dupes.length > 0);
      } catch (e) { toast(e.message, "err", 8000); }
    };
    // site X3 d'un groupe : le plus fréquent parmi ses centres dans YListOFFerm (si importé)
    async function sitesParCentre() {
      const out = {};
      try { await Ref.load(["ofencours"]); for (const r of Ref.data.ofs || []) { const c = r[2], st = r[8]; if (c && st) { out[c] = out[c] || {}; out[c][st] = (out[c][st] || 0) + 1; } } } catch (e) { }
      return out;
    }
    async function applyGroups() {
      const old = await Store.get("ateliers") || {}, used = new Set();
      if (ctx.campagne) { const [li, fi] = await Promise.all([Store.get(`campagnes/${ctx.campagne.id}/lignes`), Store.get(`campagnes/${ctx.campagne.id}/fiches`)]); Object.values(li || {}).forEach(l => used.add(l.atelier)); Object.values(fi || {}).forEach(f => used.add(f.atelier)); }
      const sites = await sitesParCentre(), next = {};
      groups.forEach((g, i) => {
        const prev = old[K(g.code)] || {}, cnt = {};
        g.centres.forEach(c => Object.entries(sites[c] || {}).forEach(([st, n]) => cnt[st] = (cnt[st] || 0) + n));
        next[K(g.code)] = { code: g.code, libelle: g.libelle, centres: g.centres, site: prev.site || Object.entries(cnt).sort((a, b) => b[1] - a[1]).map(x => x[0])[0] || "", ordre: i, actif: true,
          assemblage: typeof prev.assemblage === "boolean" ? prev.assemblage : g.centres.some(c => (APP_CONFIG.ATELIERS_ASSEMBLAGE || []).includes(c) || /ASS$/i.test(c)) };
      });
      let off = 0;
      for (const [k, a] of Object.entries(old)) if (!next[k] && used.has(a.code)) { next[k] = Object.assign({}, a, { actif: false, ordre: 500 + off++ }); }
      await Store.set("ateliers", next);
      await journal(ctx, "atelier", groups.map(g => g.code).join(", "), "liste remplacée par l'import des comptes", Object.keys(old), Object.keys(next));
      return { n: groups.length, off };
    }
    $("#u-go").onclick = async () => {
      $("#u-go").disabled = true;
      const errs = []; let nNew = 0, nMaj = 0, res = null;
      try { if (groups.length) { $("#u-prog").textContent = "Mise à jour des ateliers…"; res = await applyGroups(); } }
      catch (e) { toast("Ateliers : " + e.message, "err", 8000); $("#u-go").disabled = false; return; }
      const todo = pending.filter(p => p.st === "nouveau" || p.st === "maj"); let n = 0;
      for (const p of todo) {
        $("#u-prog").textContent = `Comptes ${++n} / ${todo.length}…`;
        const at = {}; p.ats.forEach(a => at[K(a)] = true);
        try {
          if (p.st === "nouveau") { await createUser(p.login, p.nom, p.role, at, p.pwd, p.email); nNew++; }
          else if (p.chg.length) {
            const { uid, u } = p.ex, role = uid === ctx.user.uid ? u.role : p.role;
            // mot de passe du fichier : il remplace l'ancien
            if (p.chg.includes("mot de passe")) {
              if (mdp[uid]) await Auth.setPasswordFor(p.login, mdp[uid].mdp, p.pwd);
              else if (Auth.canResetOthers) await Auth.resetPassword(p.login, p.pwd);
              else throw new Error("mot de passe non changé (mot de passe actuel inconnu : utilisez « Nouveau mot de passe »)");
              await Store.set("motsDePasse/" + uid, { login: p.login, mdp: p.pwd, modifieLe: nowIso(), par: ctx.user.nom });
              mdp[uid] = { mdp: p.pwd };
            }
            const nu = Object.assign({}, u, { nom: p.nom, role, ateliers: role === "admin" ? (u.ateliers || {}) : at, actif: true, mustChange: false });
            if (p.email) nu.email = p.email;
            await Store.set("utilisateurs/" + uid, nu); await journal(ctx, "utilisateur", p.login, "mise à jour (import) : " + p.chg.join(", "), u, nu); nMaj++;
          }
        } catch (e) { errs.push(p.login + " : " + e.message); }
      }
      let nOff = 0;
      if (absents.length && $("#u-off") && $("#u-off").checked) for (const [uid, u] of absents) {
        try { await Store.set(`utilisateurs/${uid}/actif`, false); await journal(ctx, "utilisateur", u.login, "désactivé (absent du fichier importé)"); nOff++; } catch (e) { errs.push(u.login + " : " + e.message); }
      }
      const msg = `${res ? res.n + " ateliers importés" + (res.off ? ` (${res.off} ancien(s) désactivé(s))` : "") + ", " : ""}${nNew} compte(s) créé(s), ${nMaj} mis à jour${nOff ? ", " + nOff + " désactivé(s)" : ""}.` + (errs.length ? ` Erreurs : ${errs.join(" ; ")}` : "");
      location.href = "admin.html?tab=utilisateurs&imp=" + encodeURIComponent(msg);
    };
    render();
  }

  // =================== ATELIERS ===================
  async function ateliers() {
    const render = async () => {
      const at = await Store.get("ateliers") || {}, users = await Store.get("utilisateurs") || {};
      const list = Object.entries(at).sort((a, b) => (a[1].ordre ?? 99) - (b[1].ordre ?? 99));
      $("#a-list").innerHTML = list.map(([k, a]) => {
        const resp = Object.values(users).filter(u => u.role === "responsable" && u.ateliers && u.ateliers[k]).map(u => u.nom).join(", ");
        return `<tr data-k="${esc(k)}"><td><strong>${esc(a.code)}</strong>${a.aCompleter ? ' <span class="chip warn">à compléter</span>' : ""}</td>
        <td><input data-f="libelle" value="${esc(a.libelle)}"></td><td><input data-f="centres" value="${esc((a.centres && a.centres.length ? a.centres : [a.code]).join(", "))}" style="width:230px"></td><td><input data-f="site" value="${esc(a.site || "")}" style="width:110px" placeholder="tous" title="Un ou plusieurs sites, séparés par des virgules">${a.siteAVerifier ? ' <span class="chip warn">à vérifier</span>' : ""}</td>
        <td>${esc(resp) || '<span class="muted">aucun</span>'}</td><td><input type="checkbox" data-f="actif" ${a.actif !== false ? "checked" : ""} style="min-height:0"></td>
        <td><input type="checkbox" data-f="inventaire" ${(typeof a.inventaire === "boolean" ? a.inventaire : !a.aCompleter) ? "checked" : ""} style="min-height:0" title="Décoché : l'atelier est retiré des flux de fabrication et ne bloque pas le recoupement"></td>
        <td><input type="checkbox" data-f="assemblage" ${(typeof a.assemblage === "boolean" ? a.assemblage : (a.centres && a.centres.length ? a.centres : [a.code]).some(c => (APP_CONFIG.ATELIERS_ASSEMBLAGE || []).includes(c) || /ASS$/i.test(c))) ? "checked" : ""} style="min-height:0" title="Fenêtre des composants à la saisie d'un article PF"></td>
        <td><button class="btn small" data-a="save">Enregistrer</button></td></tr>`;
      }).join("");
    };
    $("#a-list").onclick = async ev => {
      const b = ev.target.closest("button[data-a=save]"); if (!b) return;
      const tr = b.closest("tr"), k = tr.dataset.k, avant = await Store.get("ateliers/" + k);
      const centres = $("[data-f=centres]", tr).value.split(/[|,;/]/).map(x => x.trim().toUpperCase()).filter(Boolean);
      if (!centres.length) return toast("Indiquez au moins un N° de centre de charge.", "warn");
      const all = await Store.get("ateliers") || {}, sites = Ref.listeSites($("[data-f=site]", tr).value),
        commun = a2 => { const s2 = Ref.listeSites(a2.site); return !sites.length || !s2.length || s2.some(x => sites.includes(x)); },
        conflit = centres.filter(c => Object.entries(all).some(([k2, a2]) => k2 !== k && a2.actif !== false && !a2.aCompleter && commun(a2) && (a2.centres && a2.centres.length ? a2.centres : [a2.code]).includes(c)));
      if (conflit.length) return toast("Centre(s) déjà rattaché(s) à un autre atelier du même site : " + conflit.join(", "), "warn", 7000);
      const n = Object.assign({}, avant, { centres, libelle: $("[data-f=libelle]", tr).value.trim(), site: sites.join(", "), actif: $("[data-f=actif]", tr).checked, inventaire: $("[data-f=inventaire]", tr).checked, assemblage: $("[data-f=assemblage]", tr).checked, siteAVerifier: false, aCompleter: false });
      await Store.set("ateliers/" + k, n); await journal(ctx, "atelier", avant.code, "modification", avant, n); toast("Atelier enregistré.", "ok"); render();
    };
    $("#a-new").onsubmit = async ev => {
      ev.preventDefault();
      const code = $("#a-code").value.trim(); if (await Store.get("ateliers/" + K(code))) return toast("Ce code existe déjà.", "warn");
      const centres = ($("#a-centres").value || code).split(/[|,;/]/).map(x => x.trim().toUpperCase()).filter(Boolean);
      const a = { code, libelle: $("#a-lib").value.trim(), centres, site: Ref.listeSites($("#a-site").value).join(", "), actif: true, ordre: 100 + Date.now() % 1000 };
      await Store.set("ateliers/" + K(code), a); await journal(ctx, "atelier", code, "création", undefined, a); ev.target.reset(); toast("Atelier ajouté.", "ok"); render();
    };
    render();
  }

  // =================== RÉFÉRENTIELS ===================
  async function referentiels() {
    let curType = null, curSite = "", file = null, connus = [];
    const ANCIENS = { articles: "Articles", exclus: "Articles exclus", encours: "Stock encours X3", charge: "Encours de charge", ofencours: "YListOFFerm", gamme: "Gamme" };
    const SEUL = t => t === "ofencours";                 // un seul fichier pour tous les sites
    const render = async () => {
      const index = await Store.get("referentiels/index") || {}, P = Ref.SITE_PRINCIPAL, tous = new Set([P]), anciens = {};
      for (const t of Object.keys(ANCIENS)) { const m = await Store.get("referentiels/" + t + "/meta"); if (m) anciens[t] = m; }
      for (const t of Ref.ORDER) Object.keys(index[t] || {}).forEach(S => tous.add(unK(S)));
      if (!index.ofencours) Object.values(await Store.get("ateliers") || {}).forEach(a => Ref.listeSites(a.site).forEach(S => tous.add(S)));
      connus = [...tous].filter(S => /^[A-Z0-9]{2,6}$/.test(S)).sort((a, b) => (b === P) - (a === P) || a.localeCompare(b));
      const source = m => `Import du ${fmtDate(m.dateImport)}<br><small class="muted">${esc(m.fichier)} — ${esc(m.auteurNom)}</small>`;
      const btn = (a, t, S, txt, c = "") => `<button class="btn small ${c}" data-a="${a}" data-t="${t}"${S === null ? "" : ` data-s="${esc(S)}"`}>${txt}</button>`;
      const encore = t => t === "ofencours" ? !index.ofencours : t === "gamme" ? !(index.gamme || {})[K(P)] : t === "articles" || t === "exclus" ? !index.itmmaster : false;
      $("#r-list").innerHTML = Ref.ORDER.map(t => { const T = Ref.TYPES[t], ix = index[t] || {}, l = Object.entries(ix);
        const tete = `<tr class="r-type" data-type="${t}"><td colspan="4"><strong>${esc(T.label)}</strong> <small class="muted">${esc(T.usage)}</small></td><td class="row">${btn("imp", t, null, "Importer", "primary")}${btn("mod", t, null, "Modèle Excel")}</td></tr>`;
        if (SEUL(t)) return tete + (l.length ? `<tr data-ref="${t}"><td><b>Tous les sites</b><br><small class="muted">${l.length} site(s), colonne G</small></td><td>${source(l[0][1])}<br><small class="muted">${l.sort((a, b) => b[1].nbLignes - a[1].nbLignes).map(([S, m]) => `${esc(unK(S))} ${fmtN(m.nbLignes)}`).join(" · ")}</small></td><td>${fmtDay(l[0][1].dateExtraction)}</td><td class="n">${fmtN(l.reduce((n, [, m]) => n + m.nbLignes, 0))}</td><td class="row">${btn("sup", t, "*", "Supprimer")}</td></tr>`
          : `<tr data-ref="${t}"><td><b>Tous les sites</b></td><td><span class="chip warn">${anciens[t] ? "Ancien import encore utilisé" : "Non importé"}</span></td><td></td><td class="n">—</td><td></td></tr>`);
        return tete + connus.map(S => { const m = ix[K(S)], anc = t === "gamme" ? S === P && anciens.gamme : !l.length && (anciens.articles || anciens.exclus);
          return `<tr data-ref="${t}|${S}"><td><b>${esc(S)}</b></td><td>${m ? source(m) : anc ? '<span class="chip warn">Ancien import encore utilisé</span>' : '<span class="chip warn">Non importé</span>'}</td><td>${m ? fmtDay(m.dateExtraction) : ""}</td><td class="n">${m ? fmtN(m.nbLignes) + (m.nbPost !== undefined ? `<br><small class="muted">${fmtN(m.nbPost)} exclus</small>` : "") : "—"}</td>
            <td class="row">${t === "gamme" ? btn("imp", t, S, m ? "Remplacer" : "Importer") : ""}${m ? btn("sup", t, S, "Supprimer") : ""}</td></tr>`; }).join(""); }).join("");
      const inutiles = Object.keys(anciens).filter(t => !encore(t)), idxInutiles = ["articles", "exclus"].filter(t => index[t] && index.itmmaster);
      $("#r-anciens").innerHTML = inutiles.length || idxInutiles.length ? `<div class="msg info">Anciennes données qui ne sont plus utilisées : ${[...new Set([...inutiles, ...idxInutiles])].map(t => esc(ANCIENS[t])).join(", ")}. <button class="btn small" id="r-purge">Les supprimer de la base</button></div>` : "";
      if ($("#r-purge")) $("#r-purge").onclick = async () => {
        if (!confirm("Supprimer de la base les anciennes données inutilisées ? Les imports actuels ne sont pas touchés.")) return;
        try { for (const t of inutiles) await Store.remove("referentiels/" + t); for (const t of idxInutiles) { await Store.remove("referentiels/index/" + t); await Store.remove("referentiels/sites/" + t); }
          await journal(ctx, "referentiel", [...inutiles, ...idxInutiles].join(", "), "suppression des anciennes données inutilisées"); toast("Anciennes données supprimées.", "ok"); } catch (e) { toast(e.message, "err", 7000); }
        render();
      };
      const hist = Object.values(await Store.last("referentielsHistorique", 100) || {}).reverse();
      $("#r-hist").innerHTML = hist.map(x => `<tr><td>${fmtDate(x.dateImport)}</td><td>${esc((Ref.TYPES[x.type] || {}).label || ANCIENS[x.type] || x.type)}</td><td>${esc(x.site || "tous")}</td><td>${esc(x.fichier)}</td><td>${fmtDay(x.dateExtraction)}</td><td class="n">${fmtN(x.nbLignes)}</td><td class="n">${fmtN(x.nbRejets)}</td><td>${esc(x.auteurNom)}</td></tr>`).join("") || `<tr><td colspan="8" class="muted">Aucun import.</td></tr>`;
    };
    $("#r-list").onclick = async ev => {
      const b = ev.target.closest("button[data-a]"); if (!b) return;
      const t = b.dataset.t, T = Ref.TYPES[t], S = b.dataset.s || "";
      if (b.dataset.a === "mod") return XL.download("Modele_" + T.label.replace(/\W+/g, "_"), [{ name: T.label.slice(0, 30), rows: [T.fields.map(f => f.label)] }]);
      if (b.dataset.a === "sup") {
        if (!confirm(S === "*" ? `Supprimer « ${T.label} » pour tous les sites ?` : `Supprimer « ${T.label} » du site ${S} ? Les autres sites ne sont pas modifiés.`)) return;
        try { const p = S === "*" ? "" : "/" + K(S), m = S === "*" ? null : await Store.get(`referentiels/index/${t}${p}`);
          await Store.remove(`referentiels/index/${t}${p}`); await Store.remove(`referentiels/sites/${t}${p}`); await journal(ctx, "referentiel", t + " " + (S === "*" ? "tous les sites" : S), "suppression", m, null); toast("Import supprimé.", "ok"); }
        catch (e) { toast(e.message, "err", 7000); }
        return render();
      }
      curType = t; curSite = S; file = null;
      $("#r-panel").classList.remove("hidden"); $("#r-title").textContent = "Importer : " + T.label + (S ? " — site " + S : ""); $("#r-file").value = ""; $("#r-map").innerHTML = ""; $("#r-date").value = "";
      $("#r-panel").scrollIntoView({ behavior: "smooth" });
    };

    // ---------- import en masse ----------
    let lot = [], occupe = false;
    const siteBloc = x => x.type === "gamme" ? x.site : "";
    function controler(x) {
      x.built = null; x.err = "";
      if (!x.file) return;
      if (!x.type) { x.err = "Fichier non reconnu : choisissez son référentiel ou retirez-le."; return; }
      const T = Ref.TYPES[x.type], map = Ref.guessMapping(x.type, x.file.headers, x.file.rows), miss = T.fields.filter(f => f.req && map[f.k] === undefined);
      if (miss.length) { x.err = "Colonnes non trouvées : " + miss.map(f => f.label).join(", ") + ". Importez ce fichier avec le bouton « Importer » du référentiel pour associer les colonnes."; return; }
      if (x.type === "itmmaster" && map.site === undefined) { x.err = "Colonne Site non trouvée."; return; }
      if (x.type === "gamme" && map.site === undefined) {
        if (!x.site) { x.err = "Choisissez le site de cette gamme."; return; }
        if (x.sites.length && x.sites.some(S => S !== x.site)) { x.err = `Le fichier indique le site ${x.sites.join(", ")}, pas ${x.site}.`; return; }
      }
      x.built = Ref.buildRows(x.type, x.file, map, siteBloc(x));
      if (!x.built.rows.length) { x.built = null; x.err = "Aucune ligne valide."; }
      else if (!x.date) x.err = "Indiquez la date d'extraction.";
    }
    const pret = x => x.built && !x.err;
    function renderLot() {
      const n = lot.filter(pret).length;
      $("#m-list").innerHTML = lot.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Fichier</th><th>Référentiel</th><th>Site(s)</th><th>Date d'extraction</th><th class="n">Lignes</th><th>Contrôle</th><th></th></tr></thead><tbody>${lot.map((x, i) => {
        const S = x.built ? Object.entries(x.built.parSite).sort((a, b) => b[1].lignes - a[1].lignes) : [];
        return `<tr data-i="${i}"><td class="l">${esc(x.nom)}</td><td><select data-m="type" ${x.file ? "" : "disabled"}><option value="">— non reconnu —</option>${Ref.ORDER.map(t => `<option value="${t}" ${t === x.type ? "selected" : ""}>${esc(Ref.TYPES[t].label)}</option>`).join("")}</select></td>
          <td>${x.type === "gamme" ? `<input data-m="site" list="m-sites" maxlength="6" value="${esc(x.site)}" placeholder="ex. SO1" style="width:80px">` : S.map(s => esc(s[0])).join(", ")}</td>
          <td><input type="date" data-m="date" value="${esc(x.date)}"></td><td class="n">${x.built ? fmtN(x.built.rows.length) : "—"}</td>
          <td class="l">${x.err ? `<span class="chip ${x.file || x.lu ? "err" : ""}">${esc(x.err)}</span>` : x.built ? `<span class="chip ok">Prêt</span>${x.built.rejets.length ? ` <small class="muted">${fmtN(x.built.rejets.length)} ligne(s) rejetée(s)</small>` : ""}${x.type === "itmmaster" ? ` <small class="muted">${S.map(([a, p]) => `${esc(a)} : ${fmtN(p.post)} exclus`).join(" · ")}</small>` : ""}` : '<span class="muted">Lecture…</span>'}</td>
          <td><button class="btn small" data-m="x" title="Retirer ce fichier">✕</button></td></tr>`; }).join("")}</tbody></table></div><datalist id="m-sites">${connus.map(S => `<option>${esc(S)}</option>`).join("")}</datalist>` : "";
      $("#m-go").classList.toggle("hidden", !lot.length); $("#m-go").disabled = !n || occupe; $("#m-go").textContent = `Importer ${n > 1 ? "les " + n + " fichiers prêts" : n ? "le fichier prêt" : "(aucun fichier prêt)"}`;
    }
    async function ajouter(fichiers) {
      if (occupe) return; occupe = true;
      ateliersDB = await Store.get("ateliers") || {}; Ref.setAteliers(Object.values(ateliersDB));
      const neufs = [...fichiers].map(f => ({ f, nom: f.name, type: "", site: "", sites: [], date: "", err: "" })); lot.push(...neufs); renderLot();
      for (const x of neufs) {
        await new Promise(ok => setTimeout(ok, 30));            // laisse l'écran s'actualiser entre deux gros fichiers
        try { x.file = await XL.read(x.f, { toutesFeuilles: true }); const d = Ref.detecter(x.file); x.type = d.type; x.sites = d.sites; x.date = d.date; x.site = d.sites.length === 1 ? d.sites[0] : ""; controler(x); }
        catch (e) { x.lu = true; x.err = "Lecture impossible : " + e.message; }
        renderLot();
      }
      occupe = false; renderLot();
    }
    $("#m-file").onchange = ev => { const fs = [...ev.target.files]; ev.target.value = ""; ajouter(fs); };
    const zone = $("#m-zone");
    ["dragover", "dragenter"].forEach(e => zone.addEventListener(e, ev => { ev.preventDefault(); zone.classList.add("on"); }));
    ["dragleave", "drop"].forEach(e => zone.addEventListener(e, ev => { ev.preventDefault(); zone.classList.remove("on"); }));
    zone.addEventListener("drop", ev => ajouter(ev.dataTransfer.files));
    $("#m-list").onchange = ev => { const tr = ev.target.closest("tr[data-i]"); if (!tr) return; const x = lot[+tr.dataset.i], k = ev.target.dataset.m; x[k] = k === "site" ? ev.target.value.trim().toUpperCase() : ev.target.value; controler(x); renderLot(); };
    $("#m-list").onclick = ev => { if (ev.target.dataset.m !== "x" || occupe) return; lot.splice(+ev.target.closest("tr").dataset.i, 1); renderLot(); };
    $("#m-go").onclick = async () => {
      const prets = lot.filter(pret), absents = Object.keys((await Store.get("referentiels/index/ofencours")) || {}).map(unK).filter(S => !prets.some(x => x.type === "ofencours" && x.built.parSite[S]));
      if (prets.some(x => x.type === "ofencours") && absents.length && !confirm(`YListOFFerm remplace les OF de tous les sites. Sites absents du fichier, dont les OF seront retirés : ${absents.join(", ")}. Continuer ?`)) return;
      occupe = true; renderLot(); const faits = []; let extra = "";
      try {
        for (const t of Ref.ORDER) {
          const xs = prets.filter(x => x.type === t); if (!xs.length) continue;
          const vus = new Set(), rows = [], parSite = {}, cle = t === "itmmaster" ? l => l[xs[0].built.iS] + "|" + l[0] : l => JSON.stringify(l);
          for (const x of xs) for (const l of x.built.rows) { const k = cle(l); if (vus.has(k)) continue; vus.add(k); rows.push(l); }
          for (const x of xs) for (const [S, p] of Object.entries(x.built.parSite)) { const q = parSite[S] = parSite[S] || { noms: [], date: "", rejets: 0, post: 0, immediat: 0, autres: 0 }; q.noms.push(x.nom); q.date = x.date > q.date ? x.date : q.date; q.rejets += x.built.rejets.length; q.post += p.post; q.immediat += p.immediat; q.autres += p.autres; }
          extra += await enregistrer(t, rows, xs[0].built.iS, parSite, (S, i, n) => $("#m-prog").textContent = `${Ref.TYPES[t].label} : ${S} (${i} / ${n})…`);
          faits.push(...xs);
        }
        toast(`${faits.length} fichier(s) importé(s).${extra}`, "ok", 9000);
      } catch (e) { toast("Import interrompu : " + e.message, "err", 9000); }
      lot = lot.filter(x => !faits.includes(x)); occupe = false; $("#m-prog").textContent = ""; await render(); renderLot();
    };
    // Enregistre un référentiel site par site. YListOFFerm : les sites absents du fichier sont retirés
    async function enregistrer(type, rows, iS, parSite, avance) {
      const sites = Object.keys(parSite).sort(), index = await Store.get(`referentiels/index/${type}`) || {}, quand = nowIso(); let i = 0;
      for (const S of sites) {
        const p = parSite[S], lg = rows.filter(l => l[iS] === S), nom = p.noms.join(" + "); avance(S, ++i, sites.length);
        const meta = Object.assign({ type, site: S, fichier: nom.length > 300 ? nom.slice(0, 297) + "…" : nom, dateExtraction: p.date, dateImport: quand, auteur: ctx.user.uid, auteurNom: ctx.user.nom, nbLignes: lg.length, nbRejets: p.rejets }, type === "itmmaster" ? { nbPost: p.post, nbImmediat: p.immediat, nbAutres: p.autres } : {});
        await Store.set(`referentiels/sites/${type}/${K(S)}`, JSON.stringify(lg));
        await Store.set(`referentiels/index/${type}/${K(S)}`, meta);
        await Store.push("referentielsHistorique", meta);
        await journal(ctx, "referentiel", type + " " + S, "import", index[K(S)] || null, meta);
      }
      if (SEUL(type)) for (const k of Object.keys(index)) if (!parSite[unK(k)]) { await Store.remove(`referentiels/index/${type}/${k}`); await Store.remove(`referentiels/sites/${type}/${k}`); await journal(ctx, "referentiel", type + " " + unK(k), "site absent du nouveau fichier : retiré", index[k], null); }
      if (type !== "ofencours") return "";
      const added = await syncAteliers(rows); return added.length ? ` ${added.length} atelier(s) ajouté(s) : à compléter dans l'onglet Ateliers.` : "";
    }
    $("#r-cancel").onclick = () => { $("#r-panel").classList.add("hidden"); curType = null; };
    $("#r-file").onchange = async ev => {
      const fs = [...ev.target.files]; if (!fs.length) return;
      $("#r-map").innerHTML = `<p class="muted">Lecture ${fs.length > 1 ? "des " + fs.length + " fichiers" : "du fichier"}…</p>`;
      try { file = await XL.readMany(fs, { toutesFeuilles: true }); file.name = fs.length > 1 ? fs.length + " fichiers : " + fs.map(f => f.name).join(" + ") : fs[0].name; } catch (e) { $("#r-map").innerHTML = `<div class="msg err">${esc(e.message)}</div>`; return; }
      const T = Ref.TYPES[curType], map = Ref.guessMapping(curType, file.headers, file.rows);
      // exemple de valeur de chaque colonne : utile quand les en-têtes ne sont pas au-dessus de leurs données (exports Crystal)
      const ex = i => { const r = file.rows.find(r => r[i] !== "" && r[i] !== undefined && r[i] !== null); return r ? String(r[i]).slice(0, 24) : ""; };
      const ncol = Math.max(file.headers.length, ...file.rows.slice(0, 50).map(r => r.length));
      const lettre = i => (i >= 26 ? String.fromCharCode(64 + Math.floor(i / 26)) : "") + String.fromCharCode(65 + i % 26);
      const opts = sel => `<option value="">— aucune —</option>` + Array.from({ length: ncol }, (_, i) => `<option value="${i}" ${sel === i ? "selected" : ""}>${esc("Colonne " + lettre(i) + " · " + (String(file.headers[i] || "").replace(/\s+/g, " ").trim() || "—") + (ex(i) ? " — ex. " + ex(i) : ""))}</option>`).join("");
      const fe = file.feuilles || [], multi = fe.length > 1, fi = file.fichiers || [];
      const fichiersTxt = fi.length > 1 ? `<div class="msg info">${fi.length} fichiers mis bout à bout : ${fi.map(x => x.retenu ? `<b>${esc(x.nom)}</b> ${fmtN(x.lignes)} lignes${x.manquantes && x.manquantes.length ? ` <span class="chip warn">colonnes absentes : ${esc(x.manquantes.join(", "))}</span>` : ""}` : `${esc(x.nom)} ignoré (${esc(x.motif)})`).join(" · ")}. Les lignes identiques présentes dans plusieurs fichiers ne sont gardées qu'une fois.</div>` : "";
      const feuillesTxt = multi && fi.length <= 1 ? `<div class="msg info">${fe.length} feuilles dans le fichier : ${fe.map(x => x.retenue ? `<b>${esc(x.nom)}</b> ${fmtN(x.lignes)} lignes${x.suite ? " (suite sans en-têtes)" : ""}` : `${esc(x.nom)} ignorée (${esc(x.motif)})`).join(" · ")}.</div>` : "";
      $("#r-map").innerHTML = `${fichiersTxt}${feuillesTxt}<p>${fmtN(file.rows.length)} lignes lues${fi.length > 1 ? ` dans ${fi.filter(x => x.retenu).length} fichiers` : multi ? ` sur ${fe.filter(x => x.retenue).length} feuille(s)` : ""}, ${file.headers.length} colonnes. Associez chaque champ à une colonne du fichier :</p>
        <div class="grid" style="grid-template-columns:repeat(auto-fill,minmax(220px,1fr))">${T.fields.map(f => `<label class="f">${esc(f.label)}${f.req ? " *" : ""}<select data-k="${f.k}">${opts(map[f.k])}</select></label>`).join("")}</div>
        <div class="row" style="margin-top:12px;gap:10px;align-items:flex-end"><label class="f">Site de ce fichier *<select id="r-site"></select></label><label class="f hidden" id="r-site-new-l">Code du site<input id="r-site-new" maxlength="6" style="width:90px" placeholder="ex. SO1"></label><span class="muted" id="r-site-info"></span></div>
        <div id="r-prev" style="margin-top:12px"></div>`;
      // site annoncé dans l'en-tête du fichier (gamme : « Borne de site du : SO1 au : SO1 »)
      const annonces = Ref.sitesAnnonces(file); if (!$("#r-date").value) $("#r-date").value = Ref.dateExtraction(file);
      file.annonce = annonces;
      $("#r-site-info").textContent = annonces.length ? "Site indiqué dans le fichier : " + annonces.join(", ") : "";
      const choix = [...new Set([...connus, ...annonces, ...(curSite ? [curSite] : [])])], col = map.site !== undefined;
      $("#r-site").innerHTML = '<option value="">— choisir —</option><option value="*">Selon la colonne Site du fichier</option>' + choix.map(S => `<option>${esc(S)}</option>`).join("") + '<option value="+">Autre site…</option>';
      $("#r-site").value = curSite || (col ? "*" : annonces.length === 1 ? annonces[0] : "");
      $("#r-site-new").oninput = preview;
      if (SEUL(curType) || (curType === "itmmaster" && col)) { $("#r-site").value = "*"; $("#r-site").closest("label").classList.add("hidden"); $("#r-site-info").textContent = "Site de chaque ligne : colonne Site du fichier."; }
      $$("#r-map select").forEach(s => s.onchange = preview); preview();
    };
    let built = null, ateliersDB = {};
    // Résumé spécifique à YListOFFerm : situations écartées, OF, centres de charge, composants
    function ofSummary() {
      const d = Ref.deriveOF(built.rows), ofs = new Set(d.ofs.map(r => r[0])), centres = new Set(d.ofs.map(r => r[2]));
      const nouveaux = nouveauxCentres(d.ofs).map(([c, S]) => `${c} (${S})`).sort();
      const ign = Object.entries(built.ignores || {}).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${esc(k)} : ${fmtN(v)}`).join(" · ");
      const enc = new Set((APP_CONFIG.SITUATIONS_OF || ["En cours"]).map(x => x.toLowerCase()));
      const kept = Object.entries(built.kept || {}).sort((a, b) => b[1] - a[1]);
      const ke = kept.filter(([k]) => enc.has(String(k).toLowerCase())).map(([k, v]) => `${esc(k)} : ${fmtN(v)}`).join(" · ");
      const rq = APP_CONFIG.REMARQUES_SITUATION_OF || {}, acc = new Set(Object.keys(rq).map(x => x.toLowerCase()));
      const autres = kept.filter(([k]) => !enc.has(String(k).toLowerCase()));
      const kh = autres.filter(([k]) => acc.has(String(k).toLowerCase())).map(([k, v]) => `${esc(k)} : ${fmtN(v)} (remarque « ${esc(rq[Object.keys(rq).find(x => x.toLowerCase() === String(k).toLowerCase())])} »)`).join(" · ");
      const kr = autres.filter(([k]) => !acc.has(String(k).toLowerCase())).map(([k, v]) => `${esc(k)} : ${fmtN(v)}`).join(" · ");
      return `<div class="msg info">Liste déroulante et OF attendus : <b>${ke || "aucune ligne en cours"}</b> lignes. Acceptées en saisie manuelle avec une remarque : ${kh || "aucune"}. Refusées comme un OF inexistant (ligne supprimée) : ${kr || "aucune"}${built.doublons ? ` · doublons fusionnés : ${fmtN(built.doublons)}` : ""}. Un OF absent du fichier est aussi refusé.<br>
        Résultat : <b>${fmtN(ofs.size)}</b> OF en cours, <b>${fmtN(d.hors.length)}</b> OF soldés ou clos (acceptés avec remarque), <b>${fmtN(d.refus.length)}</b> OF refusés, <b>${fmtN(d.ofs.length)}</b> couples OF / centre de charge, <b>${fmtN(new Set(d.comps.map(c => c[0])).size)}</b> OF avec composants (${fmtN(d.comps.length)} composants), <b>${fmtN(centres.size)}</b> centres de charge.
        ${nouveaux.length ? `<br>Centres de charge rattachés à aucun atelier, ajoutés à l'import comme ateliers « à compléter » (à regrouper ou désactiver dans l'onglet Ateliers) : ${esc(nouveaux.join(", "))}.` : ""}</div>`;
    }
    // Résumé de la gamme : flux de fabrication par article
    function gammeSummary() {
      const today = new Date(); today.setHours(0, 0, 0, 0);
      const dOf = v => typeof v === "number" ? (v > 1 ? new Date(Math.round((v - 25569) * 86400000)) : null) : null;
      const g = new Map(); let perimees = 0;
      for (const [a, op, at, fin, S] of built.rows) { const d = dOf(fin); if (d && d < today) { perimees++; continue; } if (!g.has(a)) g.set(a, []); g.get(a).push([Number(op) || 0, Ref.grp(String(at).trim(), S)]); }
      const flux = new Map();
      for (const [a, l] of g) { const ats = []; l.sort((x, y) => x[0] - y[0]).forEach(([, at]) => { if (!ats.includes(at)) ats.push(at); }); const k = ats.map(x => nomAt(x)).join(" → "); flux.set(k, (flux.get(k) || 0) + 1); }
      const top = [...flux].sort((a, b) => b[1] - a[1]).slice(0, 8);
      return `<div class="msg info"><b>${fmtN(g.size)}</b> articles, <b>${fmtN(flux.size)}</b> flux de fabrication distincts${perimees ? ` · ${fmtN(perimees)} lignes de gamme périmées écartées` : ""}. Article : colonne A, atelier : colonne F (code atelier). Un OF en cours prend le flux de son article ; un article absent de la gamme de son site garde le centre de charge de l'OF.<br>
        Flux les plus fréquents : ${top.map(([k, n]) => `${esc(k)} (${fmtN(n)})`).join(" · ")}</div>`;
    }
    const nomAt = c => { const a = Object.values(ateliersDB).find(x => x.code === c); return a ? App.labelAtelier(a) : c; };
    // couples (centre de charge, site) qui n'ont pas d'atelier : N° d'un autre site, ou centre inconnu
    function nouveauxCentres(ofs) {
      const vus = new Map(); for (const r of ofs) if (r[2]) vus.set(r[2] + "|" + (r[8] || ""), [r[2], r[8] || ""]);
      const codes = new Set(Object.values(ateliersDB).map(a => a.code));
      return [...vus.values()].filter(([c, S]) => !codes.has(Ref.grp(c, S)));
    }
    // Ajoute les centres de charge sans atelier sur leur site ; complète le site X3 manquant
    async function syncAteliers(rows) {
      ateliersDB = await Store.get("ateliers") || {}; Ref.setAteliers(Object.values(ateliersDB));
      const ofs = Ref.deriveOF(rows).ofs, upd = {}, added = []; let ordre = 200;
      for (const [k, a] of Object.entries(ateliersDB)) if (!Ref.listeSites(a.site).length) {
        const cs = a.centres && a.centres.length ? a.centres : [a.code], n = {}; for (const r of ofs) if (r[8] && cs.includes(r[2])) n[r[8]] = (n[r[8]] || 0) + 1;
        const st = Object.entries(n).sort((x, y) => y[1] - x[1]).map(x => x[0])[0]; if (st) { a.site = st; upd[k + "/site"] = st; }
      }
      Ref.setAteliers(Object.values(ateliersDB));
      const ass = c => (APP_CONFIG.ATELIERS_ASSEMBLAGE || []).includes(c) || /ASS$/i.test(c);
      for (const [c, S] of nouveauxCentres(ofs)) {
        const code = Ref.grp(c, S), propre = code !== c; if (added.includes(code)) continue;
        upd[K(code)] = { code, libelle: propre ? `${c} ${S}` : c, centres: [c], site: /^[A-Z]/i.test(c) && !propre ? "" : S, actif: true, ordre: ordre++, aCompleter: true, assemblage: ass(c) }; added.push(code);
        ateliersDB[K(code)] = upd[K(code)]; Ref.setAteliers(Object.values(ateliersDB));
      }
      if (Object.keys(upd).length) { await Store.update("ateliers", upd); await journal(ctx, "atelier", added.join(", ") || "sites", "mise à jour depuis YListOFFerm", undefined, upd); }
      return added;
    }
    async function preview() {
      ateliersDB = await Store.get("ateliers") || {}; Ref.setAteliers(Object.values(ateliersDB));
      const T = Ref.TYPES[curType], mapping = {}; $$("#r-map select[data-k]").forEach(s => mapping[s.dataset.k] = s.value === "" ? "" : +s.value);
      const miss = T.fields.filter(f => f.req && mapping[f.k] === "");
      if (miss.length) { $("#r-prev").innerHTML = `<div class="msg warn">Champs obligatoires sans colonne : ${esc(miss.map(f => f.label).join(", "))}</div>`; built = null; return; }
      const choix = $("#r-site").value, col = mapping.site !== "" && mapping.site !== undefined, neuf = $("#r-site-new").value.trim().toUpperCase();
      $("#r-site-new-l").classList.toggle("hidden", choix !== "+");
      const non = t => { $("#r-prev").innerHTML = `<div class="msg warn">${t}</div>`; built = null; };
      if (!choix || (choix === "+" && !/^[A-Z0-9]{2,6}$/.test(neuf))) return non("Indiquez le site de production de ce fichier.");
      if (choix === "*" && !col) return non("Ce fichier n'a pas de colonne Site associée : choisissez le site auquel il appartient.");
      const site = choix === "*" ? "" : choix === "+" ? neuf : choix;
      if (site && !col && (file.annonce || []).length && file.annonce.some(x => x !== site)) return non(`Le fichier indique le site ${esc(file.annonce.join(", "))}, pas ${esc(site)} : choisissez le bon site${file.annonce.length > 1 ? ", et importez un fichier par site" : ""}.`);
      built = Ref.buildRows(curType, file, mapping, site);
      const sites = Object.entries(built.parSite).sort((a, b) => b[1].lignes - a[1].lignes), ex = curType === "itmmaster";
      const resume = sites.map(([S, p]) => `<b>${esc(S)}</b> : ` + (ex ? `${fmtN(p.lignes)} articles dont ${fmtN(p.post)} post-consommation (exclus) et ${fmtN(p.immediat)} immédiat${p.autres ? `, ${fmtN(p.autres)} autres types` : ""}` : `${fmtN(p.lignes)} lignes`)).join(" · ");
      const autres = Object.entries(built.ignores || {}).filter(([k]) => ex && k).map(([k, n]) => `« ${esc(k)} » (${fmtN(n)})`).join(", ");
      const total = sites.reduce((n, [, p]) => n + p.lignes, 0);
      $("#r-prev").innerHTML = `<div class="tbl-wrap"><table class="t"><thead><tr>${T.fields.map(f => `<th>${esc(f.label)}</th>`).join("")}</tr></thead><tbody>${built.rows.slice(0, 5).map(r => `<tr>${r.map(v => `<td>${esc(v)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>
        <p><strong>${fmtN(built.rows.length)}</strong> lignes valides, <strong>${fmtN(built.rejets.length)}</strong> rejetées${built.autresSites ? `, ${fmtN(built.autresSites)} d'autres sites ignorées` : ""}.${built.rejets.length ? " Exemples : " + esc(built.rejets.slice(0, 5).map(r => ((file.fichiers && file.fichiers.length > 1) || (file.feuilles && file.feuilles.length > 1) ? "" : "ligne ") + r.ligne + " (" + r.motif + ")").join(" ; ")) : ""}</p>
        <div class="msg info">Sites mis à jour — ${resume || "aucun"}. ${SEUL(curType) ? "Ce fichier remplace les OF de tous les sites." : "Les autres sites ne sont pas modifiés."}${autres ? `<br>Types ni « Post-consommation » ni « Immédiat », traités comme à inventorier : ${autres}.` : ""}</div>
        ${curType === "ofencours" ? ofSummary() : curType === "gamme" ? gammeSummary() : ""}
        <button class="btn primary" id="r-ok">Importer pour ${esc(sites.map(x => x[0]).join(", "))} (${fmtN(total)} lignes)</button>`;
      $("#r-ok").onclick = async () => {
        if (!$("#r-date").value) return toast("Indiquez la date d'extraction X3.", "warn");
        if (!built.rows.length) return toast("Aucune ligne valide.", "warn");
        $("#r-ok").disabled = true; $("#r-ok").textContent = "Enregistrement…";
        const parSite = Object.fromEntries(sites.map(([S, p]) => [S, Object.assign({}, p, { noms: [file.name], date: $("#r-date").value, rejets: built.rejets.length })]));
        try {
          const extra = await enregistrer(curType, built.rows, built.iS, parSite, S => $("#r-ok").textContent = `Enregistrement ${S}…`);
          toast(`${T.label} : ${fmtN(total)} lignes importées pour ${sites.map(x => x[0]).join(", ")}.${extra}`, "ok", 9000);
          $("#r-panel").classList.add("hidden"); render();
        } catch (e) { toast("Import impossible : " + e.message, "err", 8000); $("#r-ok").disabled = false; }
      };
    }
    render();
  }

  // =================== JOURNAL ===================
  async function journalTab() {
    const data = Object.values(await Store.last("journal", 3000) || {}).reverse();
    const short = s => { if (!s) return ""; try { const o = JSON.parse(s); if (o && typeof o === "object") return Object.entries(o).filter(([k]) => !["auteur", "par", "creePar", "fiche"].includes(k)).map(([k, v]) => k + ": " + (typeof v === "object" ? JSON.stringify(v) : v)).join(" · "); return String(o); } catch (e) { return s; } };
    const filt = () => { const e = $("#j-ent").value, q = $("#j-q").value.trim().toLowerCase(); return data.filter(x => (!e || x.entite === e) && (!q || JSON.stringify(x).toLowerCase().includes(q))); };
    const render = () => { const f = filt(); $("#j-count").textContent = `${fmtN(f.length)} entrée(s) (3 000 dernières)`;
      $("#j-list").innerHTML = f.slice(0, 500).map(x => `<tr><td style="white-space:nowrap">${fmtDate(x.date)}</td><td>${esc(x.auteurNom)}</td><td>${esc(x.entite)}</td><td>${esc(x.action)}</td><td>${esc(x.id)}</td><td style="max-width:320px"><small>${esc(short(x.avant))}</small></td><td style="max-width:320px"><small>${esc(short(x.apres))}</small></td></tr>`).join("") || `<tr><td colspan="7" class="muted">Aucune entrée.</td></tr>`; };
    $("#j-ent").onchange = render; $("#j-q").oninput = render;
    $("#j-xlsx").onclick = () => XL.download("Journal_" + App.stamp(), [{ name: "Journal", rows: [["Date", "Auteur", "Entité", "Action", "Identifiant", "Campagne", "Avant", "Après"], ...filt().map(x => [fmtDate(x.date), x.auteurNom, x.entite, x.action, x.id, x.campagne, short(x.avant), short(x.apres)])] }]);
    render();
  }

  openTab(App.param("tab") || "campagnes");
})();

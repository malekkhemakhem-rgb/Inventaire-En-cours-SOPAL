/* Administration : campagnes, utilisateurs, ateliers, référentiels X3, journal */
(async function () {
  const { $, $$, esc, fmtDate, fmtDay, fmtN, fmtQ, nowIso, toast, journal, ROLES } = App;
  const ctx = await App.boot({ page: "admin", roles: ["admin", "planification"] });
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
    if (s.startsWith("admin")) return "admin"; if (s.startsWith("planif")) return "planification";
    if (s.startsWith("resp")) return "responsable"; if (s.startsWith("compt")) return "compteur"; return "";
  }
  function userForm(u = {}, withPwd) {
    const at = new Set(Object.keys(u.ateliers || {}).map(unK));
    return `<h3 style="margin-top:0">${u.login ? "Modifier " + esc(u.login) : "Créer un compte"}</h3>
      <div style="display:grid;gap:10px">
      ${u.login ? "" : `<label class="f">Identifiant (prenom.nom)<input name="login" required pattern="[a-z0-9._\\-]+"></label>`}
      <label class="f">Nom affiché<input name="nom" required value="${esc(u.nom || "")}"></label>
      <label class="f">Adresse e-mail (pour le mail d'accès)<input name="email" type="email" value="${esc(u.email || "")}" placeholder="prenom.nom@sopal.com"></label>
      <label class="f">Rôle<select name="role">${Object.entries(ROLES).map(([k, v]) => `<option value="${k}" ${u.role === k ? "selected" : ""}>${v}</option>`).join("")}</select></label>
      <div class="f">Ateliers<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:4px;max-height:200px;overflow:auto;color:var(--ink)">${ctx.ateliers.map(a => `<label style="display:flex;gap:5px;align-items:center"><input type="checkbox" name="at" value="${esc(a.code)}" ${at.has(a.code) ? "checked" : ""} style="min-height:0">${esc(a.code)}</label>`).join("")}</div></div>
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
        absents = Object.entries(users).filter(([uid, u]) => !dansFichier.has(u.login) && u.actif !== false && uid !== ctx.user.uid && u.role !== "admin");
        const nNew = pending.filter(p => p.st === "nouveau").length, nMaj = pending.filter(p => p.st === "maj" && p.chg.length).length;
        const resp = code => pending.filter(p => p.ats.includes(code)).map(p => p.nom).join(", ");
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
        <td><input data-f="libelle" value="${esc(a.libelle)}"></td><td><input data-f="centres" value="${esc((a.centres && a.centres.length ? a.centres : [a.code]).join(", "))}" style="width:230px"></td><td><input data-f="site" value="${esc(a.site || "")}" style="width:80px">${a.siteAVerifier ? ' <span class="chip warn">à vérifier</span>' : ""}</td>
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
      const all = await Store.get("ateliers") || {}, conflit = centres.filter(c => Object.entries(all).some(([k2, a2]) => k2 !== k && a2.actif !== false && (a2.centres && a2.centres.length ? a2.centres : [a2.code]).includes(c)));
      if (conflit.length) return toast("Centre(s) déjà rattaché(s) à un autre atelier : " + conflit.join(", "), "warn", 7000);
      const n = Object.assign({}, avant, { centres, libelle: $("[data-f=libelle]", tr).value.trim(), site: $("[data-f=site]", tr).value.trim().toUpperCase(), actif: $("[data-f=actif]", tr).checked, inventaire: $("[data-f=inventaire]", tr).checked, assemblage: $("[data-f=assemblage]", tr).checked, siteAVerifier: false, aCompleter: false });
      await Store.set("ateliers/" + k, n); await journal(ctx, "atelier", avant.code, "modification", avant, n); toast("Atelier enregistré.", "ok"); render();
    };
    $("#a-new").onsubmit = async ev => {
      ev.preventDefault();
      const code = $("#a-code").value.trim(); if (await Store.get("ateliers/" + K(code))) return toast("Ce code existe déjà.", "warn");
      const centres = ($("#a-centres").value || code).split(/[|,;/]/).map(x => x.trim().toUpperCase()).filter(Boolean);
      const a = { code, libelle: $("#a-lib").value.trim(), centres, site: $("#a-site").value.trim().toUpperCase(), actif: true, ordre: 100 + Date.now() % 1000 };
      await Store.set("ateliers/" + K(code), a); await journal(ctx, "atelier", code, "création", undefined, a); ev.target.reset(); toast("Atelier ajouté.", "ok"); render();
    };
    render();
  }

  // =================== RÉFÉRENTIELS ===================
  async function referentiels() {
    let curType = null, file = null;
    const v1vide = t => !(((window.REF_INITIAL || {})[t] || (window.REF_INITIAL || {}).ofs || { rows: [] }).rows || []).length;
    const render = async () => {
      const metas = {}; for (const t of Ref.ORDER) metas[t] = await Store.get("referentiels/" + t + "/meta");
      await Ref.loadInitial();
      $("#r-list").innerHTML = Ref.ORDER.map(t => { const m = metas[t], T = Ref.TYPES[t];
        return `<tr><td><strong>${esc(T.label)}</strong></td><td>${esc(T.usage)}</td><td>${m ? `Import du ${fmtDate(m.dateImport)}<br><small class="muted">${esc(m.fichier)} — ${esc(m.auteurNom)}</small>` : t === "charge" || t === "gamme" ? `<span class="chip warn">Non importé</span><br><small class="muted">${t === "gamme" ? "Nécessaire au recoupement par flux" : "Facultatif"}</small>` : v1vide(t) ? '<span class="chip warn">Non importé</span>' : "Données intégrées de la v1"}</td>
          <td>${m ? fmtDay(m.dateExtraction) : t === "charge" || t === "gamme" || v1vide(t) ? "" : '<span class="chip warn">inconnue</span>'}</td><td class="n">${m ? fmtN(m.nbLignes) : t === "charge" || t === "gamme" ? "—" : fmtN((REF_INITIAL[t] || REF_INITIAL.ofs).rows.length)}</td>
          <td class="row" style="gap:6px"><button class="btn small primary" data-a="imp" data-t="${t}">Importer</button><button class="btn small" data-a="mod" data-t="${t}">Modèle Excel</button>${m ? `<button class="btn small" data-a="v1" data-t="${t}">${t === "charge" || t === "gamme" || v1vide(t) ? "Supprimer l'import" : "Revenir à la v1"}</button>` : ""}</td></tr>`; }).join("");
      const hist = Object.values(await Store.last("referentielsHistorique", 100) || {}).reverse();
      $("#r-hist").innerHTML = hist.map(x => `<tr><td>${fmtDate(x.dateImport)}</td><td>${esc((Ref.TYPES[x.type] || {}).label || x.type)}</td><td>${esc(x.fichier)}</td><td>${fmtDay(x.dateExtraction)}</td><td class="n">${fmtN(x.nbLignes)}</td><td class="n">${fmtN(x.nbRejets)}</td><td>${esc(x.auteurNom)}</td></tr>`).join("") || `<tr><td colspan="7" class="muted">Aucun import.</td></tr>`;
    };
    $("#r-list").onclick = async ev => {
      const b = ev.target.closest("button[data-a]"); if (!b) return;
      const t = b.dataset.t, T = Ref.TYPES[t];
      if (b.dataset.a === "mod") return XL.download("Modele_" + T.label.replace(/\W+/g, "_"), [{ name: T.label, rows: [T.fields.map(f => f.label)] }]);
      if (b.dataset.a === "v1") {
        if (!confirm(t === "charge" || t === "gamme" || v1vide(t) ? `Supprimer l'import « ${T.label} » ?` + (t === "charge" ? " Les OF attendus par atelier seront de nouveau pris de YListOFFerm." : "") : t === "charge" ? `Supprimer l'import « ${T.label} » ? Les OF attendus par atelier seront de nouveau pris de YListOFFerm.` : `Supprimer l'import « ${T.label} » et revenir aux données de la v1 ?`)) return;
        const m = await Store.get("referentiels/" + t + "/meta"); await Store.remove("referentiels/" + t); await journal(ctx, "referentiel", t, "retour aux données v1", m, null); render(); return;
      }
      curType = t; file = null;
      $("#r-panel").classList.remove("hidden"); $("#r-title").textContent = "Importer : " + T.label; $("#r-file").value = ""; $("#r-map").innerHTML = ""; $("#r-date").value = "";
      $("#r-panel").scrollIntoView({ behavior: "smooth" });
    };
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
        <div id="r-prev" style="margin-top:12px"></div>`;
      $$("#r-map select").forEach(s => s.onchange = preview); preview();
    };
    let built = null, ateliersDB = {};
    // Résumé spécifique à YListOFFerm : situations écartées, OF, centres de charge, composants
    function ofSummary() {
      const d = Ref.deriveOF(built.rows), ofs = new Set(d.ofs.map(r => r[0])), centres = new Set(d.ofs.map(r => r[2]));
      const couverts = new Set(Object.values(ateliersDB).filter(a => a.actif !== false).flatMap(a => a.centres && a.centres.length ? a.centres : [a.code]));
      const nouveaux = [...centres].filter(c => !couverts.has(c)).sort();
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
    // Résumé spécifique à l'encours de charge : OF par atelier, quantités présentes, exemple de calcul
    let ylistOF = null;
    function chargeSummary() {
      const ops = Ref.deriveCharge(built.rows), ofs = new Map(), centres = new Set();
      for (const [O, A, c, op, poste, prevue, rest, pres] of ops) {
        if (!ofs.has(O)) ofs.set(O, { A, prevue, ops: [], at: new Map() });
        const e = ofs.get(O); e.ops.push({ c, op, poste, rest, pres }); centres.add(c);
        if (pres > 0) e.at.set(c, (e.at.get(c) || 0) + pres);
      }
      const multi = [...ofs.values()].filter(e => new Set(e.ops.map(o => o.c)).size > 1).length;
      const couples = [...ofs.values()].reduce((s, e) => s + e.at.size, 0), sansPres = [...ofs.values()].filter(e => !e.at.size).length;
      const couverts = new Set(Object.values(ateliersDB).filter(a => a.actif !== false).flatMap(a => a.centres && a.centres.length ? a.centres : [a.code]));
      const nouveaux = [...centres].filter(c => c && !couverts.has(c)).sort();
      const ign = Object.entries(built.ignores || {}).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${esc(k)} : ${fmtN(v)}`).join(" · ");
      const ylSans = ylistOF ? [...ylistOF].filter(O => !ofs.has(O)).length : null, horsYl = ylistOF ? [...ofs.keys()].filter(O => !ylistOF.has(O)).length : null;
      // exemple : l'OF en cours qui passe par le plus de centres de charge
      const ex = [...ofs.entries()].sort((a, b) => new Set(b[1].ops.map(o => o.c)).size - new Set(a[1].ops.map(o => o.c)).size || b[1].ops.length - a[1].ops.length)[0];
      const exHtml = ex ? `<details style="margin-top:6px"><summary>Exemple de calcul : OF ${esc(ex[0])} — ${esc(ex[1].A)} (qté prévue ${fmtQ(ex[1].prevue)})</summary>
        <table class="t" style="margin-top:6px;max-width:720px"><thead><tr><th class="n">Opération</th><th>Centre de charge</th><th>Atelier</th><th>Poste</th><th class="n">Reste de l'opération</th><th class="n">Qté présente</th></tr></thead><tbody>
        ${ex[1].ops.map(o => `<tr><td class="n">${fmtN(o.op)}</td><td>${esc(o.c)}</td><td class="l">${esc(ctx.atelierLabel(groupOf(o.c)))}</td><td>${esc(o.poste)}</td><td class="n">${fmtQ(o.rest)}</td><td class="n"><b>${fmtQ(o.pres)}</b></td></tr>`).join("")}</tbody></table>
        <small class="muted">Une opération absente du fichier est soldée : les pièces sont à l'opération suivante. Qté présente = reste de l'opération − reste de l'opération précédente ; une quantité déclarée faite à une opération est forcément passée par les précédentes (le reste retenu est le plus petit de l'opération et des suivantes).</small></details>` : "";
      return `<div class="msg info">OF retenus : situation <b>${esc((APP_CONFIG.SITUATIONS_OF || ["En cours"]).join(", "))}</b> (${fmtN(built.rows.length)} opérations). Lignes écartées — ${ign || "aucune"}${built.doublons ? ` · lignes en double fusionnées : ${fmtN(built.doublons)}` : ""}.<br>
        Résultat : <b>${fmtN(ofs.size)}</b> OF en cours, dont <b>${fmtN(multi)}</b> passant par plusieurs centres de charge ; <b>${fmtN(couples)}</b> OF attendus en atelier (couples OF / centre de charge avec une quantité présente)${sansPres ? `, ${fmtN(sansPres)} OF sans quantité présente` : ""} ; ${fmtN(centres.size)} centres de charge.
        ${ylSans !== null ? `<br>Comparaison avec YListOFFerm : ${fmtN(ylSans)} OF en cours de YListOFFerm n'ont plus d'opération restante (non attendus en atelier) ; ${fmtN(horsYl)} OF en cours ici n'y sont pas « En cours » (acceptés en saisie).` : ""}
        ${nouveaux.length ? `<br>Centres de charge rattachés à aucun atelier, ajoutés à l'import comme ateliers « à compléter » : ${esc(nouveaux.join(", "))}.` : ""}${exHtml}</div>`;
    }
    // Résumé de la gamme : flux de fabrication par article
    function gammeSummary() {
      const today = new Date(); today.setHours(0, 0, 0, 0);
      const dOf = v => typeof v === "number" ? (v > 1 ? new Date(Math.round((v - 25569) * 86400000)) : null) : null;
      const g = new Map(); let perimees = 0;
      for (const [a, op, at, fin] of built.rows) { const d = dOf(fin); if (d && d < today) { perimees++; continue; } if (!g.has(a)) g.set(a, []); g.get(a).push([Number(op) || 0, groupOf(String(at).trim())]); }
      const flux = new Map();
      for (const [a, l] of g) { const ats = []; l.sort((x, y) => x[0] - y[0]).forEach(([, at]) => { if (!ats.includes(at)) ats.push(at); }); const k = ats.map(x => ctx.atelierLabel(x)).join(" → "); flux.set(k, (flux.get(k) || 0) + 1); }
      const top = [...flux].sort((a, b) => b[1] - a[1]).slice(0, 8);
      return `<div class="msg info"><b>${fmtN(g.size)}</b> articles, <b>${fmtN(flux.size)}</b> flux de fabrication distincts${perimees ? ` · ${fmtN(perimees)} lignes de gamme périmées écartées` : ""}. Article : colonne A, atelier : colonne F (code atelier). Un OF en cours prend le flux de son article ; un article absent de la gamme garde le seul centre de charge de l'OF.<br>
        Flux les plus fréquents : ${top.map(([k, n]) => `${esc(k)} (${fmtN(n)})`).join(" · ")}</div>`;
    }
    const groupOf = c => { for (const a of Object.values(ateliersDB)) if (a.actif !== false && (a.centres && a.centres.length ? a.centres : [a.code]).includes(c)) return a.code; return c; };
    // Ajoute les centres de charge inconnus comme ateliers ; complète le site X3 manquant
    async function syncAteliers() {
      const sites = {};
      if (curType === "charge") for (const r of Ref.deriveCharge(built.rows)) { if (r[2]) sites[r[2]] = sites[r[2]] || {}; }
      else for (const r of Ref.deriveOF(built.rows).ofs) { const c = r[2], st = r[8]; if (!c) continue; sites[c] = sites[c] || {}; if (st) sites[c][st] = (sites[c][st] || 0) + 1; }
      const owner = new Map();
      for (const [k, a] of Object.entries(ateliersDB)) if (a.actif !== false) for (const c of (a.centres && a.centres.length ? a.centres : [a.code])) owner.set(c, k);
      const upd = {}, added = [], cnt = {};
      let ordre = 200;
      for (const [c, cs] of Object.entries(sites)) {
        const k = owner.get(c);
        if (k) { cnt[k] = cnt[k] || {}; Object.entries(cs).forEach(([st, n]) => cnt[k][st] = (cnt[k][st] || 0) + n); continue; }
        const site = Object.entries(cs).sort((a, b) => b[1] - a[1]).map(x => x[0])[0] || "";
        if (ateliersDB[K(c)]) { upd[K(c) + "/actif"] = true; continue; }
        upd[K(c)] = { code: c, libelle: c, centres: [c], site, actif: true, ordre: ordre++, aCompleter: true, assemblage: (APP_CONFIG.ATELIERS_ASSEMBLAGE || []).includes(c) || /ASS$/i.test(c) }; added.push(c);
      }
      for (const [k, cs] of Object.entries(cnt)) if (!ateliersDB[k].site) { const st = Object.entries(cs).sort((a, b) => b[1] - a[1]).map(x => x[0])[0]; if (st) upd[k + "/site"] = st; }
      if (Object.keys(upd).length) { await Store.update("ateliers", upd); await journal(ctx, "atelier", added.join(", ") || "sites", "mise à jour depuis " + (curType === "charge" ? "l'encours de charge" : "YListOFFerm"), undefined, upd); }
      return added;
    }
    async function preview() {
      ateliersDB = await Store.get("ateliers") || {};
      if (curType === "charge" && !ylistOF) { ylistOF = new Set(); try { if (await Store.get("referentiels/ofencours/meta")) { await Ref.load(["ofencours"]); (Ref.data.ofs || []).forEach(r => ylistOF.add(r[0])); } else ylistOF = null; } catch (e) { ylistOF = null; } }
      const T = Ref.TYPES[curType], mapping = {}; $$("#r-map select").forEach(s => mapping[s.dataset.k] = s.value === "" ? "" : +s.value);
      const miss = T.fields.filter(f => f.req && mapping[f.k] === "");
      if (miss.length) { $("#r-prev").innerHTML = `<div class="msg warn">Champs obligatoires sans colonne : ${esc(miss.map(f => f.label).join(", "))}</div>`; built = null; return; }
      built = Ref.buildRows(curType, file, mapping);
      const C = ctx.campagne;
      const started = C && C.statut === "ouverte" && Object.keys(await Store.get(`campagnes/${C.id}/lignes`) || {}).length > 0;
      const lock = started && curType === "encours";
      $("#r-prev").innerHTML = `<div class="tbl-wrap"><table class="t"><thead><tr>${T.fields.map(f => `<th>${esc(f.label)}</th>`).join("")}</tr></thead><tbody>${built.rows.slice(0, 5).map(r => `<tr>${r.map(v => `<td>${esc(v)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>
        <p><strong>${fmtN(built.rows.length)}</strong> lignes valides, <strong>${fmtN(built.rejets.length)}</strong> rejetées.${built.rejets.length ? " Exemples : " + esc(built.rejets.slice(0, 5).map(r => ((file.fichiers && file.fichiers.length > 1) || (file.feuilles && file.feuilles.length > 1) ? "" : "ligne ") + r.ligne + " (" + r.motif + ")").join(" ; ")) : ""}</p>
        ${curType === "ofencours" ? ofSummary() : curType === "charge" ? chargeSummary() : curType === "gamme" ? gammeSummary() : ""}
        ${lock ? `<div class="msg warn">Les comptages ont commencé : le stock encours doit rester figé à la date de l'inventaire. <label style="display:flex;gap:6px;align-items:center;margin-top:6px"><input type="checkbox" id="r-force" style="min-height:0"> Je confirme vouloir remplacer ce référentiel (réouverture explicite).</label></div>` : ""}
        <button class="btn primary" id="r-ok">Remplacer le référentiel par ces ${fmtN(built.rows.length)} lignes</button>`;
      $("#r-ok").onclick = async () => {
        if (!$("#r-date").value) return toast("Indiquez la date d'extraction X3.", "warn");
        if (lock && !($("#r-force") || {}).checked) return toast("Cochez la confirmation de réouverture.", "warn");
        if (!built.rows.length) return toast("Aucune ligne valide.", "warn");
        $("#r-ok").disabled = true; $("#r-ok").textContent = "Enregistrement…";
        const meta = { type: curType, fichier: file.name.length > 300 ? file.name.slice(0, 297) + "…" : file.name, dateExtraction: $("#r-date").value, dateImport: nowIso(), auteur: ctx.user.uid, auteurNom: ctx.user.nom, nbLignes: built.rows.length, nbRejets: built.rejets.length };
        try {
          const avant = await Store.get("referentiels/" + curType + "/meta");
          await Store.set("referentiels/" + curType, { meta, data: JSON.stringify(built.rows) });
          await Store.push("referentielsHistorique", meta);
          await journal(ctx, "referentiel", curType, "import", avant, meta);
          let extra = "";
          if (curType === "ofencours" || curType === "charge") { const added = await syncAteliers(); if (added.length) extra = ` ${added.length} atelier(s) ajouté(s) : à compléter dans l'onglet Ateliers.`; }
          toast(`${Ref.TYPES[curType].label} : ${fmtN(built.rows.length)} lignes importées.${extra}`, "ok", 9000);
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

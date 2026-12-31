/* =====================================================================
   Fonctions communes : session, rôles, en-tête, journal, utilitaires
   ===================================================================== */
(function () {
  const CFG = window.APP_CONFIG;

  const ROLES = { compteur: "Compteur", responsable: "Responsable d'atelier", planification: "Planification", manager: "Manager", admin: "Administrateur" };
  const DEFAULT_ATELIERS = [
    ["Estampage", ["03"]], ["Usinage 1", ["05"]], ["Usinage 2", ["06"]], ["Polissage 1", ["07"]], ["Polissage 2", ["08"]],
    ["Chaîne de traitement de surface", ["09"]], ["Polissage 4", ["11"]], ["Assemblage 1", ["13"]], ["Fonderie", ["16"]],
    ["Assemblage 2", ["17"]], ["Usinage 3", ["19"]], ["SOPAL GAZ", ["SGEST", "SGINJ", "SGUSI"]], ["AQUAPLAST", ["APINJ", "APASS"]],
    ["SANA", ["SAASS", "SAPOL", "SASOU", "SAUSI"]], ["SGASS", ["SGASS"]], ["WINOX", ["WCEMC", "WCOC", "WCUIS", "WNDEC", "WPOLC", "WPRS", "WPRSC"]],
    ["SANISTONE", ["SSASS"]]
  ].map(([libelle, centres], i) => ({ code: centres.length === 1 ? centres[0] : libelle.toUpperCase(), libelle, centres, site: "", ordre: i, actif: true,
    assemblage: centres.some(c => (CFG.ATELIERS_ASSEMBLAGE || []).includes(c) || /ASS$/i.test(c)) }));

  // ---------- utilitaires ----------
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fmtN = (n, d = 0) => (n === null || n === undefined || n === "" || isNaN(n)) ? "" : Number(n).toLocaleString("fr-FR", { minimumFractionDigits: d, maximumFractionDigits: d });
  const fmtQ = n => (n === null || n === undefined || n === "" || isNaN(n)) ? "" : Number(n).toLocaleString("fr-FR", { maximumFractionDigits: 3 });
  const fmtDate = iso => iso ? new Date(iso).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" }) : "";
  const fmtDay = iso => iso ? new Date(iso + (iso.length === 10 ? "T12:00:00" : "")).toLocaleDateString("fr-FR") : "";
  const nowIso = () => new Date().toISOString();
  const param = k => new URLSearchParams(location.search).get(k);
  const stamp = () => { const d = new Date(), p = n => String(n).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}h${p(d.getMinutes())}`; };
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  function h(html) { const t = document.createElement("template"); t.innerHTML = html.trim(); return t.content.firstElementChild; }

  function toast(msg, type = "info", ms = 3500) {
    let box = $("#toasts"); if (!box) { box = h('<div id="toasts" aria-live="polite"></div>'); document.body.appendChild(box); }
    const t = h(`<div class="toast ${type}">${esc(msg)}</div>`); box.appendChild(t);
    setTimeout(() => t.remove(), ms);
  }

  // ---------- inactivité (EF02) ----------
  const ACT = "inventaire-sopal-activite";
  function touch() { localStorage.setItem(ACT, String(Date.now())); }
  function expired() { const t = +localStorage.getItem(ACT) || 0; return t && (Date.now() - t) > CFG.SESSION_INACTIVITE_HEURES * 3600e3; }
  let lastTouch = 0;
  ["click", "keydown"].forEach(ev => document.addEventListener(ev, () => { if (Date.now() - lastTouch > 60e3) { lastTouch = Date.now(); touch(); } }, true));

  // Libellé d'un atelier : sa désignation, suivie de ses N° de centres de charge
  function labelAtelier(a) {
    const lib = a.libelle || a.code, cs = a.centres && a.centres.length ? a.centres : [a.code];
    if (cs.length === 1) return cs[0] !== lib ? `${lib} (${cs[0]})` : lib;
    return `${lib} (${cs.slice(0, 3).join(", ")}${cs.length > 3 ? ", …" : ""})`;
  }
  // Code d'un atelier : le N° si un seul centre, sinon la désignation
  const codeAtelier = (designation, centres) => centres.length === 1 ? centres[0] : String(designation || centres[0] || "").trim().toUpperCase();

  // ---------- démarrage d'une page ----------
  const halt = () => new Promise(() => {});   // arrête la page sans erreur après une redirection
  async function boot(opts = {}) {
    try { await Store.init(); }
    catch (e) { document.body.innerHTML = `<div class="fatal"><h1>Connexion à la base impossible</h1><p>${esc(e.message)}</p></div>`; return halt(); }
    const s = await Auth.ready();
    if (!s) { location.replace("index.html?retour=1"); return halt(); }
    if (expired()) { await Auth.signOut(); location.replace("index.html?msg=expire"); return halt(); }
    touch();
    const p = await Store.get("utilisateurs/" + s.uid);
    if (!p || p.actif === false) { await Auth.signOut(); location.replace("index.html?msg=inactif"); return halt(); }
    const user = { uid: s.uid, login: p.login, nom: p.nom, role: p.role, ateliers: Object.keys(p.ateliers || {}).map(unK) };
    if (opts.roles && !opts.roles.includes(user.role)) { document.body.innerHTML = `<div class="fatal"><h1>Accès refusé</h1><p>Cette page est réservée aux rôles : ${opts.roles.map(r => ROLES[r]).join(", ")}.</p><p><a href="index.html">Retour</a></p></div>`; return halt(); }
    const atRaw = await Store.get("ateliers") || {};
    const ateliers = Object.values(atRaw).sort((a, b) => (a.ordre ?? 99) - (b.ordre ?? 99));
    const cid = await Store.get("config/campagneCourante");
    const campagne = cid ? Object.assign({ id: cid }, await Store.get("campagnes/" + cid + "/meta")) : null;
    if (window.Ref && Ref.setAteliers) { Ref.setAteliers(ateliers); Ref.setRegleMP(campagne); }
    const ctx = { user, ateliers, campagne, atelierLabel: code => { const a = ateliers.find(x => x.code === code); return a ? labelAtelier(a) : code; } };
    // manager : les ateliers cochés sur son compte, tous si aucun n'est coché
    ctx.mesAteliers = () => (["admin", "planification"].includes(user.role) || (user.role === "manager" && !user.ateliers.length) ? ateliers.filter(a => a.actif !== false).map(a => a.code) : user.ateliers);
    header(ctx, opts.page);
    return ctx;
  }

  // ---------- droits ----------
  const can = {
    saisir: (ctx, at) => !!ctx.campagne && ctx.campagne.statut === "ouverte" && (["admin", "planification"].includes(ctx.user.role) || (["compteur", "responsable"].includes(ctx.user.role) && ctx.user.ateliers.includes(at))),
    justifier: (ctx, at) => !!ctx.campagne && ctx.campagne.statut === "ouverte" && (ctx.user.role === "admin" || (ctx.user.role === "responsable" && ctx.user.ateliers.includes(at))),
    rouvrir: ctx => ["admin", "planification"].includes(ctx.user.role),
    voirTout: ctx => ["admin", "planification"].includes(ctx.user.role),
    admin: ctx => ctx.user.role === "admin",
    validerManager: (ctx, at) => ctx.user.role === "admin" || (ctx.user.role === "manager" && (!ctx.user.ateliers.length || ctx.user.ateliers.includes(at))),
    piloter: ctx => ctx.user.role === "admin"          // page Administration : administrateur seul
  };

  // ---------- barre utilisateur (hors impression) ----------
  function header(ctx, page) {
    const u = ctx.user, c = ctx.campagne;
    document.body.classList.add("fond");
    const links = [];
    if (u.role !== "manager") links.push(["inventaire", "inventaire.html", "Fiche d'inventaire"]);
    links.push(["recoupement", "recoupement.html", "Recoupement"]);
    if (["admin", "planification"].includes(u.role)) links.push(["recoupement2", "recoupement2.html", "2e recoupement"]);
    links.push(["suivi", "suivi.html", "Suivi"]);
    if (can.piloter(ctx)) links.push(["admin", "admin.html", "Administration"]);
    const camp = c ? `${esc(c.libelle)} · ${esc(statutCampagne(c.statut))}` : "Aucune campagne ouverte";
    const el = h(`<div class="userbar no-print"><span class="camp">${camp}</span>
      ${links.map(([k, href, t]) => `<a href="${href}" class="${k === page ? "active" : ""}">${t}</a>`).join("")}
      <span>${esc(u.nom)} <span class="muted">(${esc(ROLES[u.role] || u.role)})</span></span>
      ${u.role === "admin" ? '<a href="index.html?changer=1">Mot de passe</a>' : ""}<button class="lnk" id="logout">Déconnexion</button></div>`);
    document.body.prepend(el);
    if (Store.mode === "demo") document.body.prepend(h(`<div class="demo-banner no-print">Mode démonstration : les données restent dans ce navigateur. Voir GUIDE.md pour passer en production (Firebase).</div>`));
    $("#logout").onclick = async () => { await Auth.signOut(); location.href = "index.html"; };
    document.body.appendChild(h(`<div class="foot no-print">Inventaire des encours SOPAL · v${esc(CFG.VERSION)} · ${Store.mode === "demo" ? "démonstration" : "production"}</div>`));
  }
  const homeFor = role => role === "planification" ? "suivi.html" : role === "manager" ? "recoupement.html" : "inventaire.html";
  const statutCampagne = s => ({ preparation: "en préparation", ouverte: "ouverte", cloturee: "clôturée", archivee: "archivée" }[s] || s || "");

  // ---------- journal (RG15) ----------
  async function journal(ctx, entite, id, action, avant, apres) {
    try {
      await Store.push("journal", { date: nowIso(), auteur: ctx.user.uid, auteurNom: ctx.user.nom, campagne: ctx.campagne ? ctx.campagne.id : "", entite, id: String(id), action, avant: avant === undefined ? null : JSON.stringify(avant), apres: apres === undefined ? null : JSON.stringify(apres) });
    } catch (e) { console.warn("journal", e); }
  }

  function ateliersOptions(ctx, list, selected) {
    return list.map(c => `<option value="${esc(c)}" ${c === selected ? "selected" : ""}>${esc(ctx.atelierLabel(c))}</option>`).join("");
  }

  // Atelier d'assemblage : réglage de l'atelier, sinon règle par défaut de la configuration
  function isAssemblage(ctx, code) {
    const a = ctx.ateliers.find(x => x.code === code);
    if (a && typeof a.assemblage === "boolean") return a.assemblage;
    const cs = a && a.centres && a.centres.length ? a.centres : [code];
    return cs.some(c => (CFG.ATELIERS_ASSEMBLAGE || []).includes(c) || /ASS$/i.test(c || ""));
  }
  window.App = { labelAtelier, codeAtelier, isAssemblage, homeFor, boot, can, ROLES, DEFAULT_ATELIERS, esc, fmtN, fmtQ, fmtDate, fmtDay, nowIso, param, stamp, $, $$, h, toast, journal, statutCampagne, ateliersOptions, touch };
})();

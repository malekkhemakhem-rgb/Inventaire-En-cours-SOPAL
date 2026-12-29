/* =====================================================================
   Stockage et authentification — deux implémentations, même interface :
   - démo : arbre JSON conservé dans IndexedDB du navigateur
   - firebase : Firebase Realtime Database + Firebase Authentication
   ===================================================================== */
(function () {
  const CFG = window.APP_CONFIG;

  // ---------- utilitaires communs ----------
  const FORBIDDEN = /[.#$\[\]\/%]/g;
  // Encode un texte pour l'utiliser comme clé (atelier "S/T", OF...).
  function K(s) {
    return String(s).replace(FORBIDDEN, c => "%" + c.charCodeAt(0).toString(16).toUpperCase().padStart(2, "0"));
  }
  function unK(s) {
    return String(s).replace(/%([0-9A-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
  }
  function clean(v) {
    if (v === undefined) return null;
    if (v === null || typeof v !== "object") return (typeof v === "number" && !isFinite(v)) ? null : v;
    if (Array.isArray(v)) return v.map(clean);
    const o = {};
    for (const [k, x] of Object.entries(v)) { if (x !== undefined) o[k] = clean(x); }
    return o;
  }
  const PUSH_CHARS = "-0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ_abcdefghijklmnopqrstuvwxyz";
  let lastPush = 0, lastRand = [];
  function pushKey() {
    let now = Date.now();
    const dup = now === lastPush; lastPush = now;
    const t = new Array(8);
    for (let i = 7; i >= 0; i--) { t[i] = PUSH_CHARS.charAt(now % 64); now = Math.floor(now / 64); }
    let id = t.join("");
    if (!dup) { for (let i = 0; i < 12; i++) lastRand[i] = Math.floor(Math.random() * 64); }
    else { let i = 11; for (; i >= 0 && lastRand[i] === 63; i--) lastRand[i] = 0; if (i >= 0) lastRand[i]++; }
    for (let i = 0; i < 12; i++) id += PUSH_CHARS.charAt(lastRand[i]);
    return id;
  }
  const segs = p => String(p || "").split("/").filter(Boolean);
  function loginToEmail(login) {
    login = String(login || "").trim().toLowerCase();
    return login.includes("@") ? login : login + "@" + CFG.EMAIL_DOMAIN;
  }
  function emailToLogin(email) {
    email = String(email || "").toLowerCase();
    const suffix = "@" + CFG.EMAIL_DOMAIN;
    return email.endsWith(suffix) ? email.slice(0, -suffix.length) : email;
  }

  // =================================================================
  //  Implémentation DÉMO (IndexedDB)
  // =================================================================
  function DemoBackend() {
    const DBNAME = "inventaire-sopal-demo", OS = "kv";
    let idb = null, tree = {};
    const listeners = new Set();
    const chan = ("BroadcastChannel" in window) ? new BroadcastChannel("inventaire-sopal-demo") : null;

    function openIdb() {
      return new Promise((res, rej) => {
        const r = indexedDB.open(DBNAME, 1);
        r.onupgradeneeded = () => r.result.createObjectStore(OS);
        r.onsuccess = () => res(r.result);
        r.onerror = () => rej(r.error);
      });
    }
    function idbAll() {
      return new Promise((res, rej) => {
        const tx = idb.transaction(OS, "readonly"), os = tx.objectStore(OS), out = {};
        const rq = os.openCursor();
        rq.onsuccess = () => { const c = rq.result; if (c) { out[c.key] = c.value; c.continue(); } else res(out); };
        rq.onerror = () => rej(rq.error);
      });
    }
    function idbPut(entries) {
      return new Promise((res, rej) => {
        const tx = idb.transaction(OS, "readwrite"), os = tx.objectStore(OS);
        for (const [k, v] of entries) { if (v === undefined || v === null) os.delete(k); else os.put(v, k); }
        tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error);
      });
    }
    // Un "seau" = la partie de l'arbre enregistrée d'un bloc dans IndexedDB.
    function bucketOf(parts) {
      if (parts[0] === "referentiels" && parts.length >= 2) return parts.slice(0, 2).join("/");
      if (parts[0] === "campagnes" && parts.length >= 3) return parts.slice(0, 3).join("/");
      return parts[0];
    }
    function nodeAt(parts) { let n = tree; for (const p of parts) { if (n == null || typeof n !== "object") return null; n = n[p]; } return n === undefined ? null : n; }
    function setNode(parts, v) {
      if (!parts.length) { tree = v || {}; return; }
      let n = tree;
      for (let i = 0; i < parts.length - 1; i++) {
        if (n[parts[i]] == null || typeof n[parts[i]] !== "object") n[parts[i]] = {};
        n = n[parts[i]];
      }
      const last = parts[parts.length - 1];
      if (v === null || v === undefined) delete n[last]; else n[last] = v;
      // nettoie les parents vides
      for (let i = parts.length - 1; i > 0; i--) {
        const parent = nodeAt(parts.slice(0, i));
        if (parent && typeof parent === "object" && Object.keys(parent).length === 0) {
          const gp = i === 1 ? tree : nodeAt(parts.slice(0, i - 1)); delete gp[parts[i - 1]];
        } else break;
      }
    }
    function bucketsTouched(parts) {
      // écrire au-dessus d'un seau touche tous les seaux en dessous
      const out = new Set([bucketOf(parts)]);
      if ((parts[0] === "referentiels" && parts.length < 2) || (parts[0] === "campagnes" && parts.length < 3)) {
        const base = nodeAt(parts);
        const walk = (n, p) => {
          const b = bucketOf(p);
          if (b !== p.join("/") || n == null || typeof n !== "object") { out.add(b); return; }
          for (const k of Object.keys(n)) walk(n[k], p.concat(k));
        };
        if (base && typeof base === "object") for (const k of Object.keys(base)) walk(base[k], parts.concat(k));
      }
      return out;
    }
    function bucketValue(b) { return nodeAt(segs(b)); }
    async function persist(bucketSet, changedPaths) {
      await idbPut([...bucketSet].map(b => [b, bucketValue(b)]));
      if (chan) chan.postMessage({ buckets: [...bucketSet], paths: changedPaths });
    }
    function overlaps(a, b) { const n = Math.min(a.length, b.length); for (let i = 0; i < n; i++) if (a[i] !== b[i]) return false; return true; }
    function notify(changedPaths) {
      for (const l of listeners) {
        if (changedPaths.some(p => overlaps(segs(p), l.parts))) {
          try { l.cb(JSON.parse(JSON.stringify(nodeAt(l.parts)))); } catch (e) { console.error(e); }
        }
      }
    }
    function loadBuckets(all) {
      tree = {};
      for (const [k, v] of Object.entries(all)) {
        const parts = segs(k); let n = tree;
        for (let i = 0; i < parts.length - 1; i++) { n[parts[i]] = n[parts[i]] || {}; n = n[parts[i]]; }
        n[parts[parts.length - 1]] = v;
      }
    }

    const api = {
      mode: "demo",
      async init() {
        idb = await openIdb();
        loadBuckets(await idbAll());
        if (chan) chan.onmessage = async ev => { loadBuckets(await idbAll()); notify(ev.data.paths || [""]); };
      },
      async get(path) { const v = nodeAt(segs(path)); return v == null ? null : JSON.parse(JSON.stringify(v)); },
      async set(path, v) {
        const parts = segs(path); v = clean(v);
        const touched = bucketsTouched(parts);
        setNode(parts, v);
        for (const b of bucketsTouched(parts)) touched.add(b);
        await persist(touched, [path]); notify([path]);
      },
      async update(path, obj) {
        const base = segs(path), touched = new Set(), changed = [];
        for (const [k, v] of Object.entries(obj)) {
          const parts = base.concat(segs(k));
          for (const b of bucketsTouched(parts)) touched.add(b);
          setNode(parts, clean(v));
          for (const b of bucketsTouched(parts)) touched.add(b);
          changed.push(parts.join("/"));
        }
        await persist(touched, changed); notify(changed);
      },
      async push(path, v) { const k = pushKey(); await api.set(segs(path).concat(k).join("/"), v); return k; },
      key() { return pushKey(); },
      async last(path, n) { const v = nodeAt(segs(path)) || {}; const ks = Object.keys(v).sort().slice(-n); const o = {}; ks.forEach(k => o[k] = v[k]); return JSON.parse(JSON.stringify(o)); },
      async remove(path) { await api.set(path, null); },
      on(path, cb) {
        const l = { parts: segs(path), cb };
        listeners.add(l);
        setTimeout(() => cb(JSON.parse(JSON.stringify(nodeAt(l.parts)))), 0);
        return () => listeners.delete(l);
      },
      async wipe() { tree = {}; await new Promise(r => { const tx = idb.transaction(OS, "readwrite"); tx.objectStore(OS).clear(); tx.oncomplete = r; }); }
    };

    // ---- authentification démo ----
    async function sha(text) {
      const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
      return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join("");
    }
    const SKEY = "inventaire-sopal-demo-session";
    const auth = {
      async ready() {
        try { const s = JSON.parse(localStorage.getItem(SKEY) || "null"); return s && s.uid ? s : null; } catch (e) { return null; }
      },
      async signIn(login, pwd) {
        login = emailToLogin(loginToEmail(login));
        const acc = nodeAt(["_auth", K(login)]);
        if (!acc || acc.hash !== await sha(acc.salt + pwd)) throw new Error("Identifiant ou mot de passe incorrect.");
        const s = { uid: acc.uid, login };
        localStorage.setItem(SKEY, JSON.stringify(s));
        return s;
      },
      async signOut() { localStorage.removeItem(SKEY); },
      async createAccount(login, pwd) {
        login = emailToLogin(loginToEmail(login));
        if (nodeAt(["_auth", K(login)])) { const e = new Error("Ce compte existe déjà."); e.code = "auth/email-already-in-use"; throw e; }
        if (String(pwd).length < 6) throw new Error("Le mot de passe doit contenir au moins 6 caractères.");
        const salt = pushKey(), uid = "u" + pushKey();
        await api.set("_auth/" + K(login), { uid, salt, hash: await sha(salt + pwd) });
        return uid;
      },
      async changePassword(oldPwd, newPwd) {
        const s = await auth.ready(); if (!s) throw new Error("Session expirée.");
        await auth.signIn(s.login, oldPwd);
        if (String(newPwd).length < 6) throw new Error("Le mot de passe doit contenir au moins 6 caractères.");
        const acc = nodeAt(["_auth", K(s.login)]);
        await api.set("_auth/" + K(s.login) + "/hash", await sha(acc.salt + newPwd));
      },
      canResetOthers: true,
      async resetPassword(login, newPwd) {
        const acc = nodeAt(["_auth", K(login)]); if (!acc) throw new Error("Compte introuvable.");
        await api.set("_auth/" + K(login) + "/hash", await sha(acc.salt + newPwd));
      },
      async setPasswordFor(login, current, newPwd) { await auth.resetPassword(login, newPwd); },
      async uidFor(login, pwd) { const acc = nodeAt(["_auth", K(login)]); if (!acc || acc.hash !== await sha(acc.salt + pwd)) throw new Error("Identifiant ou mot de passe incorrect."); return acc.uid; },
      async diagnostic() { return [["ok", "Mode démonstration : les données restent dans ce navigateur, Firebase n'est pas utilisé."]]; }
    };
    return { api, auth };
  }

  // =================================================================
  //  Implémentation FIREBASE
  // =================================================================
  function FirebaseBackend() {
    let db = null, fauth = null, readyUser;
    function loadScript(src) {
      return new Promise((res, rej) => { const s = document.createElement("script"); s.src = src; s.onload = res; s.onerror = () => rej(new Error("Chargement impossible : " + src)); document.head.appendChild(s); });
    }
    const V = "9.22.2";
    const api = {
      mode: "firebase",
      async init() {
        if (!window.firebase) {
          await loadScript(`https://www.gstatic.com/firebasejs/${V}/firebase-app-compat.js`);
          await loadScript(`https://www.gstatic.com/firebasejs/${V}/firebase-auth-compat.js`);
          await loadScript(`https://www.gstatic.com/firebasejs/${V}/firebase-database-compat.js`);
        }
        if (!firebase.apps.length) firebase.initializeApp(CFG.FIREBASE);
        db = firebase.database(); fauth = firebase.auth();
        readyUser = new Promise(res => { const off = fauth.onAuthStateChanged(u => { off(); res(u); }); });
      },
      async get(path) { const s = await db.ref(path).once("value"); return s.val(); },
      async set(path, v) { await db.ref(path).set(clean(v)); },
      async update(path, obj) { const o = {}; for (const [k, v] of Object.entries(obj)) o[k] = clean(v); await db.ref(path || "/").update(o); },
      async push(path, v) { const r = db.ref(path).push(); await r.set(clean(v)); return r.key; },
      key() { return db.ref().push().key; },
      async last(path, n) { const s = await db.ref(path).orderByKey().limitToLast(n).once("value"); return s.val() || {}; },
      async remove(path) { await db.ref(path).remove(); },
      on(path, cb) { const r = db.ref(path); const h = s => cb(s.val()); r.on("value", h, e => console.error(e)); return () => r.off("value", h); }
    };
    const msg = e => {
      const c = e && e.code || "";
      if (c.includes("wrong-password") || c.includes("user-not-found") || c.includes("invalid-login") || c.includes("invalid-credential")) return "Identifiant ou mot de passe incorrect.";
      if (c.includes("too-many-requests")) return "Trop de tentatives. Réessayez dans quelques minutes.";
      if (c.includes("weak-password")) return "Le mot de passe doit contenir au moins 6 caractères.";
      if (c.includes("email-already-in-use")) return "Ce compte existe déjà.";
      if (c.includes("network")) return "Réseau indisponible.";
      if (c.includes("operation-not-allowed") || c.includes("admin-restricted")) return "La connexion par adresse e-mail / mot de passe n'est pas activée dans Firebase : console Firebase > Authentication > Méthode de connexion > Adresse e-mail/Mot de passe > Activer.";
      if (c.includes("configuration-not-found") || /CONFIGURATION_NOT_FOUND/.test((e && e.message) || "")) return "Authentication n'est pas démarré dans le projet Firebase : console Firebase > Authentication > Commencer, puis activer Adresse e-mail/Mot de passe.";
      if (/PERMISSION_DENIED/i.test(c + " " + ((e && e.message) || ""))) return "Accès refusé par les règles de la base : collez le contenu de database.rules.json dans Realtime Database > Règles, puis Publier.";
      return (e && e.message) || String(e);
    };
    const wrap = e => { const x = new Error(msg(e)); x.code = e && e.code; return x; };
    const auth = {
      async ready() { await readyUser; const u = fauth.currentUser; return u ? { uid: u.uid, login: emailToLogin(u.email) } : null; },
      async signIn(login, pwd) {
        try { const c = await fauth.signInWithEmailAndPassword(loginToEmail(login), pwd); return { uid: c.user.uid, login: emailToLogin(c.user.email) }; }
        catch (e) { throw wrap(e); }
      },
      async signOut() { await fauth.signOut(); },
      // Vérification de la configuration Firebase (page de connexion) : base, règles, Authentication
      async diagnostic() {
        const out = [], t = (p, ms = 8000) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error("délai dépassé")), ms))]);
        try { const v = (await t(db.ref("config").once("value"))).val() || {}; out.push(["ok", "Base de données joignable, règles du site publiées (lecture de config autorisée)."]);
          out.push([v.initialise ? "ok" : "info", v.initialise ? "Site initialisé (compte administrateur créé)." : "Site pas encore initialisé : créez le compte administrateur."]); }
        catch (e) { out.push(["err", /PERMISSION|denied/i.test(e.message) ? "Lecture de config refusée : les règles du site ne sont pas publiées. Collez database.rules.json dans Realtime Database > Règles > Publier." : "Base de données injoignable (" + e.message + ") : vérifiez databaseURL dans config.js et que Realtime Database est créée."]); }
        try { await t(db.ref("fiches").limitToFirst(1).once("value")); out.push(["err", "Les anciennes règles (v1, ouvertes à tous) sont encore en place : publiez database.rules.json."]); }
        catch (e) { if (/PERMISSION|denied/i.test(e.message)) out.push(["ok", "Données non lisibles sans connexion : règles de protection actives."]); }
        const app2 = firebase.initializeApp(CFG.FIREBASE, "diag-" + Date.now());
        try { await t(app2.auth().signInWithEmailAndPassword("diagnostic-" + Date.now() + "@" + CFG.EMAIL_DOMAIN, "x-diagnostic-1")); }
        catch (e) { const c = e.code || "";
          if (/user-not-found|invalid-credential|invalid-login|wrong-password/.test(c)) out.push(["ok", "Authentication actif, connexion par e-mail / mot de passe activée."]);
          else out.push(["err", msg(e) + (c ? " (" + c + ")" : "")]); }
        finally { await app2.delete(); }
        return out;
      },
      async createAccount(login, pwd) {
        // Application secondaire : la session de l'administrateur n'est pas remplacée.
        const app2 = firebase.initializeApp(CFG.FIREBASE, "creation-" + Date.now());
        try { const c = await app2.auth().createUserWithEmailAndPassword(loginToEmail(login), pwd); const uid = c.user.uid; await app2.auth().signOut(); return uid; }
        catch (e) { throw wrap(e); }
        finally { await app2.delete(); }
      },
      async changePassword(oldPwd, newPwd) {
        const u = fauth.currentUser; if (!u) throw new Error("Session expirée.");
        try {
          await u.reauthenticateWithCredential(firebase.auth.EmailAuthProvider.credential(u.email, oldPwd));
          await u.updatePassword(newPwd);
        } catch (e) { throw wrap(e); }
      },
      canResetOthers: false,
      async resetPassword() { throw new Error("En mode Firebase, utilisez « Nouveau mot de passe » dans Administration > Utilisateurs."); },
      // L'administrateur connaît le mot de passe actuel (coffre des mots de passe) : connexion du compte dans une
      // application secondaire, puis changement du mot de passe. La session de l'administrateur n'est pas touchée.
      async uidFor(login, pwd) {
        const app2 = firebase.initializeApp(CFG.FIREBASE, "uid-" + Date.now());
        try { const c = await app2.auth().signInWithEmailAndPassword(loginToEmail(login), pwd); const uid = c.user.uid; await app2.auth().signOut(); return uid; }
        catch (e) { throw wrap(e); }
        finally { await app2.delete(); }
      },
      async setPasswordFor(login, current, newPwd) {
        const app2 = firebase.initializeApp(CFG.FIREBASE, "mdp-" + Date.now());
        try { const c = await app2.auth().signInWithEmailAndPassword(loginToEmail(login), current); await c.user.updatePassword(newPwd); await app2.auth().signOut(); }
        catch (e) { throw wrap(e); }
        finally { await app2.delete(); }
      }
    };
    return { api, auth };
  }

  const backend = CFG.MODE === "firebase" ? FirebaseBackend() : DemoBackend();
  window.Store = backend.api;
  window.Auth = backend.auth;
  window.K = K; window.unK = unK;
  window.loginToEmail = loginToEmail;
})();

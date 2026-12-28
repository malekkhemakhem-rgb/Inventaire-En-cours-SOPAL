/* =====================================================================
   Excel (.xlsx) et CSV sans bibliothèque externe.
   XL.read(file)  -> Promise<{headers:[], rows:[[...]]}> (première feuille)
   XL.read(file, { toutesFeuilles: true }) -> toutes les feuilles de même en-tête mises bout à bout,
                     + feuilles:[{nom, lignes, retenue, motif}] et src:["Feuille ligne n", …]
   XL.download(nomFichier, [{name, rows:[[...]], widths?}]) -> enregistre un .xlsx
   ===================================================================== */
(function () {
  // ---------- CRC32 ----------
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(u8) { let c = 0xFFFFFFFF; for (let i = 0; i < u8.length; i++) c = CRC[(c ^ u8[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }

  async function streamBytes(u8, stream) {
    const s = new Blob([u8]).stream().pipeThrough(stream);
    return new Uint8Array(await new Response(s).arrayBuffer());
  }
  const canCompress = typeof CompressionStream !== "undefined";

  // ---------- écriture ZIP ----------
  async function zip(files) {
    const enc = new TextEncoder(), parts = [], central = [];
    let offset = 0;
    for (const f of files) {
      const name = enc.encode(f.name), data = enc.encode(f.data), crc = crc32(data);
      let method = 0, body = data;
      if (canCompress && data.length > 512) {
        const c = await streamBytes(data, new CompressionStream("deflate-raw"));
        if (c.length < data.length) { method = 8; body = c; }
      }
      const lh = new DataView(new ArrayBuffer(30));
      lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, method, true);
      lh.setUint16(10, 0, true); lh.setUint16(12, 0x21, true); lh.setUint32(14, crc, true);
      lh.setUint32(18, body.length, true); lh.setUint32(22, data.length, true); lh.setUint16(26, name.length, true); lh.setUint16(28, 0, true);
      parts.push(new Uint8Array(lh.buffer), name, body);
      const ch = new DataView(new ArrayBuffer(46));
      ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true); ch.setUint16(10, method, true);
      ch.setUint16(12, 0, true); ch.setUint16(14, 0x21, true); ch.setUint32(16, crc, true); ch.setUint32(20, body.length, true); ch.setUint32(24, data.length, true);
      ch.setUint16(28, name.length, true); ch.setUint32(42, offset, true);
      central.push(new Uint8Array(ch.buffer), name);
      offset += 30 + name.length + body.length;
    }
    const csize = central.reduce((s, p) => s + p.length, 0);
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
    end.setUint32(12, csize, true); end.setUint32(16, offset, true);
    return new Blob([...parts, ...central, new Uint8Array(end.buffer)], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  }

  // ---------- lecture ZIP ----------
  async function unzip(buf) {
    const u8 = new Uint8Array(buf), dv = new DataView(buf), out = {};
    let e = u8.length - 22;
    while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
    if (e < 0) throw new Error("Fichier Excel illisible (ce n'est pas un .xlsx).");
    const count = dv.getUint16(e + 10, true); let p = dv.getUint32(e + 16, true);
    const dec = new TextDecoder();
    for (let i = 0; i < count; i++) {
      const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true);
      const nlen = dv.getUint16(p + 28, true), xlen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true), loff = dv.getUint32(p + 42, true);
      const name = dec.decode(u8.subarray(p + 46, p + 46 + nlen));
      p += 46 + nlen + xlen + clen;
      out[name] = { method, csize, loff };
    }
    return async name => {
      const f = out[name]; if (!f) return null;
      const start = f.loff + 30 + dv.getUint16(f.loff + 26, true) + dv.getUint16(f.loff + 28, true);
      const raw = u8.subarray(start, start + f.csize);
      const data = f.method === 0 ? raw : await streamBytes(raw, new DecompressionStream("deflate-raw"));
      return new TextDecoder().decode(data);
    };
  }

  function colIndex(ref) { let n = 0; for (const ch of ref.replace(/[0-9]/g, "")) n = n * 26 + (ch.charCodeAt(0) - 64); return n - 1; }
  function colName(i) { let s = ""; i++; while (i > 0) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; }

  async function readXlsx(buf) {     // [{ name, rows }] pour chaque feuille, dans l'ordre du classeur
    const get = await unzip(buf), dom = new DOMParser();
    const xml = s => dom.parseFromString(s, "application/xml");
    const byTag = (doc, tag) => doc.getElementsByTagNameNS("*", tag);
    let list = [{ name: "Feuille 1", path: "xl/worksheets/sheet1.xml" }];
    const wb = await get("xl/workbook.xml"), rels = await get("xl/_rels/workbook.xml.rels");
    if (wb && rels) {
      const targets = {};
      for (const r of byTag(xml(rels), "Relationship")) { let t = r.getAttribute("Target") || ""; targets[r.getAttribute("Id")] = t.startsWith("/") ? t.slice(1) : "xl/" + t.replace(/^\.\//, ""); }
      const found = [...byTag(xml(wb), "sheet")].map(sh => {
        const rid = sh.getAttribute("r:id") || sh.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "id");
        return { name: sh.getAttribute("name") || "", path: targets[rid] };
      }).filter(x => x.path && /worksheets\//.test(x.path));
      if (found.length) list = found;
    }
    const shared = [];
    const ss = await get("xl/sharedStrings.xml");
    if (ss) for (const si of byTag(xml(ss), "si")) { let t = ""; for (const x of byTag(si, "t")) t += x.textContent; shared.push(t); }
    const out = [];
    for (const sh of list) {
      const sheet = await get(sh.path);
      if (sheet) out.push({ name: sh.name, rows: parseSheetXml(xml(sheet), byTag, shared) });
    }
    if (!out.length) throw new Error("Feuille introuvable dans le fichier Excel.");
    return out;
  }
  function parseSheetXml(doc, byTag, shared) {
    const rows = [];
    for (const r of byTag(doc, "row")) {
      const ri = parseInt(r.getAttribute("r"), 10) - 1, row = [];
      for (const c of byTag(r, "c")) {
        const ref = c.getAttribute("r"), t = c.getAttribute("t");
        const ci = ref ? colIndex(ref) : row.length;
        const v = byTag(c, "v")[0];
        let val = "";
        if (t === "s") val = shared[parseInt(v && v.textContent, 10)] ?? "";
        else if (t === "inlineStr") { let s = ""; for (const x of byTag(c, "t")) s += x.textContent; val = s; }
        else if (t === "b") val = v && v.textContent === "1" ? "VRAI" : "FAUX";
        else if (v) { const n = Number(v.textContent); val = t === "str" || t === "e" || isNaN(n) ? v.textContent : n; }
        row[ci] = val;
      }
      for (let i = 0; i < row.length; i++) if (row[i] === undefined) row[i] = "";
      rows[isNaN(ri) ? rows.length : ri] = row;
    }
    return rows.filter(r => r !== undefined);
  }

  function decodeText(buf) {
    const u8 = new Uint8Array(buf);
    let t = new TextDecoder("utf-8").decode(u8);
    if (t.includes("�")) t = new TextDecoder("windows-1252").decode(u8);
    return t.replace(/^﻿/, "");
  }
  function parseCsv(text) {
    const first = text.split(/\r?\n/)[0] || "";
    const sep = [";", "\t", ",", "|"].map(s => [s, first.split(s).length]).sort((a, b) => b[1] - a[1])[0][0];
    const rows = []; let row = [], cur = "", q = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (q) { if (ch === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; }
      else if (ch === '"') q = true;
      else if (ch === sep) { row.push(cur); cur = ""; }
      else if (ch === "\n" || ch === "\r") { if (ch === "\r" && text[i + 1] === "\n") i++; row.push(cur); rows.push(row); row = []; cur = ""; }
      else cur += ch;
    }
    if (cur !== "" || row.length) { row.push(cur); rows.push(row); }
    return rows.filter(r => r.some(c => String(c).trim() !== ""));
  }

  // .xls exporté en HTML (tableau) : fréquent avec les exports X3 / Crystal
  function parseHtmlTable(text) {
    const doc = new DOMParser().parseFromString(text, "text/html");
    const t = [...doc.querySelectorAll("table")].sort((a, b) => b.rows.length - a.rows.length)[0];
    if (!t) return [];
    return [...t.rows].map(tr => [...tr.cells].map(td => { const v = td.textContent.trim(); const n = Number(v.replace(/\s/g, "").replace(",", ".")); return v !== "" && !isNaN(n) && /^[-\d\s.,]+$/.test(v) ? n : v; }));
  }
  // Ligne d'en-têtes : la première ligne « pleine » de textes (un titre peut la précéder)
  function headerIndex(rows) {
    const width = Math.max(1, ...rows.slice(0, 50).map(r => r.filter(c => String(c).trim() !== "").length));
    for (let i = 0; i < Math.min(rows.length, 30); i++) {
      const cells = rows[i].filter(c => String(c).trim() !== "");
      if (cells.length >= Math.max(2, Math.ceil(width * 0.6)) && cells.every(c => typeof c === "string")) return i;
    }
    return rows.findIndex(r => r.some(c => String(c).trim() !== ""));
  }

  const isHeaderRow = r => { const c = (r || []).filter(x => String(x).trim() !== ""); return c.length >= 2 && c.every(x => typeof x === "string"); };
  const normH = h => String(h ?? "").trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ");
  const nonEmpty = r => r.some(c => String(c).trim() !== "");

  async function read(file, opts) {
    const buf = await file.arrayBuffer();
    const u8 = new Uint8Array(buf);
    let sheets;
    const isZip = u8[0] === 0x50 && u8[1] === 0x4B, isOle = u8[0] === 0xD0 && u8[1] === 0xCF && u8[2] === 0x11 && u8[3] === 0xE0;
    if (isZip) sheets = await readXlsx(buf);
    else if (isOle) { if (!window.XLS) throw new Error("Lecture .xls indisponible."); sheets = XLS.readAll(buf); }
    else {
      const text = decodeText(buf);
      sheets = [{ name: "", rows: /^\s*</.test(text) && /<table/i.test(text) ? parseHtmlTable(text) : parseCsv(text) }];
    }
    sheets.forEach(s => { s.rows = s.rows.map(r => (r || []).map(c => typeof c === "string" ? c.trim() : c)); });
    const tout = opts && opts.toutesFeuilles;
    // feuille de référence : la première qui contient des données (seulement la première sans l'option)
    const refIdx = tout ? Math.max(0, sheets.findIndex(s => s.rows.some(nonEmpty))) : 0;
    const ref = sheets[refIdx];
    const hi = Math.max(0, headerIndex(ref.rows));
    const headers = (ref.rows[hi] || []).map(h => String(h).trim());
    const rows = [], src = [], feuilles = [];
    const add = (s, from, colMap) => {
      let n = 0;
      for (let i = from; i < s.rows.length; i++) {
        const r = s.rows[i]; if (!r || !nonEmpty(r)) continue;
        rows.push(colMap ? colMap.map(j => j < 0 ? "" : (r[j] ?? "")) : r);
        src.push((sheets.length > 1 ? s.name + " " : "") + (i + 1)); n++;
      }
      return n;
    };
    sheets.forEach((s, k) => {
      if (k === refIdx) { feuilles.push({ nom: s.name, lignes: add(s, hi + 1), retenue: true }); return; }
      if (!tout || k < refIdx) { if (tout || k !== refIdx) feuilles.push({ nom: s.name, lignes: 0, retenue: false, motif: tout ? "vide" : "non lue" }); return; }
      if (!s.rows.some(nonEmpty)) { feuilles.push({ nom: s.name, lignes: 0, retenue: false, motif: "vide" }); return; }
      const h = headerIndex(s.rows), row = s.rows[h] || [];
      if (isHeaderRow(row)) {
        // même en-têtes (dans n'importe quel ordre) : colonnes recalées sur la feuille de référence
        const idx = new Map(row.map((x, j) => [normH(x), j]).filter(([x]) => x));
        const colMap = headers.map(x => idx.has(normH(x)) ? idx.get(normH(x)) : -1);
        const communs = colMap.filter(j => j >= 0).length, attendus = headers.filter(x => x).length;
        if (communs === attendus) feuilles.push({ nom: s.name, lignes: add(s, h + 1, colMap), retenue: true });
        else feuilles.push({ nom: s.name, lignes: 0, retenue: false, motif: "en-têtes différents" });
      } else {
        // feuille de suite sans en-têtes (export découpé) : même nombre de colonnes
        const w = Math.max(...s.rows.filter(nonEmpty).slice(0, 50).map(r => r.length));
        if (w <= headers.length) feuilles.push({ nom: s.name, lignes: add(s, 0), retenue: true, suite: true });
        else feuilles.push({ nom: s.name, lignes: 0, retenue: false, motif: "colonnes différentes" });
      }
    });
    const titre = ref.rows.slice(0, hi).map(r => r.join(" ")).join(" ").replace(/\s+/g, " ").trim();   // ex. « Borne de site du : SO1 au : SO1 »
    return { headers, rows, src, feuilles, titre };
  }

  // ---------- écriture XLSX ----------
  const escX = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "");
  function sheetXml(rows, widths) {
    const ncol = Math.max(1, ...rows.map(r => r.length));
    const w = widths || Array.from({ length: ncol }, (_, i) => Math.min(60, Math.max(8, ...rows.slice(0, 500).map(r => String(r[i] ?? "").length + 2))));
    let x = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">';
    x += '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>';
    x += "<cols>" + w.map((v, i) => `<col min="${i + 1}" max="${i + 1}" width="${v}" customWidth="1"/>`).join("") + "</cols><sheetData>";
    rows.forEach((r, ri) => {
      x += `<row r="${ri + 1}">`;
      r.forEach((v, ci) => {
        if (v === null || v === undefined || v === "") return;
        const ref = colName(ci) + (ri + 1), st = ri === 0 ? ' s="1"' : "";
        if (typeof v === "number" && isFinite(v)) x += `<c r="${ref}"${st}><v>${v}</v></c>`;
        else x += `<c r="${ref}" t="inlineStr"${st}><is><t xml:space="preserve">${escX(v)}</t></is></c>`;
      });
      x += "</row>";
    });
    x += "</sheetData>";
    if (rows.length > 1) x += `<autoFilter ref="A1:${colName(ncol - 1)}${rows.length}"/>`;
    return x + "</worksheet>";
  }
  const safeSheet = (n, i) => (String(n || "Feuille" + (i + 1)).replace(/[\[\]:*?\/\\]/g, " ").slice(0, 31) || "Feuille" + (i + 1));

  async function build(sheets) {
    const names = sheets.map((s, i) => safeSheet(s.name, i));
    const files = [
      { name: "[Content_Types].xml", data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' + names.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("") + "</Types>" },
      { name: "_rels/.rels", data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>' },
      { name: "xl/workbook.xml", data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' + names.map((n, i) => `<sheet name="${escX(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("") + "</sheets></workbook>" },
      { name: "xl/_rels/workbook.xml.rels", data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + names.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("") + `<Relationship Id="rId${names.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>` },
      { name: "xl/styles.xml", data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF0A3D62"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>' }
    ];
    sheets.forEach((s, i) => files.push({ name: `xl/worksheets/sheet${i + 1}.xml`, data: sheetXml(s.rows, s.widths) }));
    return zip(files);
  }

  async function download(filename, sheets) {
    const blob = await build(sheets);
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = filename.endsWith(".xlsx") ? filename : filename + ".xlsx";
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }

  // Plusieurs fichiers mis bout à bout : les colonnes des fichiers suivants sont recalées sur les en-têtes du premier
  async function readMany(files, opts) {
    files = [...files]; if (files.length === 1) { const r = await read(files[0], opts); r.fichiers = [{ nom: files[0].name, lignes: r.rows.length, retenu: true }]; return r; }
    let headers = null; const titres = [], rows = [], src = [], feuilles = [], fichiers = [];
    for (const f of files) {
      let r;
      try { r = await read(f, opts); } catch (e) { fichiers.push({ nom: f.name, lignes: 0, retenu: false, motif: e.message }); continue; }
      (r.feuilles || []).forEach(x => feuilles.push(Object.assign({}, x, { nom: f.name + (x.nom ? " · " + x.nom : "") })));
      if (!r.rows.length) { fichiers.push({ nom: f.name, lignes: 0, retenu: false, motif: "aucune ligne" }); continue; }
      titres.push(r.titre || "");
      let colMap = null, manquantes = [];
      if (!headers) headers = r.headers;
      else {
        const idx = new Map(r.headers.map((h, j) => [normH(h), j]).filter(([h]) => h));
        colMap = headers.map(h => idx.has(normH(h)) ? idx.get(normH(h)) : -1);
        manquantes = headers.filter((h, i) => h && colMap[i] < 0);
        if (manquantes.length === headers.filter(h => h).length) { fichiers.push({ nom: f.name, lignes: 0, retenu: false, motif: "en-têtes différents du premier fichier" }); continue; }
      }
      r.rows.forEach((row, i) => { rows.push(colMap ? colMap.map(j => j < 0 ? "" : (row[j] ?? "")) : row); src.push(f.name + " " + (r.src ? r.src[i] : i + 2)); });
      fichiers.push({ nom: f.name, lignes: r.rows.length, retenu: true, manquantes });
    }
    if (!headers) throw new Error("Aucune ligne lisible dans les fichiers choisis.");
    return { headers, rows, src, feuilles, fichiers, titre: titres.join(" ") };
  }
  window.XL = { read, readMany, build, download, parseCsv };
})();

/* =====================================================================
   Lecture des fichiers .xls (Excel 97-2003, format BIFF8) sans bibliothèque :
   conteneur OLE2 (CFB) -> flux "Workbook" -> enregistrements BIFF de la 1re feuille.
   XLS.read(arrayBuffer) -> [[cellules], ...]
   ===================================================================== */
(function () {
  const ENDOFCHAIN = 0xFFFFFFFE, FREESECT = 0xFFFFFFFF;

  // ---------- conteneur OLE2 ----------
  function cfbStream(buf, wanted) {
    const dv = new DataView(buf), u8 = new Uint8Array(buf);
    if (dv.getUint32(0, true) !== 0xE011CFD0 || dv.getUint32(4, true) !== 0xE11AB1A1) throw new Error("Ce fichier .xls n'est pas un classeur Excel 97-2003.");
    const ss = 1 << dv.getUint16(30, true), mss = 1 << dv.getUint16(32, true);
    const nFat = dv.getUint32(44, true), dirStart = dv.getUint32(48, true), miniCutoff = dv.getUint32(56, true);
    const miniFatStart = dv.getUint32(60, true), difStart = dv.getUint32(68, true), nDif = dv.getUint32(72, true);
    const off = s => 512 + s * ss;
    // DIFAT -> secteurs de la FAT
    const fatSecs = [];
    for (let i = 0; i < 109 && fatSecs.length < nFat; i++) { const s = dv.getUint32(76 + i * 4, true); if (s !== FREESECT) fatSecs.push(s); }
    let d = difStart;
    for (let k = 0; k < nDif && d !== ENDOFCHAIN && d !== FREESECT; k++) {
      const per = ss / 4 - 1;
      for (let i = 0; i < per && fatSecs.length < nFat; i++) { const s = dv.getUint32(off(d) + i * 4, true); if (s !== FREESECT) fatSecs.push(s); }
      d = dv.getUint32(off(d) + per * 4, true);
    }
    const fat = new Uint32Array(fatSecs.length * ss / 4);
    fatSecs.forEach((s, i) => { for (let j = 0; j < ss / 4; j++) fat[i * ss / 4 + j] = dv.getUint32(off(s) + j * 4, true); });
    const chain = start => { const out = []; let s = start, guard = 0; while (s !== ENDOFCHAIN && s !== FREESECT && s < fat.length && guard++ < 1e7) { out.push(s); s = fat[s]; } return out; };
    const readChain = (start, size) => { const secs = chain(start), out = new Uint8Array(secs.length * ss); secs.forEach((s, i) => out.set(u8.subarray(off(s), off(s) + ss), i * ss)); return size == null ? out : out.subarray(0, size); };
    // répertoire
    const dir = readChain(dirStart), ddv = new DataView(dir.buffer, dir.byteOffset, dir.byteLength), entries = [];
    for (let p = 0; p + 128 <= dir.length; p += 128) {
      const nl = ddv.getUint16(p + 64, true); let name = "";
      for (let i = 0; i < Math.max(0, nl / 2 - 1); i++) name += String.fromCharCode(ddv.getUint16(p + i * 2, true));
      entries.push({ name, type: dir[p + 66], start: ddv.getUint32(p + 116, true), size: ddv.getUint32(p + 120, true) });
    }
    const e = entries.find(x => wanted.includes(x.name) && x.type === 2);
    if (!e) throw new Error("Aucune feuille Excel trouvée dans ce fichier .xls.");
    if (e.size >= miniCutoff) return readChain(e.start, e.size);
    // petit flux : mini-FAT
    const root = entries[0], mini = readChain(root.start), mfat = readChain(miniFatStart), mdv = new DataView(mfat.buffer, mfat.byteOffset, mfat.byteLength);
    const out = new Uint8Array(e.size); let s = e.start, p = 0;
    while (s !== ENDOFCHAIN && p < e.size) { out.set(mini.subarray(s * mss, s * mss + Math.min(mss, e.size - p)), p); p += mss; s = mdv.getUint32(s * 4, true); }
    return out;
  }

  // ---------- BIFF8 ----------
  function rk(v) {
    let n;
    if (v & 2) n = v >> 2;
    else { const b = new DataView(new ArrayBuffer(8)); b.setUint32(4, v & 0xFFFFFFFC, true); b.setUint32(0, 0, true); n = b.getFloat64(0, true); }
    return v & 1 ? n / 100 : n;
  }
  // Lecture de chaînes à travers les enregistrements CONTINUE
  function SegReader(segs) { this.segs = segs; this.si = 0; this.p = 0; }
  SegReader.prototype = {
    cur() { return this.segs[this.si]; },
    left() { return this.cur().length - this.p; },
    next() { this.si++; this.p = 0; },
    u8() { if (this.left() < 1) this.next(); return this.cur()[this.p++]; },
    u16() { if (this.left() < 2) this.next(); const s = this.cur(); const v = s[this.p] | (s[this.p + 1] << 8); this.p += 2; return v; },
    u32() { if (this.left() < 4) this.next(); const s = this.cur(); const v = (s[this.p] | (s[this.p + 1] << 8) | (s[this.p + 2] << 16)) + s[this.p + 3] * 16777216; this.p += 4; return v; },
    skip(n) { while (n > 0) { const l = this.left(); if (l === 0) { this.next(); continue; } const k = Math.min(l, n); this.p += k; n -= k; } },
    str() {
      const cch = this.u16(); let flags = this.u8();
      let runs = 0, ext = 0;
      if (flags & 0x08) runs = this.u16();
      if (flags & 0x04) ext = this.u32();
      let out = "", n = 0;
      while (n < cch) {
        if (this.left() === 0) { this.next(); flags = this.u8(); }   // CONTINUE : nouvel octet d'options
        const wide = flags & 1, s = this.cur();
        const can = Math.min(cch - n, Math.floor(this.left() / (wide ? 2 : 1)));
        for (let i = 0; i < can; i++) { out += String.fromCharCode(wide ? s[this.p] | (s[this.p + 1] << 8) : s[this.p]); this.p += wide ? 2 : 1; }
        n += can;
        if (can === 0 && n < cch) { this.next(); flags = this.u8(); }
      }
      this.skip(runs * 4 + ext);
      return out;
    }
  };
  function xlUnicode(u8, p, cchBytes) {
    const cch = cchBytes === 1 ? u8[p] : u8[p] | (u8[p + 1] << 8); p += cchBytes;
    const wide = u8[p++] & 1; let s = "";
    for (let i = 0; i < cch; i++) { s += String.fromCharCode(wide ? u8[p] | (u8[p + 1] << 8) : u8[p]); p += wide ? 2 : 1; }
    return s;
  }

  function parseBiff(wb) {
    const dv = new DataView(wb.buffer, wb.byteOffset, wb.byteLength);
    const recs = [];
    for (let p = 0; p + 4 <= wb.length;) { const t = dv.getUint16(p, true), l = dv.getUint16(p + 2, true); recs.push({ t, p: p + 4, l }); p += 4 + l; }
    const body = r => wb.subarray(r.p, r.p + r.l);
    // flux global : SST et feuilles de calcul (BOUNDSHEET, type 0 = feuille de calcul)
    let sst = []; const sheets = [];
    for (let i = 0; i < recs.length; i++) {
      const r = recs[i];
      if (r.t === 0x0085) { const b = body(r); if (b[5] === 0) { let name = ""; try { name = xlUnicode(b, 6, 1); } catch (e) { name = "Feuille " + (sheets.length + 1); } sheets.push({ name, pos: dv.getUint32(r.p, true) }); } }
      if (r.t === 0x00FC) {
        const segs = [body(r)]; let j = i + 1;
        while (j < recs.length && recs[j].t === 0x003C) segs.push(body(recs[j++]));
        const rd = new SegReader(segs); rd.u32(); const n = rd.u32();
        for (let k = 0; k < n; k++) { try { sst.push(rd.str()); } catch (e) { break; } }
      }
      if (r.t === 0x000A) break;                                     // fin du flux global
    }
    if (!sheets.length) throw new Error("Feuille introuvable dans le fichier .xls.");
    return sheets.map(sh => ({ name: sh.name, rows: readSheet(recs, body, dv, sst, sh.pos) }));
  }

  function readSheet(recs, body, dv, sst, sheetPos) {
    const rows = [];
    const put = (r, c, v) => { (rows[r] = rows[r] || [])[c] = v; };
    let start = recs.findIndex(r => r.p - 4 === sheetPos); if (start < 0) start = 0;
    let pendingFormula = null;
    for (let i = start + 1; i < recs.length; i++) {
      const r = recs[i], b = body(r), p = r.p;
      if (r.t === 0x000A) break;                                     // EOF de la feuille
      switch (r.t) {
        case 0x00FD: put(dv.getUint16(p, true), dv.getUint16(p + 2, true), sst[dv.getUint32(p + 6, true)] ?? ""); break;        // LABELSST
        case 0x0203: put(dv.getUint16(p, true), dv.getUint16(p + 2, true), dv.getFloat64(p + 6, true)); break;                  // NUMBER
        case 0x027E: put(dv.getUint16(p, true), dv.getUint16(p + 2, true), rk(dv.getUint32(p + 6, true))); break;               // RK
        case 0x00BD: { const row = dv.getUint16(p, true), c0 = dv.getUint16(p + 2, true), n = (r.l - 6) / 6;                    // MULRK
          for (let k = 0; k < n; k++) put(row, c0 + k, rk(dv.getUint32(p + 4 + k * 6 + 2, true))); break; }
        case 0x0204: put(dv.getUint16(p, true), dv.getUint16(p + 2, true), xlUnicode(b, 6, 2)); break;                          // LABEL
        case 0x00D6: put(dv.getUint16(p, true), dv.getUint16(p + 2, true), xlUnicode(b, 6, 2)); break;                          // RSTRING
        case 0x0205: { const v = b[6], isErr = b[7]; put(dv.getUint16(p, true), dv.getUint16(p + 2, true), isErr ? "" : (v ? "VRAI" : "FAUX")); break; } // BOOLERR
        case 0x0006: { const row = dv.getUint16(p, true), col = dv.getUint16(p + 2, true);                                         // FORMULA
          if (dv.getUint16(p + 12, true) === 0xFFFF) { const k = b[6]; if (k === 0) pendingFormula = [row, col]; else if (k === 1) put(row, col, b[8] ? "VRAI" : "FAUX"); else put(row, col, ""); }
          else put(row, col, dv.getFloat64(p + 6, true)); break; }
        case 0x0207: if (pendingFormula) { put(pendingFormula[0], pendingFormula[1], xlUnicode(b, 0, 2)); pendingFormula = null; } break; // STRING
      }
    }
    const out = [];
    for (let i = 0; i < rows.length; i++) { const r = rows[i] || []; for (let j = 0; j < r.length; j++) if (r[j] === undefined) r[j] = ""; out.push(r); }
    return out;
  }

  const readAll = buf => parseBiff(cfbStream(buf, ["Workbook", "Book"]));     // [{ name, rows }] pour chaque feuille
  const read = buf => readAll(buf)[0].rows;                                     // première feuille
  window.XLS = { read, readAll };
})();

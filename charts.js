/* Graphiques en barres horizontales (SVG), sans bibliothèque externe.
   Palette : couleurs catégorielles validées (bleu, orange) + gris neutre pour le « reste ». */
(function () {
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fmt = n => Number(n || 0).toLocaleString("fr-FR", { maximumFractionDigits: 1 });
  const COL = { s1: "#257de0", s2: "#f47230", reste: "#d3d8de" };
  let tip;
  function tipEl() { if (!tip) { tip = document.createElement("div"); tip.id = "tip"; document.body.appendChild(tip); } return tip; }
  function hover(svgHost) {
    svgHost.addEventListener("mousemove", ev => {
      const t = ev.target.closest("[data-tip]"), el = tipEl();
      if (!t) { el.style.display = "none"; return; }
      el.innerHTML = t.getAttribute("data-tip"); el.style.display = "block";
      const x = Math.min(ev.clientX + 14, window.innerWidth - el.offsetWidth - 8);
      el.style.left = x + "px"; el.style.top = (ev.clientY + 14) + "px";
    });
    svgHost.addEventListener("mouseleave", () => { tipEl().style.display = "none"; });
  }
  function niceMax(v) { if (v <= 0) return 1; const p = Math.pow(10, Math.floor(Math.log10(v))); const m = v / p; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p; }

  // rows: [{label, parts:[n1, n2, ...], end?: "texte en bout de barre", tip}]
  // series: [{name, color}] — une seule série = barres simples, sans légende
  function bars(host, rows, series, opts = {}) {
    const W = 920, LW = opts.labelWidth || 190, RW = 70, rowH = 26, top = 26, gap = 7;
    const plotW = W - LW - RW;
    // graduations « rondes » et entières (comptages)
    const dataMax = Math.max(1, ...rows.map(r => r.parts.reduce((s, x) => s + x, 0)));
    const raw = dataMax / 4, p10 = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / p10;
    const step = Math.max(1, (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p10);
    const istep = Number.isInteger(step) ? step : Math.ceil(step);
    const max = opts.max || Math.ceil(dataMax / istep) * istep;
    const H = top + rows.length * rowH + 8;
    const X = v => v / max * plotW;
    const ticks = []; for (let t = 0; t <= max + 1e-9; t += istep) ticks.push(t);
    let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(opts.title || "")}">`;
    s += ticks.map(t => `<line class="grid" x1="${LW + X(t)}" x2="${LW + X(t)}" y1="${top - 6}" y2="${H - 6}"/><text class="sub" x="${LW + X(t)}" y="${top - 10}" text-anchor="middle">${fmt(t)}${opts.unit || ""}</text>`).join("");
    rows.forEach((r, i) => {
      const y = top + i * rowH + gap / 2, bh = rowH - gap;
      s += `<text class="lab" x="${LW - 8}" y="${y + bh / 2 + 4}" text-anchor="end">${esc(r.label.length > 30 ? r.label.slice(0, 29) + "…" : r.label)}</text>`;
      let x0 = LW;
      r.parts.forEach((v, j) => {
        if (!v) return;
        const w = Math.max(X(v) - (j < r.parts.length - 1 ? 2 : 0), 1.5);
        const isLast = r.parts.slice(j + 1).every(z => !z);
        s += `<rect class="m" x="${x0}" y="${y}" width="${w}" height="${bh}" rx="${isLast ? 4 : 0}" fill="${series[j].color}" data-tip="${esc(r.tip || (r.label + " — " + series[j].name + " : " + fmt(v)))}"/>`;
        if (isLast && w > 8) s += `<rect x="${x0}" y="${y}" width="${Math.min(4, w)}" height="${bh}" fill="${series[j].color}" pointer-events="none"/>`;
        x0 += X(v);
      });
      s += `<text class="val" x="${x0 + 6}" y="${y + bh / 2 + 4}">${esc(r.end ?? fmt(r.parts.reduce((a, b) => a + b, 0)))}</text>`;
      s += `<rect x="0" y="${y - gap / 2}" width="${LW}" height="${rowH}" fill="transparent" data-tip="${esc(r.tip || r.label)}"/>`;
    });
    s += `<line class="axis" x1="${LW}" x2="${LW}" y1="${top - 6}" y2="${H - 6}"/></svg>`;
    const legend = series.length > 1 ? `<div class="legend">${series.map(x => `<span><i style="background:${x.color}"></i>${esc(x.name)}</span>`).join("")}</div>` : "";
    host.innerHTML = rows.length ? legend + `<div class="chart">${s}</div>` : `<p class="muted" style="text-align:center">Aucune donnée.</p>`;
    if (!host.dataset.hover) { hover(host); host.dataset.hover = "1"; }
  }
  window.Charts = { bars, COL };
})();

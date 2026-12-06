// Small dependency-free SVG charts (donut, bars, line). I drew these by hand instead of loading Chart.js
// so the app keeps working offline and nothing has to be downloaded first.
// Charts are painted after the page renders, once we know how wide their container really is.
(function () {
  'use strict';
  const u = PW.util;

  const palette = ['#78977B', '#405E49', '#C9B79C', '#E0A265', '#5F8A8B', '#A3A86B', '#B98B73', '#8FA9C4', '#C7A6B5', '#9AA59D'];
  const registry = {};
  let counter = 0;

  function compact(n) {
    const abs = Math.abs(n);
    if (abs >= 1e6) return (n / 1e6).toFixed(1).replace(/\.0$/, '') + 'M';
    if (abs >= 1e3) return (n / 1e3).toFixed(abs >= 1e4 ? 0 : 1).replace(/\.0$/, '') + 'k';
    return String(Math.round(n));
  }
  // Pick a top value whose four tick marks land on round numbers (e.g. 0, 1.5k, 3k, 4.5k, 6k).
  function niceMax(max) {
    if (max <= 0) return 100;
    const pow = Math.pow(10, Math.floor(Math.log10(max)));
    const f = max / pow;
    const steps = [1, 1.6, 2, 3, 4, 6, 8, 10];
    const step = steps.find((x) => f <= x) || 10;
    return step * pow;
  }
  const cssVar = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

  // Returns a placeholder; paint() fills it in with the right width.
  function slot(drawFn, className) {
    const id = 'ch' + (++counter);
    registry[id] = drawFn;
    return '<div class="chart-slot ' + (className || '') + '" data-chart="' + id + '"></div>';
  }
  function paint(root) {
    root.querySelectorAll('.chart-slot').forEach((el) => {
      const fn = registry[el.dataset.chart];
      if (fn) el.innerHTML = fn(Math.max(200, el.clientWidth || 300));
    });
  }
  function reset() { Object.keys(registry).forEach((k) => delete registry[k]); }

  // data: [{label, value}]; returns a donut with the total in the middle and a legend beside/below it.
  function donut(data, opts) {
    opts = opts || {};
    const items = data.filter((d) => d.value > 0);
    const total = items.reduce((a, d) => a + d.value, 0);
    const size = 190, r = 70, c = 2 * Math.PI * r, sw = 26;
    let svg = '<svg class="donut" viewBox="0 0 ' + size + ' ' + size + '" role="img" aria-label="' + u.esc(opts.label || 'Breakdown chart') + '">';
    svg += '<circle cx="95" cy="95" r="' + r + '" fill="none" stroke="' + cssVar('--chart-track') + '" stroke-width="' + sw + '"/>';
    let offset = 0;
    items.forEach((d, i) => {
      const len = (d.value / total) * c;
      const color = d.color || palette[i % palette.length];
      svg += '<circle cx="95" cy="95" r="' + r + '" fill="none" stroke="' + color + '" stroke-width="' + sw + '" stroke-dasharray="' + Math.max(0, len - (items.length > 1 ? 2 : 0)) + ' ' + c + '" stroke-dashoffset="' + (-offset) + '" transform="rotate(-90 95 95)"><title>' + u.esc(d.label) + ': ' + u.money(d.value) + ' (' + u.pct((d.value / total) * 100) + ')</title></circle>';
      offset += len;
    });
    svg += '<text x="95" y="91" text-anchor="middle" class="donut-label">' + u.esc(opts.centerLabel || 'Total') + '</text>';
    svg += '<text x="95" y="111" text-anchor="middle" class="donut-value">' + (total ? u.money(total) : '—') + '</text></svg>';
    let legend = '<ul class="legend">';
    items.forEach((d, i) => {
      legend += '<li><span class="dot" style="background:' + (d.color || palette[i % palette.length]) + '"></span><span class="legend-name">' + u.esc(d.label) + '</span><span class="legend-val">' + u.money(d.value) + '</span><span class="legend-pct">' + u.pct((d.value / total) * 100) + '</span></li>';
    });
    legend += '</ul>';
    return '<div class="donut-wrap">' + svg + (items.length ? legend : '<p class="muted center">Nothing to show yet.</p>') + '</div>';
  }

  // series: [{name, values, color}]. Grouped vertical bars.
  function bars(width, labels, series, opts) {
    opts = opts || {};
    const H = opts.height || 240, padL = 44, padR = 8, padT = 12, padB = 30;
    const W = width, plotW = W - padL - padR, plotH = H - padT - padB;
    const all = series.reduce((a, s) => a.concat(s.values), []);
    const max = niceMax(Math.max.apply(null, all.concat([0])));
    const text = cssVar('--text-2'), grid = cssVar('--border');
    let svg = '<svg class="chart-svg" viewBox="0 0 ' + W + ' ' + H + '" width="100%" role="img" aria-label="' + u.esc(opts.label || 'Bar chart') + '">';
    for (let i = 0; i <= 4; i++) {
      const y = padT + plotH - (plotH * i) / 4;
      svg += '<line x1="' + padL + '" x2="' + (W - padR) + '" y1="' + y + '" y2="' + y + '" stroke="' + grid + '" stroke-width="1"/>';
      svg += '<text x="' + (padL - 8) + '" y="' + (y + 4) + '" text-anchor="end" font-size="11" fill="' + text + '">' + compact((max * i) / 4) + '</text>';
    }
    const n = labels.length; const slotW = plotW / Math.max(1, n);
    const groupW = Math.min(slotW * 0.7, 56 * series.length);
    const barW = groupW / series.length;
    const every = Math.ceil(n / Math.max(1, Math.floor(plotW / 44)));
    labels.forEach((label, i) => {
      const gx = padL + slotW * i + (slotW - groupW) / 2;
      series.forEach((s, j) => {
        const v = s.values[i] || 0; const h = (v / max) * plotH;
        const x = gx + barW * j + (series.length > 1 ? 1 : 0), w = Math.max(2, barW - (series.length > 1 ? 2 : 0));
        if (h > 0) svg += '<rect x="' + x + '" y="' + (padT + plotH - h) + '" width="' + w + '" height="' + h + '" rx="' + Math.min(5, w / 2) + '" fill="' + (s.color || palette[j]) + '"><title>' + u.esc(label) + (series.length > 1 ? ' - ' + u.esc(s.name) : '') + ': ' + u.money(v) + '</title></rect>';
      });
      if (i % every === 0) svg += '<text x="' + (padL + slotW * i + slotW / 2) + '" y="' + (H - 10) + '" text-anchor="middle" font-size="11" fill="' + text + '">' + u.esc(label) + '</text>';
    });
    svg += '</svg>';
    if (series.length > 1) {
      svg += '<ul class="legend legend-inline">' + series.map((s, j) => '<li><span class="dot" style="background:' + (s.color || palette[j]) + '"></span>' + u.esc(s.name) + '</li>').join('') + '</ul>';
    }
    return svg;
  }

  function line(width, labels, values, opts) {
    opts = opts || {};
    const H = opts.height || 220, padL = 44, padR = 12, padT = 14, padB = 30;
    const W = width, plotW = W - padL - padR, plotH = H - padT - padB;
    const max = niceMax(Math.max.apply(null, values.concat([0])));
    const text = cssVar('--text-2'), grid = cssVar('--border'), color = opts.color || palette[0];
    const n = values.length; const stepX = n > 1 ? plotW / (n - 1) : 0;
    const pt = (v, i) => [padL + (n > 1 ? stepX * i : plotW / 2), padT + plotH - (v / max) * plotH];
    let svg = '<svg class="chart-svg" viewBox="0 0 ' + W + ' ' + H + '" width="100%" role="img" aria-label="' + u.esc(opts.label || 'Line chart') + '">';
    for (let i = 0; i <= 4; i++) {
      const y = padT + plotH - (plotH * i) / 4;
      svg += '<line x1="' + padL + '" x2="' + (W - padR) + '" y1="' + y + '" y2="' + y + '" stroke="' + grid + '"/>';
      svg += '<text x="' + (padL - 8) + '" y="' + (y + 4) + '" text-anchor="end" font-size="11" fill="' + text + '">' + compact((max * i) / 4) + '</text>';
    }
    if (n) {
      const pts = values.map(pt);
      const d = pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ');
      if (n > 1) svg += '<path d="' + d + ' L' + pts[n - 1][0].toFixed(1) + ' ' + (padT + plotH) + ' L' + pts[0][0].toFixed(1) + ' ' + (padT + plotH) + ' Z" fill="' + color + '" opacity="0.14"/>';
      svg += '<path d="' + d + '" fill="none" stroke="' + color + '" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/>';
      const every = Math.ceil(n / Math.max(1, Math.floor(plotW / 56)));
      pts.forEach((p, i) => {
        svg += '<circle cx="' + p[0].toFixed(1) + '" cy="' + p[1].toFixed(1) + '" r="' + (n > 20 ? 0 : 3.5) + '" fill="' + cssVar('--surface') + '" stroke="' + color + '" stroke-width="2"><title>' + u.esc(labels[i]) + ': ' + u.money(values[i]) + '</title></circle>';
        if (i % every === 0 || i === n - 1) svg += '<text x="' + p[0].toFixed(1) + '" y="' + (H - 10) + '" text-anchor="' + (i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle') + '" font-size="11" fill="' + text + '">' + u.esc(labels[i]) + '</text>';
      });
    }
    return svg + '</svg>';
  }

  PW.charts = { palette: palette, slot: slot, paint: paint, reset: reset, donut: donut, bars: bars, line: line };
})();

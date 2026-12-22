(() => {
  "use strict";

  /* ---------- konstanta & util ---------- */
  const CLASSES = ["negative", "neutral", "positive"];
  const DISPLAY = { negative: "Negatif", neutral: "Netral", positive: "Positif" };
  const COLORS = { negative: "#bf5147", neutral: "#d99a2b", positive: "#2f8f83" };
  const TAGC = { negative: "red", neutral: "amber", positive: "teal" };

  const nf = (n) => Number(n).toLocaleString("id-ID");
  const f3 = (v) => Number(v).toFixed(3).replace(".", ",");
  const f4 = (v) => Number(v).toFixed(4).replace(".", ",");
  const pct = (v, d = 2) => (Number(v) * 100).toFixed(d).replace(".", ",");
  const esc = (s) => String(s == null ? "" : s)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const set = (id, text) => { const el = document.getElementById(id); if (el) el.textContent = text; };
  const setHTML = (id, html) => { const el = document.getElementById(id); if (el) el.innerHTML = html; };
  const tag = (label) => `<span class="tag ${TAGC[label] || "blue"}">${DISPLAY[label] || label}</span>`;

  let M = null;

  /* ============================================================
     RINGKASAN
     ============================================================ */
  function renderRingkasan() {
    const indo = M.models["indobert-p1"].test;
    const nusa = M.models["nusabert"].test;
    const accDiff = (indo.accuracy - nusa.accuracy) * 100;

    setHTML("kpi-indo-acc", `${pct(indo.accuracy)}<small>%</small>`);
    set("kpi-indo-acc-sub", `▲ ${accDiff.toFixed(2).replace(".", ",")} pp vs NusaBERT`);
    set("kpi-indo-f1", f3(indo.f1_macro));
    set("kpi-indo-f1-sub", `Presisi ${f3(indo.precision_macro)} · Recall ${f3(indo.recall_macro)}`);
    setHTML("kpi-nusa-acc", `${pct(nusa.accuracy)}<small>%</small>`);
    set("kpi-nusa-acc-sub", `▼ ${accDiff.toFixed(2).replace(".", ",")} pp vs IndoBERT`);
    set("kpi-nusa-f1", f3(nusa.f1_macro));
    set("kpi-nusa-f1-sub", `Presisi ${f3(nusa.precision_macro)} · Recall ${f3(nusa.recall_macro)}`);
    set("kpi-total", nf(M.dataset.clean));
    set("kpi-total-sub", `${nf(M.dataset.raw)} mentah · ${M.dataset.duplicates} duplikat · ${M.dataset.missing} NaN`);

    renderConfChart();
    renderDonut();

    /* tabel kinerja per kelas · IndoBERT */
    const statusOf = (f1) => f1 >= 0.88 ? '<span class="tag teal">Baik</span>'
      : f1 >= 0.82 ? '<span class="tag blue">Stabil</span>'
      : '<span class="tag amber">Perlu ditinjau</span>';
    document.querySelector("#summary-table tbody").innerHTML = indo.per_class.map(c =>
      `<tr><td>${tag(c.label)}</td><td class="num">${f3(c.precision)}</td><td class="num">${f3(c.recall)}</td>` +
      `<td class="num">${f3(c.f1)}</td><td class="num">${nf(c.support)}</td><td>${statusOf(c.f1)}</td></tr>`
    ).join("");

    /* kelas paling sering tertukar */
    const pairs = [];
    indo.confusion.forEach((row, i) => row.forEach((v, j) => {
      if (i !== j && v > 0) pairs.push({ act: CLASSES[i], pred: CLASSES[j], v });
    }));
    pairs.sort((a, b) => b.v - a.v);
    const top = pairs.slice(0, 5);
    setHTML("mix-list", top.map(p =>
      `<div class="hrow" style="grid-template-columns:minmax(0,1fr) 54px 34px">
         <span class="name" title="${DISPLAY[p.act]} → ${DISPLAY[p.pred]}">${DISPLAY[p.act]} <span style="color:var(--muted-2)">→</span> ${DISPLAY[p.pred]}</span>
         <div class="htrack"><div class="hfill" style="width:${(p.v / top[0].v) * 100}%;background:var(--red)"></div></div>
         <span class="hval">${p.v}</span></div>`
    ).join(""));

    /* konfigurasi training */
    const t = M.training;
    setHTML("cfg-list", `
      <div class="def"><dt>Epoch</dt><dd>${t.epochs}</dd></div>
      <div class="def"><dt>Batch</dt><dd>${t.batch_size}</dd></div>
      <div class="def"><dt>Learning rate</dt><dd>2e-5</dd></div>
      <div class="def"><dt>Max token</dt><dd>${t.max_length}</dd></div>
      <div class="def"><dt>Seed</dt><dd>${t.seed}</dd></div>
      <div class="def"><dt>Split</dt><dd>80 / 10 / 10</dd></div>`);
  }

  function renderDonut() {
    const counts = M.dataset.label_counts;
    const entries = CLASSES.map(k => [k, counts[k]]).sort((a, b) => b[1] - a[1]);
    const tot = entries.reduce((a, [, v]) => a + v, 0);
    const r = 52, cx = 70, cy = 70, C = 2 * Math.PI * r;
    let off = 0;
    const segs = entries.map(([k, v]) => {
      const len = (v / tot) * C;
      const s = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${COLORS[k]}" stroke-width="16"
        stroke-dasharray="${len.toFixed(2)} ${(C - len).toFixed(2)}" stroke-dashoffset="${(-off).toFixed(2)}"
        transform="rotate(-90 ${cx} ${cy})"><title>${DISPLAY[k]}: ${nf(v)} (${pct(v / tot, 1)}%)</title></circle>`;
      off += len;
      return s;
    }).join("");
    const legend = entries.map(([k, v]) =>
      `<div class="legend-row"><span class="swatch" style="background:${COLORS[k]}"></span>` +
      `<span class="lname">${DISPLAY[k]}</span><span class="lval">${nf(v)} · ${pct(v / tot, 1)}%</span></div>`
    ).join("");
    setHTML("donut-chart", `<div style="display:grid;grid-template-columns:140px minmax(0,1fr);gap:10px;align-items:center">
      <svg viewBox="0 0 140 140" width="140" height="140" role="img" aria-label="Komposisi kelas sentimen">
        ${segs}
        <text x="${cx}" y="${cy - 2}" text-anchor="middle" font-size="18" font-weight="600" fill="#1f2430">${nf(tot)}</text>
        <text x="${cx}" y="${cy + 13}" text-anchor="middle" font-size="8" fill="#8b93a3" font-family="IBM Plex Mono, monospace" letter-spacing="1">TEKS</text>
      </svg>
      <div class="legend">${legend}</div>
    </div>`);
    set("donut-sub", `${nf(tot)} teks bersih`);
  }

  function renderConfChart() {
    const bins = M.confidence_hist.bins;
    const w = 720, h = 220, pad = { t: 12, r: 10, b: 26, l: 36 };
    const iw = w - pad.l - pad.r, ih = h - pad.t - pad.b;
    const maxV = Math.max(...bins.map(b => b.count));
    const step = maxV > 600 ? 250 : maxV > 200 ? 100 : 50;
    const niceMax = Math.ceil(maxV / step) * step;
    const bw = iw / bins.length;
    const y = (v) => pad.t + ih - (v / niceMax) * ih;
    const grid = [];
    for (let v = 0; v <= niceMax; v += step) {
      grid.push(`<line class="grid-line" x1="${pad.l}" x2="${w - pad.r}" y1="${y(v)}" y2="${y(v)}"></line>` +
        `<text class="axis-text" x="${pad.l - 6}" y="${y(v) + 3}" text-anchor="end">${nf(v)}</text>`);
    }
    const bars = bins.map((b, i) => {
      const x = pad.l + i * bw + bw * 0.18;
      const bwid = bw * 0.64;
      const top = y(b.count);
      const col = i === bins.length - 1 ? "#3b6ea5" : "#9db8d8";
      return `<rect x="${x}" y="${top}" width="${bwid}" height="${pad.t + ih - top}" rx="2" fill="${col}">` +
        `<title>${b.label}: ${nf(b.count)} prediksi</title></rect>` +
        `<text class="axis-text" x="${x + bwid / 2}" y="${h - 7}" text-anchor="middle">${b.label}</text>` +
        `<text class="axis-text" x="${x + bwid / 2}" y="${top - 4}" text-anchor="middle" style="fill:#3b4252">${nf(b.count)}</text>`;
    }).join("");
    setHTML("conf-chart",
      `<svg class="chart-svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="Histogram keyakinan prediksi model IndoBERT p1">
        ${grid.join("")}${bars}
      </svg>`);
    set("conf-sub", "IndoBERT p1 · 991 prediksi data uji · sumbu: skor keyakinan, sumbu-Y: jumlah prediksi");
  }

  /* ============================================================
     DATASET
     ============================================================ */
  function renderDataset() {
    const d = M.dataset, s = M.split;
    set("ds-raw", nf(d.raw));
    set("ds-missing", nf(d.missing));
    set("ds-dup", nf(d.duplicates));
    set("ds-clean", nf(d.clean));

    const counts = d.label_counts;
    const maxC = Math.max(...CLASSES.map(k => counts[k]));
    setHTML("dist-bars", CLASSES.map(k =>
      `<div class="hrow"><span class="name">${DISPLAY[k]}</span><div class="htrack">` +
      `<div class="hfill" style="width:${((counts[k] / maxC) * 100).toFixed(1)}%;background:${COLORS[k]}" title="${pct(counts[k] / d.clean, 1)}%"></div></div>` +
      `<span class="hval" title="${pct(counts[k] / d.clean, 1)}%">${nf(counts[k])}</span></div>`
    ).join(""));
    set("dist-note", `negative ${pct(counts.negative / d.clean, 1)}% · neutral ${pct(counts.neutral / d.clean, 1)}% · positive ${pct(counts.positive / d.clean, 1)}%. ` +
      `Selisih terbesar positive–negative = ${nf(counts.positive - counts.negative)} teks.`);

    const bins = d.length_bins;
    const maxB = Math.max(...bins.map(b => b.count));
    setHTML("len-bars", bins.map(b =>
      `<div class="hrow"><span class="name">${b.label} kata</span><div class="htrack">` +
      `<div class="hfill" style="width:${((b.count / maxB) * 100).toFixed(1)}%" title="${b.pct}%"></div></div>` +
      `<span class="hval">${nf(b.count)}</span></div>`
    ).join(""));
    set("len-note", `Rata-rata ${String(d.words_avg).replace(".", ",")} kata · median ${String(d.words_median).replace(".", ",")} kata · terpanjang ${nf(d.words_max)} kata. ` +
      `Model memotong teks di 128 token.`);

    set("q-raw", `${nf(d.raw)} baris`);
    set("q-missing", `${d.missing} baris (teks "nan")`);
    set("q-dup", `${d.duplicates} baris`);
    set("q-clean", `${nf(d.clean)} baris`);
    set("q-empty", `${d.empty_after_cleaning} baris (tetap dihitung)`);

    set("sp-train", `${nf(s.train)} (80%)`);
    set("sp-val", `${nf(s.val)} (10%)`);
    set("sp-test", `${nf(s.test)} (10%)`);

    setHTML("sample-table", (d.samples || []).map(r =>
      `<tr><td style="max-width:330px" title="${esc(r.text)}">${esc(r.text)}</td>` +
      `<td style="max-width:330px;color:var(--muted)" title="${esc(r.clean_text)}">${esc(r.clean_text)}</td>` +
      `<td>${tag(r.label)}</td><td class="num">${r.words}</td></tr>`
    ).join(""));
  }

  /* ============================================================
     PERFORMA
     ============================================================ */
  const state = { reportModel: "indobert-p1", cmModel: "indobert-p1", errModel: "indobert-p1" };

  function renderPerforma() {
    const indo = M.models["indobert-p1"].test;
    const nusa = M.models["nusabert"].test;

    setHTML("p-indo-acc", `${pct(indo.accuracy)}<small>%</small>`);
    set("p-indo-acc-sub", `${nf(indo.correct)} / ${nf(indo.support)} benar`);
    set("p-indo-f1", f3(indo.f1_macro));
    setHTML("p-nusa-acc", `${pct(nusa.accuracy)}<small>%</small>`);
    set("p-nusa-acc-sub", `${nf(nusa.correct)} / ${nf(nusa.support)} benar`);
    set("p-nusa-f1", f3(nusa.f1_macro));

    const mcn = M.mcnemar;
    set("p-mcn-p", mcn.significant ? "0,0001" : f4(mcn.p_value));
    set("p-mcn-sub", mcn.significant ? "signifikan (α = 0,05)" : "tidak signifikan (α = 0,05)");

    /* tabel perbandingan model */
    document.querySelector("#cmp-table tbody").innerHTML = ["indobert-p1", "nusabert"].map(key => {
      const t = M.models[key].test;
      const bv = M.best_val[key];
      const nm = key === "indobert-p1" ? `<td class="strong">${M.models[key].name}</td>` : `<td>${M.models[key].name}</td>`;
      return `<tr>${nm}<td class="num">${f4(t.accuracy)}</td><td class="num">${f4(t.f1_macro)}</td>` +
        `<td class="num">${f4(t.f1_weighted)}</td><td class="num">${f4(bv.eval_f1_macro)}</td></tr>`;
    }).join("");

    /* McNemar */
    setHTML("mcn-list", `
      <div class="def"><dt>Keduanya benar</dt><dd>${nf(mcn.both_correct)} teks</dd></div>
      <div class="def"><dt>Hanya IndoBERT benar</dt><dd>${nf(mcn.indobert_only)} teks</dd></div>
      <div class="def"><dt>Hanya NusaBERT benar</dt><dd>${nf(mcn.nusabert_only)} teks</dd></div>
      <div class="def"><dt>Keduanya salah</dt><dd>${nf(mcn.both_wrong)} teks</dd></div>
      <div class="def"><dt>Statistik χ²</dt><dd>${String(mcn.statistic).replace(".", ",")}</dd></div>
      <div class="def"><dt>p-value</dt><dd>${String(mcn.p_value).replace(".", ",")}</dd></div>
      <div class="def"><dt>Kesimpulan</dt><dd>${mcn.significant ? '<span class="tag teal">Berbeda signifikan</span>' : '<span class="tag amber">Tidak signifikan</span>'}</dd></div>`);

    /* tabs classification report */
    const tabs = document.getElementById("report-tabs");
    tabs.innerHTML = ["indobert-p1", "nusabert"].map(k =>
      `<button class="tab" type="button" role="tab" data-model="${k}" aria-selected="${k === state.reportModel}">${M.models[k].name}</button>`
    ).join("");
    tabs.addEventListener("click", e => {
      const b = e.target.closest(".tab"); if (!b) return;
      state.reportModel = b.dataset.model;
      tabs.querySelectorAll(".tab").forEach(t => t.setAttribute("aria-selected", String(t.dataset.model === state.reportModel)));
      renderReport();
    });
    renderReport();

    /* tabs confusion matrix */
    const cmTabs = document.getElementById("cm-tabs");
    cmTabs.innerHTML = ["indobert-p1", "nusabert"].map(k =>
      `<button class="tab" type="button" role="tab" data-model="${k}" aria-selected="${k === state.cmModel}">${M.models[k].name}</button>`
    ).join("");
    cmTabs.addEventListener("click", e => {
      const b = e.target.closest(".tab"); if (!b) return;
      state.cmModel = b.dataset.model;
      cmTabs.querySelectorAll(".tab").forEach(t => t.setAttribute("aria-selected", String(t.dataset.model === state.cmModel)));
      renderCM();
    });
    renderCM();

    renderValChart();
    renderDeltaBars();
  }

  function renderReport() {
    const t = M.models[state.reportModel].test;
    document.querySelector("#report-table tbody").innerHTML = t.per_class.map(c =>
      `<tr><td>${tag(c.label)}</td><td class="num">${f4(c.precision)}</td><td class="num">${f4(c.recall)}</td>` +
      `<td class="num">${f4(c.f1)}</td><td class="num">${nf(c.support)}</td></tr>`
    ).join("");
    document.querySelector("#report-table tfoot").innerHTML =
      `<tr><td>Macro avg</td><td class="num">${f4(t.precision_macro)}</td><td class="num">${f4(t.recall_macro)}</td><td class="num">${f4(t.f1_macro)}</td><td class="num">${nf(t.support)}</td></tr>` +
      `<tr><td>Weighted avg</td><td class="num">${f4(t.precision_weighted)}</td><td class="num">${f4(t.recall_weighted)}</td><td class="num">${f4(t.f1_weighted)}</td><td class="num">${nf(t.support)}</td></tr>` +
      `<tr><td>Akurasi</td><td class="num">—</td><td class="num">—</td><td class="num">${f4(t.accuracy)}</td><td class="num">${nf(t.support)}</td></tr>`;
  }

  function renderCM() {
    const t = M.models[state.cmModel].test;
    const cm = t.confusion;
    const maxCell = Math.max(...cm.flat());
    let h = `<div class="h"></div>` + CLASSES.map(c => `<div class="h">${DISPLAY[c]}</div>`).join("");
    cm.forEach((row, i) => {
      h += `<div class="rh">${DISPLAY[CLASSES[i]]}</div>`;
      row.forEach((v, j) => {
        const ratio = v / maxCell;
        const bg = i === j ? `rgba(59,110,165,${0.14 + ratio * 0.8})` : `rgba(191,81,71,${ratio * 0.55})`;
        const fg = (i === j && ratio > 0.5) ? "#fff" : "#1f2430";
        h += `<div class="cell" style="background:${bg};color:${fg}" title="${DISPLAY[CLASSES[i]]} → ${DISPLAY[CLASSES[j]]}: ${v} teks">${v}</div>`;
      });
    });
    setHTML("cm", h);
    set("cm-max", `${maxCell} teks`);
    set("cm-note", `${M.models[state.cmModel].name}: diagonal = prediksi benar (${nf(t.correct)} dari ${nf(t.support)}). ` +
      `Kesalahan terbanyak: ${topErrorText(cm)}.`);
  }

  function topErrorText(cm) {
    let best = { v: -1 };
    cm.forEach((row, i) => row.forEach((v, j) => { if (i !== j && v > best.v) best = { v, i, j }; }));
    return `${DISPLAY[CLASSES[best.i]]} → ${DISPLAY[CLASSES[best.j]]} (${best.v} teks)`;
  }

  function renderValChart() {
    const hist = M.history_indobert;
    const w = 720, h = 220, pad = { t: 16, r: 18, b: 28, l: 42 };
    const iw = w - pad.l - pad.r, ih = h - pad.t - pad.b;
    const yMin = 0.72, yMax = 0.84;
    const xs = hist.map((_, i) => pad.l + (iw * i) / (hist.length - 1));
    const y = (v) => pad.t + ih - ((v - yMin) / (yMax - yMin)) * ih;
    const ticks = [0.72, 0.75, 0.78, 0.81, 0.84];
    const grid = ticks.map(v =>
      `<line class="grid-line" x1="${pad.l}" x2="${w - pad.r}" y1="${y(v)}" y2="${y(v)}"></line>` +
      `<text class="axis-text" x="${pad.l - 6}" y="${y(v) + 3}" text-anchor="end">${v.toFixed(2).replace(".", ",")}</text>`
    ).join("");
    const xlabels = hist.map((d, i) =>
      `<text class="axis-text" x="${xs[i]}" y="${h - 8}" text-anchor="middle">Epoch ${d.epoch}</text>`).join("");
    const line = (key, color) => {
      const pts = hist.map((d, i) => `${xs[i].toFixed(1)},${y(d[key]).toFixed(1)}`).join(" ");
      const dots = hist.map((d, i) =>
        `<circle cx="${xs[i]}" cy="${y(d[key])}" r="3.2" fill="${color}"><title>Epoch ${d.epoch}: ${d[key].toFixed(4)}</title></circle>`).join("");
      return `<polyline fill="none" stroke="${color}" stroke-width="2" points="${pts}"/>${dots}`;
    };
    setHTML("val-chart", `<svg class="chart-svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="Kurva validasi IndoBERT p1 per epoch">
      ${grid}${line("eval_f1_macro", "#7a6aa8")}${line("eval_accuracy", "#3b6ea5")}${xlabels}
      <g font-family="IBM Plex Mono, monospace" font-size="8.5" fill="#697182">
        <rect x="${pad.l + 4}" y="${pad.t - 10}" width="178" height="18" fill="#ffffff" opacity="0.85"/>
        <line x1="${pad.l + 10}" y1="${pad.t + 1}" x2="${pad.l + 26}" y2="${pad.t + 1}" stroke="#7a6aa8" stroke-width="2"/>
        <text x="${pad.l + 30}" y="${pad.t + 4}">F1-macro validasi</text>
        <line x1="${pad.l + 98}" y1="${pad.t + 1}" x2="${pad.l + 114}" y2="${pad.t + 1}" stroke="#3b6ea5" stroke-width="2"/>
        <text x="${pad.l + 118}" y="${pad.t + 4}">Akurasi validasi</text>
      </g>
    </svg>`);
  }

  function renderDeltaBars() {
    const indo = M.models["indobert-p1"].test.per_class;
    const nusa = M.models["nusabert"].test.per_class;
    const rows = CLASSES.map((k, i) => ({
      k, d: indo[i].f1 - nusa[i].f1, i: indo[i].f1, n: nusa[i].f1
    }));
    const maxD = Math.max(...rows.map(r => r.d));
    setHTML("delta-bars", rows.map(r =>
      `<div class="hrow"><span class="name">${DISPLAY[r.k]}</span><div class="htrack">` +
      `<div class="hfill" style="width:${((r.d / maxD) * 100).toFixed(1)}%;background:var(--blue)" title="IndoBERT ${f4(r.i)} vs NusaBERT ${f4(r.n)}"></div></div>` +
      `<span class="hval">+${f4(r.d)}</span></div>`
    ).join(""));
  }

  /* ============================================================
     WAWASAN
     ============================================================ */
  function renderWawasan() {
    const tabs = document.getElementById("err-tabs");
    tabs.innerHTML = ["indobert-p1", "nusabert"].map(k =>
      `<button class="tab" type="button" role="tab" data-model="${k}" aria-selected="${k === state.errModel}">${M.models[k].name}</button>`
    ).join("");
    tabs.addEventListener("click", e => {
      const b = e.target.closest(".tab"); if (!b) return;
      state.errModel = b.dataset.model;
      tabs.querySelectorAll(".tab").forEach(t => t.setAttribute("aria-selected", String(t.dataset.model === state.errModel)));
      renderErrors();
    });
    renderErrors();
  }

  function renderErrors() {
    const errs = M.models[state.errModel].top_errors || [];
    document.querySelector("#err-table tbody").innerHTML = errs.map(e =>
      `<tr><td style="max-width:360px" title="${esc(e.text)}">${esc(e.text)}</td>` +
      `<td>${tag(e.actual)}</td><td>${tag(e.predicted)}</td>` +
      `<td class="num">${pct(e.confidence, 1)}%</td></tr>`
    ).join("");
  }

  /* ============================================================
     NAVIGASI
     ============================================================ */
  const titles = { ringkasan: "Ringkasan", prediksi: "Prediksi", dataset: "Analisis Dataset", performa: "Performa Model", wawasan: "Wawasan" };
  const nav = [...document.querySelectorAll(".side-nav button")];
  nav.forEach(btn => btn.addEventListener("click", () => {
    const page = btn.dataset.page;
    nav.forEach(b => b.removeAttribute("aria-current"));
    btn.setAttribute("aria-current", "page");
    document.querySelectorAll(".page").forEach(p => p.classList.toggle("is-active", p.id === "page-" + page));
    set("crumb", titles[page]);
    document.title = "Dasbor Analitik Sentimen · " + titles[page];
    window.scrollTo({ top: 0 });
  }));
  document.getElementById("refresh-btn").addEventListener("click", () => window.location.reload());

  /* ============================================================
     PREDIKSI
     ============================================================ */
  const examples = {
    negative: "ini pemerintahannya prabowo gibran kerja ga sih? negara kacau banget ini loh, gaada solusi pula!",
    neutral: "Prabowo: We can only succeed through hard work and collaboration between the government, private conglomerates, UMKM, and Koperasi.",
    positive: "Ekonomi stabil selama Ramadan hingga Idul Fitri, terima kasih stimulus keren dari Prabowo #BerkahRamadan2025"
  };
  const emptyMarkup = `<div class="empty"><strong>Belum ada teks</strong><span>Hasil sentimen, sebaran skor tiga kelas, teks bersih, dan jumlah token akan muncul di sini.</span></div>`;
  const textEl = document.getElementById("news-text");
  const resultEl = document.getElementById("result");
  const historyBody = document.querySelector("#history-table tbody");
  const classifyBtn = document.getElementById("classify-btn");

  document.getElementById("examples").addEventListener("click", e => {
    const b = e.target.closest(".chip");
    if (b) { textEl.value = examples[b.dataset.ex]; textEl.focus(); }
  });

  document.getElementById("clear-btn").addEventListener("click", () => {
    textEl.value = "";
    resultEl.innerHTML = emptyMarkup;
    set("result-model", "Belum ada");
    textEl.focus();
  });

  textEl.addEventListener("keydown", e => {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") classifyBtn.click();
  });

  const renderPrediction = (data, text) => {
    const probs = [...data.probs].sort((a, b) => b.score - a.score);
    const scoreBy = {};
    data.probs.forEach(p => { scoreBy[p.label] = p.score; });
    const topLabel = data.label;
    const conf = data.score;
    const clean = data.clean_text || "";
    const cleanPreview = clean.length > 420 ? clean.slice(0, 420) + "…" : clean;
    const truncNote = data.truncated ? `<span class="tag amber">dipotong ke 128 token</span>` : "";

    resultEl.innerHTML = `
      <div class="result-head">
        <div><div class="result-label">Sentimen teratas</div><div class="result-value">${DISPLAY[topLabel] || topLabel}</div></div>
        <div class="result-conf">Skor ${pct(conf, 1)}%</div>
      </div>
      <div>
        ${CLASSES.map(k => {
          const s = scoreBy[k] || 0;
          return `<div class="prob-row ${k === topLabel ? "top" : ""}">
            <span class="pname">${DISPLAY[k]}</span>
            <div class="ptrack"><div class="pfill" style="width:${Math.max(1, s * 100).toFixed(1)}%;background:${k === topLabel ? COLORS[k] : ""}"></div></div>
            <span class="pval">${pct(s, 1)}%</span></div>`;
        }).join("")}
      </div>
      <div class="terms" style="margin-top:10px">
        <span class="tag teal">Model aktif</span>
        <span class="tag blue">${data.latency_ms} ms</span>
        <span class="tag violet">${nf(data.tokens)} token</span>
        ${truncNote}
      </div>
      <div class="clean-box"><span>teks bersih yang masuk ke model</span><code>${esc(cleanPreview)}</code></div>
      <div class="hint" style="margin-top:8px">Diprediksi oleh <b>${esc(data.model_name)}</b> (${esc(data.model)}) · ${data.probs.length} kelas.</div>`;

    set("result-model", `${data.model_name} · ${data.latency_ms} ms`);

    const time = new Date().toTimeString().slice(0, 5);
    const short = text.length > 64 ? text.slice(0, 64) + "…" : text;
    if (historyBody.querySelector("td[colspan]")) historyBody.innerHTML = "";
    historyBody.insertAdjacentHTML("afterbegin",
      `<tr><td style="font-family:var(--mono);font-size:9.5px">${time}</td><td>${esc(data.model_name)}</td>` +
      `<td title="${esc(text)}">${esc(short)}</td><td>${tag(topLabel)}</td><td class="num">${pct(conf, 1)}%</td></tr>`);
  };

  classifyBtn.addEventListener("click", async () => {
    const text = textEl.value.trim();
    if (!text) {
      textEl.focus();
      resultEl.innerHTML = `<div class="empty"><strong>Teks masih kosong</strong><span>Tempel komentar atau tweet berbahasa Indonesia terlebih dahulu.</span></div>`;
      return;
    }
    const model = document.getElementById("model-select").value;
    classifyBtn.disabled = true;
    const original = classifyBtn.textContent;
    classifyBtn.textContent = "Memproses…";
    resultEl.innerHTML = `<div class="empty"><strong>Mengirim teks ke model…</strong><span>Menunggu jawaban dari server (prediksi dijalankan di CPU).</span></div>`;
    try {
      const res = await fetch("/predict", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, model })
      });
      let data = null;
      try { data = await res.json(); } catch (_) { /* ignore */ }
      if (!res.ok) {
        let detail = data && data.detail ? data.detail : "HTTP " + res.status;
        if (typeof detail !== "string") detail = JSON.stringify(detail);
        const isNoText = res.status === 422;
        resultEl.innerHTML = `<div class="empty"><strong>${isNoText ? "Teks kosong setelah preprocessing" : "Gagal memproses"}</strong><span>${esc(detail)}</span></div>`;
        return;
      }
      renderPrediction(data, text);
    } catch (err) {
      resultEl.innerHTML = `<div class="empty"><strong>Server tidak merespons</strong><span>Pastikan backend berjalan, lalu coba lagi. (${esc(err.message)})</span></div>`;
    } finally {
      classifyBtn.disabled = false;
      classifyBtn.textContent = original;
    }
  });

  /* ============================================================
     INISIALISASI
     ============================================================ */
  async function init() {
    try {
      const res = await fetch("/api/metrics");
      if (!res.ok) throw new Error("HTTP " + res.status);
      M = await res.json();
    } catch (err) {
      set("crumb", "Ringkasan");
      document.querySelectorAll(".kpi-value").forEach(el => { if (el.textContent.trim() === "—") el.textContent = "n/a"; });
      const note = document.createElement("div");
      note.className = "card-note";
      note.style.cssText = "padding:8px 24px;color:var(--red)";
      note.textContent = "Gagal memuat /api/metrics — pastikan backend berjalan. Detail: " + err.message;
      document.querySelector(".canvas").prepend(note);
      return;
    }
    set("sf-total", nf(M.dataset.clean));
    renderRingkasan();
    renderDataset();
    renderPerforma();
    renderWawasan();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();

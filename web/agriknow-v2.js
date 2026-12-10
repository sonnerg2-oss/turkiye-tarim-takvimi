(function () {
  const MONTH_NAMES_TR = [
    "Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran",
    "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"
  ];

  const REGION_LIST = [
    { id: "ic_anadolu", name: "İç Anadolu" },
    { id: "akdeniz", name: "Akdeniz" },
    { id: "karadeniz", name: "Karadeniz" },
    { id: "ege", name: "Ege" },
    { id: "marmara", name: "Marmara" },
    { id: "dogu_anadolu", name: "Doğu Anadolu" },
    { id: "guneydogu", name: "Güneydoğu Anadolu" }
  ];

  const state = {
    period: "weekly",
    scoreTab: "regions",
    reports: {},
    scores: null,
    warnings: null,
    sources: null,
    phenology: null,
    normsLongTerm: null,
    comparative: null,
    legacyCalendar: {}
  };

  let isRenderingMatrix = false;
  let isRenderingComparison = false;

  function riskClass(level) {
    const map = { "Düşük": "dusuk", "Orta": "orta", "Yüksek": "yuksek", "Kritik": "kritik" };
    return map[level] || "dusuk";
  }

  function barClass(score) {
    if (score >= 70) return "danger";
    if (score >= 45) return "warn";
    return "";
  }

  function gradeBadge(grade, label) {
    const palette = {
      A: { bg: "#dcfce7", fg: "#166534" },
      B: { bg: "#ecfccb", fg: "#3f6212" },
      C: { bg: "#fef9c3", fg: "#854d0e" },
      D: { bg: "#ffedd5", fg: "#9a3412" },
      E: { bg: "#fee2e2", fg: "#991b1b" }
    };
    const p = palette[grade] || { bg: "#f1f5f9", fg: "#334155" };
    return `<span title="${label \vert{}\vert{} ""}" style="display:inline-flex;align-items:center;gap:0.35rem;padding:0.15rem 0.55rem;border-radius:999px;font-weight:700;font-size:0.78rem;background:${p.bg};color:${p.fg};">${grade}${label ? ` · ${label.split("/")[0].trim()}` : ""}</span>`; }  async function fetchJsonSafe(path) { try { const res = await fetch(path); if (!res.ok) return null; return await res.json(); } catch (_) { return null; } }  function getActiveFilters() { const region = document.getElementById("filter-region")?.value \vert{}\vert{} "all"; const query = (document.getElementById("filter-search")?.value \vert{}\vert{} "") .trim() .toLocaleLowerCase("tr"); const onlyHighRisk = document.getElementById("v2-only-high-risk")?.checked \vert{}\vert{} false; return { region, query, onlyHighRisk }; }  function fmtTemp(val) { return val !== undefined && val !== null ? `${Number(val).toFixed(1)}°C` : "–";
  }

  function fmtDelta(val) {
    if (val === undefined || val === null) return "–";
    const n = Number(val);
    return `${n > 0 ? "+" : ""}${n.toFixed(1)}°C`;
  }

  function deltaColor(val) {
    if (val === undefined || val === null) return "inherit";
    const n = Number(val);
    if (n >= 1.5) return "#b45309";
    if (n <= -1.5) return "#1d4ed8";
    return "#1b4332";
  }

  function probBadge(pct, kind) {
    if (pct === undefined || pct === null) return "–";
    const n = Number(pct);
    let bg = "#f1f5f9";
    let color = "#334155";
    if (kind === "frost" && n >= 40) {
      bg = "#dbeafe";
      color = "#1e40af";
    } else if (kind === "frost" && n >= 15) {
      bg = "#eff6ff";
      color = "#2563eb";
    } else if (kind === "heat" && n >= 30) {
      bg = "#fee2e2";
      color = "#991b1b";
    } else if (kind === "heat" && n >= 10) {
      bg = "#ffedd5";
      color = "#9a3412";
    }
    return `<span style="display:inline-block;padding:0.12rem 0.45rem;border-radius:999px;font-weight:700;font-size:0.78rem;background:${bg};color:${color};">\%${n.toFixed(1)}</span>`;
  }

  function relabel99To86(rootEl) {
    if (!rootEl) return;
    const walker = document.createTreeWalker(rootEl, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      if (node.nodeValue && /99\s*[Yy]ıl/i.test(node.nodeValue)) {
        node.nodeValue = node.nodeValue
          .replace(/99\s*yıllık/gi, "86 yıllık (ERA5)")
          .replace(/99\s*Yıl/g, "86 Yıl (ERA5)");
      }
    }
  }

  function injectMinimalStyles() {
    if (document.getElementById("agriknow-v2-extra-styles")) return;
    const style = document.createElement("style");
    style.id = "agriknow-v2-extra-styles";
    style.textContent = `
      .v2-kpi-strip { display:grid; grid-template-columns:repeat(auto-fit,minmax(170px,1fr)); gap:0.65rem; margin-bottom:0.9rem; }
      .v2-kpi-box { background:var(--surface-alt,#f5f8f6); border:1px solid var(--border,#dce5df); border-radius:10px; padding:0.65rem 0.8rem; }
      .v2-kpi-box span { display:block; font-size:0.74rem; color:var(--muted,#5c6b63); margin-bottom:0.2rem; }
      .v2-kpi-box strong { font-size:0.95rem; color:var(--primary,#1B4332); }
      .v2-toolbar { display:flex; flex-wrap:wrap; align-items:center; gap:0.5rem; }
      .v2-tab-btn, .v2-export-btn {
        border:1px solid var(--border,#dce5df); background:var(--surface,#fff); color:var(--text,#1A2B23);
        padding:0.35rem 0.7rem; border-radius:8px; font-size:0.8rem; font-weight:600; cursor:pointer;
      }
      .v2-tab-btn.active { background:var(--primary,#1B4332); color:#fff; border-color:var(--primary,#1B4332); }
      .v2-export-btn { background:var(--surface-alt,#f5f8f6); color:var(--primary,#1B4332); border-color:var(--secondary,#40916C); }
      .v2-export-btn:hover { background:var(--secondary,#40916C); color:#fff; }
      .v2-score-table { width:100%; border-collapse:collapse; font-size:0.84rem; }
      .v2-score-table th, .v2-score-table td { padding:0.55rem 0.65rem; border-bottom:1px solid var(--border,#e5ece7); text-align:left; }
      .v2-score-table th { font-size:0.74rem; text-transform:uppercase; letter-spacing:0.03em; color:var(--muted,#5c6b63); background:var(--bg,#f8faf9); }
    `;
    document.head.appendChild(style);
  }

  function mountShell(root) {
    root.innerHTML = `
      <section class="v2-section">
        <div class="v2-header">
          <div>
            <h2>AGRIKNOW Ulusal Skoru ve 14–30 Günlük Erken Uyarılar</h2>
            <p>Bileşik 0–100 tarımsal sağlık skoru ve agro-ekolojik havza bazlı ileri dönem risk sinyalleri</p>
          </div>
          <div class="v2-toolbar">
            <div id="v2-score-pill" class="v2-score-pill">AGRIKNOW Skoru: yükleniyor...</div>
            <button type="button" id="v2-export-csv" class="v2-export-btn">v2 Analiz CSV İndir</button>
          </div>
        </div>
        <div id="v2-comparative-strip" class="v2-kpi-strip"></div>
        <div id="v2-warnings-grid" class="v2-grid"></div>
      </section>

      <section class="v2-section">
        <div class="v2-header">
          <div>
            <h2>Bölge ve Ürün Bazlı AGRIKNOW Skor Tablosu (A–E)</h2>
            <p>Risk dayanıklılığı (%55), iklim normallerine uyum (%35) ve veri güvenilirliği (%10) bileşimi</p>
          </div>
          <div class="v2-toolbar">
            <button type="button" id="v2-tab-regions" class="v2-tab-btn active">Bölgesel Skorlar (7)</button>
            <button type="button" id="v2-tab-crops" class="v2-tab-btn">Ürün Profilleri</button>
          </div>
        </div>
        <div class="table-wrap">
          <table class="v2-score-table">
            <thead id="v2-scores-thead"></thead>
            <tbody id="v2-scores-tbody"></tbody>
          </table>
        </div>
      </section>

      <section class="v2-section">
        <div class="v2-header">
          <div>
            <h2>Fenoloji, Saha Operasyonları ve 5'li Risk Endeksi</h2>
            <p>Ürün gelişim evrelerine göre Don, Kuraklık, Isı, Yağış ve Hastalık risk dağılımı</p>
          </div>
          <label class="v2-toggle">
            <input type="checkbox" id="v2-only-high-risk" />
            <span>Sadece Yüksek/Kritik Risk (≥55)</span>
          </label>
        </div>
        <div id="v2-phenology-grid" class="v2-grid"></div>
      </section>

      <section class="v2-section">
        <div class="v2-header">
          <div>
            <h2>Açık Veri Kaynakları ve API Uçları (v1)</h2>
            <p>Aktif beslenen açık veri bağlayıcıları ve planlanan kurumsal entegrasyonlar</p>
          </div>
        </div>
        <div id="v2-sources-bar" class="v2-sources-bar"></div>
      </section>
    `;
  }

  function renderComparativeStrip() {
    const strip = document.getElementById("v2-comparative-strip");
    if (!strip) return;
    const b = state.comparative && state.comparative.national_benchmarks;
    if (!b) {
      strip.innerHTML = "";
      return;
    }
    strip.innerHTML = `
      <div class="v2-kpi-box">
        <span>Ulusal Ort. Sıcaklık</span>
        <strong>${fmtTemp(b.avg_temp_c)}</strong>
      </div>
      <div class="v2-kpi-box">
        <span>Ulusal Ort. Maks. Risk</span>
        <strong>${b.avg_max_risk_score} / 100</strong>
      </div>
      <div class="v2-kpi-box">
        <span>En Yüksek Riskli Bölge</span>
        <strong>${b.highest_risk_region}</strong>
      </div>
      <div class="v2-kpi-box">
        <span>En Kurak Sapma</span>
        <strong>${b.driest_anomaly_region}</strong>
      </div>
      <div class="v2-kpi-box">
        <span>En Sıcak Anomali (86Y)</span>
        <strong>${b.warmest_anomaly_region}</strong>
      </div>
    `;
  }

  function renderScoresTable() {
    const thead = document.getElementById("v2-scores-thead");
    const tbody = document.getElementById("v2-scores-tbody");
    if (!thead || !tbody || !state.scores) return;

    const { region, query } = getActiveFilters();

    if (state.scoreTab === "regions") {
      thead.innerHTML = `
        <tr>
          <th>Bölge</th>
          <th>AGRIKNOW Skoru</th>
          <th>Not</th>
          <th>İklim Uyumu</th>
          <th>Maks. Risk</th>
          <th>Uyarı Sayısı</th>
        </tr>
      `;
      const rows = (state.scores.regions || []).filter((r) => {
        if (region !== "all" && r.region_id !== region) return false;
        if (query && !r.region_name.toLocaleLowerCase("tr").includes(query)) return false;
        return true;
      });

      tbody.innerHTML = rows.length
        ? rows
            .map(
              (r) => `
            <tr>
              <td><strong>${r.region_name}</strong></td>
              <td><strong>${r.agriknow_score}</strong> / 100</td>
              <td>${gradeBadge(r.grade, r.grade_label)}</td>
              <td>${r.climate_alignment} / 100</td>
              <td>${r.max_risk_score} / 100</td>
              <td>${r.warning_count}</td>
            </tr>`
            )
            .join("")
        : `<tr><td colspan="6" style="color:var(--muted,#5c6b63);">Seçili filtreye uygun bölge skoru bulunamadı.</td></tr>`;
    } else {
      thead.innerHTML = `
        <tr>
          <th>Bölge</th>
          <th>Ürün</th>
          <th>Fenolojik Evre</th>
          <th>AGRIKNOW Skoru</th>
          <th>Not</th>
          <th>Baskın Risk</th>
        </tr>
      `;
      const rows = (state.scores.crops || []).filter((c) => {
        if (region !== "all" && c.region_id !== region) return false;
        if (query) {
          const hay = `${c.region_name}${c.crop_name} ${c.stage_name}${c.dominant_risk}`.toLocaleLowerCase("tr");
          if (!hay.includes(query)) return false;
        }
        return true;
      });

      tbody.innerHTML = rows.length
        ? rows
            .map(
              (c) => `
            <tr>
              <td><strong>${c.region_name}</strong></td>
              <td>${c.crop_name}</td>
              <td>${c.stage_name}</td>
              <td><strong>${c.agriknow_score}</strong> / 100</td>
              <td>${gradeBadge(c.grade, c.grade_label)}</td>
              <td>${c.dominant_risk}</td>
            </tr>`
            )
            .join("")
        : `<tr><td colspan="6" style="color:var(--muted,#5c6b63);">Seçili filtreye uygun ürün skoru bulunamadı.</td></tr>`;
    }
  }

  function exportV2Csv() {
    const activeReport = state.reports[state.period] || state.reports.weekly;
    if (!activeReport) return;

    const monthKey = String(activeReport.month || new Date().getMonth() + 1);
    const cropScoreMap = {};
    ((state.scores && state.scores.crops) || []).forEach((c) => {
      cropScoreMap[c.profile_id] = c;
    });

    const headers = [
      "Donem", "Bolge", "Urun", "Fenolojik_Evre",
      "AGRIKNOW_Skoru", "Not", "Toplam_Risk", "Risk_Seviyesi", "Baskin_Risk",
      "Risk_Don", "Risk_Kuraklik", "Risk_Isi", "Risk_Yagis", "Risk_Hastalik",
      "Guncel_Sicaklik_C", "ERA5_86Y_Norm_C", "ERA5_86Y_Sapma_C",
      "Yagis_P20_mm", "Yagis_P50_mm", "Yagis_P80_mm",
      "Don_Olasiligi_Pct", "Sicak_35C_Olasiligi_Pct"
    ];

    const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`; const lines = [headers.join(";")];  (activeReport.regions \vert{}\vert{} []).forEach((reg) => { const mNorm = state.normsLongTerm?.regions?.[reg.region_id]?.months?.[monthKey] \vert{}\vert{} {}; const profiles = reg.phenology_profiles \vert{}\vert{} []; profiles.forEach((prof) => { const r = prof.risk_index \vert{}\vert{} {}; const s = r.scores \vert{}\vert{} {}; const sc = cropScoreMap[prof.profile_id] \vert{}\vert{} {}; const row = [ activeReport.period_label, reg.region_name, prof.crop_name, prof.stage_name, sc.agriknow_score ?? "", sc.grade ?? "", r.total_risk ?? "", r.level ?? "", r.dominant_risk_label ?? "", s.frost ?? "", s.drought ?? "", s.heat ?? "", s.precipitation ?? "", s.disease ?? "", reg.observed_avg_temp_c ?? "", reg.reference_99y?.temp_c ?? "", reg.reference_99y?.delta_temp_c ?? "", mNorm.precip_p20_mm ?? "", mNorm.precip_p50_mm ?? "", mNorm.precip_p80_mm ?? "", mNorm.frost_day_prob_pct ?? "", mNorm.heat_35c_prob_pct ?? "" ]; lines.push(row.map(esc).join(";")); }); });  const blob = new Blob(["\uFEFF" + lines.join("\n")], { type: "text/csv;charset=utf-8;" }); const url = URL.createObjectURL(blob); const a = document.createElement("a"); a.href = url; a.download = `agriknow-v2-${activeReport.period_label || "rapor"}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  function renderWarnings() {
    const warnGrid = document.getElementById("v2-warnings-grid");
    if (!warnGrid) return;

    const { region, query } = getActiveFilters();
    const zones = (state.warnings && state.warnings.zones) || [];

    const filtered = zones.filter((z) => {
      if ((z.signals || []).length === 0) return false;
      if (region !== "all" && z.region_id !== region) return false;
      if (query) {
        const hay = [
          z.region_name,
          z.zone_name,
          ...(z.provinces || []),
          ...(z.active_crops || []),
          ...(z.signals || []).map((s) => s.summary)
        ]
          .join(" ")
          .toLocaleLowerCase("tr");
        if (!hay.includes(query)) return false;
      }
      return true;
    });

    const visible = region === "all" && !query ? filtered.slice(0, 6) : filtered;
    warnGrid.innerHTML = visible.length
      ? visible
          .map(
            (z) => `
            <article class="v2-card">
              <div class="v2-card-head">
                <strong>${z.zone_name} (${z.region_name})</strong>
                <span class="v2-badge ${riskClass(z.overall_level)}">${z.overall_level}</span>
              </div>
              <div style="font-size:0.78rem;color:var(--muted,#5c6b63);">${z.yield_pressure_signal}</div>
              <ul class="v2-ops">
                ${z.signals.map((s) => `<li><strong>${s.horizon_days}g:</strong> ${s.summary}</li>`).join("")}
              </ul>
            </article>`
          )
          .join("")
      : `<p style="font-size:0.86rem;color:var(--muted,#5c6b63);">Seçili filtre için kritik erken uyarı sinyali bulunmuyor.</p>`;
  }

  function renderPhenology() {
    const grid = document.getElementById("v2-phenology-grid");
    const activeReport = state.reports[state.period] || state.reports.weekly;
    if (!grid || !activeReport) return;

    const { region, query, onlyHighRisk } = getActiveFilters();
    const cards = [];

    (activeReport.regions || []).forEach((reg) => {
      if (region !== "all" && reg.region_id !== region) return;

      (reg.phenology_profiles || []).forEach((prof) => {
        const r = prof.risk_index;
        if (!r) return;
        if (onlyHighRisk && r.total_risk < 55) return;

        if (query) {
          const hay = [
            reg.region_name,
            prof.crop_name,
            prof.stage_name,
            prof.sensitivity,
            ...(prof.operations || [])
          ]
            .join(" ")
            .toLocaleLowerCase("tr");
          if (!hay.includes(query)) return;
        }

        const s = r.scores || {};
        const bars = [
          ["Don", s.frost || 0],
          ["Kuraklık", s.drought || 0],
          ["Isı", s.heat || 0],
          ["Yağış", s.precipitation || 0],
          ["Hastalık", s.disease || 0]
        ]
          .map(
            ([label, val]) => `
            <div class="v2-bar-row">
              <span>${label}</span>
              <div class="v2-track"><div class="v2-fill ${barClass(val)}" style="width:${val}%"></div></div>
              <strong>${val}</strong>
            </div>`
          )
          .join("");

        const ops = (prof.operations || []).map((o) => `<li>${o}</li>`).join("");

        cards.push(`
          <article class="v2-card">
            <div class="v2-card-head">
              <div>
                <strong>${reg.region_name} —${prof.crop_name}</strong>
                <div><span class="v2-stage-pill">${prof.stage_name}</span></div>
              </div>
              <span class="v2-badge ${riskClass(r.level)}">Risk: ${r.total_risk}/100 (${r.level})</span>
            </div>
            <div style="font-size:0.78rem;color:var(--muted,#5c6b63);"><strong>Hassasiyet:</strong> ${prof.sensitivity}</div>
            <div class="v2-bars">${bars}</div>
            <div>
              <div style="font-size:0.78rem;font-weight:700;color:var(--primary,#1B4332);">Saha Operasyonları</div>
              <ul class="v2-ops">${ops}</ul>
            </div>
          </article>
        `);
      });
    });

    grid.innerHTML = cards.length
      ? cards.join("")
      : `<p style="font-size:0.86rem;color:var(--muted,#5c6b63);">Seçili filtreye uygun fenoloji kaydı bulunamadı.</p>`;
  }

  function renderEnrichedComparisonTable() {
    const tbody = document.getElementById("comparison-tbody");
    const activeReport = state.reports[state.period] || state.reports.weekly;
    if (!tbody || !activeReport || isRenderingComparison) return;

    isRenderingComparison = true;
    try {
      const section = tbody.closest("section");
      if (section) {
        const h2 = section.querySelector("h2");
        if (h2) {
          h2.textContent = "86 Yıl (ERA5 1940–2025) vs. 20 Yıl Bölgesel İklim & Olasılık Karşılaştırması";
        }
        const sub = section.querySelector("p");
        if (sub) {
          sub.textContent =
            "Seçili ay için Copernicus ERA5 86 yıllık normaller, son 20 yıl trendi, yağış dağılımı (P20/P50/P80) ve don/sıcak günü olasılıkları";
        }
      }

      const table = tbody.closest("table");
      if (table && !table.dataset.v2Head) {
        const thead = table.querySelector("thead");
        if (thead) {
          thead.innerHTML = `
            <tr>
              <th>Bölge</th>
              <th>Güncel Ort.</th>
              <th>86Y Norm. (ERA5)</th>
              <th>20Y Trend</th>
              <th>86Y / 20Y Sapma</th>
              <th>Yağış (P20 / P50 / P80)</th>
              <th>Don Günü (≤0°C)</th>
              <th>Sıcak Stresi (≥35°C)</th>
            </tr>
          `;
        }
        table.dataset.v2Head = "1";
      }

      const { region, query } = getActiveFilters();
      const monthKey = String(activeReport.month || new Date().getMonth() + 1);
      const regions = (activeReport.regions || []).filter((r) => {
        if (region !== "all" && r.region_id !== region) return false;
        if (query && !r.region_name.toLocaleLowerCase("tr").includes(query)) {
          const hasCropMatch = (r.phenology_profiles || []).some((p) =>
            `${p.crop_name}${p.stage_name}`.toLocaleLowerCase("tr").includes(query)
          );
          if (!hasCropMatch) return false;
        }
        return true;
      });

      tbody.innerHTML = "";
      regions.forEach((r) => {
        const ref86 = r.reference_99y || {};
        const ref20 = r.reference_20y || {};
        const mNorm = state.normsLongTerm?.regions?.[r.region_id]?.months?.[monthKey] || {};

        const precipCell =
          mNorm.precip_p50_mm !== undefined
            ? `<span title="86 yıllık ERA5 yağış yüzdelikleri (Kurak P20 / Medyan P50 / Yağışlı P80)">${mNorm.precip_p20_mm} / <strong>${mNorm.precip_p50_mm}</strong> / ${mNorm.precip_p80_mm} mm</span>` : `${ref20.precip_mm ?? "–"} mm`;

        const tr = document.createElement("tr");
        tr.dataset.v2Comp = "1";
        tr.innerHTML = `
          <td><strong>${r.region_name}</strong></td>
          <td><strong>${fmtTemp(r.observed_avg_temp_c)}</strong></td>
          <td>${fmtTemp(ref86.temp_c)}</td>
          <td>${fmtTemp(ref20.temp_c)}</td>
          <td>
            <strong style="color:${deltaColor(ref86.delta_temp_c)}">${fmtDelta(ref86.delta

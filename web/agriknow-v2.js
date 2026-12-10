(function () {
  const MONTH_NAMES_TR = [
    "Ocak", "Åžubat", "Mart", "Nisan", "MayÄ±s", "Haziran",
    "Temmuz", "AÄŸustos", "EylÃ¼l", "Ekim", "KasÄ±m", "AralÄ±k"
  ];

  const REGION_LIST = [
    { id: "ic_anadolu", name: "Ä°Ã§ Anadolu" },
    { id: "akdeniz", name: "Akdeniz" },
    { id: "karadeniz", name: "Karadeniz" },
    { id: "ege", name: "Ege" },
    { id: "marmara", name: "Marmara" },
    { id: "dogu_anadolu", name: "DoÄŸu Anadolu" },
    { id: "guneydogu", name: "GÃ¼neydoÄŸu Anadolu" }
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
    const map = { "DÃ¼ÅŸÃ¼k": "dusuk", "Orta": "orta", "YÃ¼ksek": "yuksek", "Kritik": "kritik" };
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
    const shortLabel = label ? label.split("/")[0].trim() : "";
    const text = shortLabel ? `${grade} Â· ${shortLabel}` : `${grade}`;
    const styleAttr = `display:inline-flex;align-items:center;gap:0.35rem;padding:0.15rem 0.55rem;border-radius:999px;font-weight:700;font-size:0.78rem;background:${p.bg};color:${p.fg};`;
    return `<span title="${label || ""}" style="${styleAttr}">${text}</span>`;
  }

  async function fetchJsonSafe(path) {
    try {
      const res = await fetch(path);
      if (!res.ok) return null;
      return await res.json();
    } catch (_) {
      return null;
    }
  }

  function getActiveFilters() {
    const region = document.getElementById("filter-region")?.value || "all";
    const query = (document.getElementById("filter-search")?.value || "")
      .trim()
      .toLocaleLowerCase("tr");
    const onlyHighRisk = document.getElementById("v2-only-high-risk")?.checked || false;
    return { region, query, onlyHighRisk };
  }

  function fmtTemp(val) {
    return val !== undefined && val !== null ? `${Number(val).toFixed(1)}Â°C` : "â€“";
  }

  function fmtDelta(val) {
    if (val === undefined || val === null) return "â€“";
    const n = Number(val);
    return `${n > 0 ? "+" : ""}${n.toFixed(1)}Â°C`;
  }

  function deltaColor(val) {
    if (val === undefined || val === null) return "inherit";
    const n = Number(val);
    if (n >= 1.5) return "#b45309";
    if (n <= -1.5) return "#1d4ed8";
    return "#1b4332";
  }

  function probBadge(pct, kind) {
    if (pct === undefined || pct === null) return "â€“";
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
    const st = `display:inline-block;padding:0.12rem 0.45rem;border-radius:999px;font-weight:700;font-size:0.78rem;background:${bg};color:${color};`;
    return `<span style="${st}">%${n.toFixed(1)}</span>`;
  }

  function relabel99To86(rootEl) {
    if (!rootEl) return;
    const walker = document.createTreeWalker(rootEl, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      if (node.nodeValue && /99\s*[Yy]Ä±l/i.test(node.nodeValue)) {
        node.nodeValue = node.nodeValue
          .replace(/99\s*yÄ±llÄ±k/gi, "86 yÄ±llÄ±k (ERA5)")
          .replace(/99\s*YÄ±l/g, "86 YÄ±l (ERA5)");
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
            <h2>AGRIKNOW Ulusal Skoru ve 14â€“30 GÃ¼nlÃ¼k Erken UyarÄ±lar</h2>
            <p>BileÅŸik 0â€“100 tarÄ±msal saÄŸlÄ±k skoru ve agro-ekolojik havza bazlÄ± ileri dÃ¶nem risk sinyalleri</p>
          </div>
          <div class="v2-toolbar">
            <div id="v2-score-pill" class="v2-score-pill">AGRIKNOW Skoru: yÃ¼kleniyor...</div>
            <button type="button" id="v2-export-csv" class="v2-export-btn">v2 Analiz CSV Ä°ndir</button>
          </div>
        </div>
        <div id="v2-comparative-strip" class="v2-kpi-strip"></div>
        <div id="v2-warnings-grid" class="v2-grid"></div>
      </section>

      <section class="v2-section">
        <div class="v2-header">
          <div>
            <h2>BÃ¶lge ve ÃœrÃ¼n BazlÄ± AGRIKNOW Skor Tablosu (Aâ€“E)</h2>
            <p>Risk dayanÄ±klÄ±lÄ±ÄŸÄ± (%55), iklim normallerine uyum (%35) ve veri gÃ¼venilirliÄŸi (%10) bileÅŸimi</p>
          </div>
          <div class="v2-toolbar">
            <button type="button" id="v2-tab-regions" class="v2-tab-btn active">BÃ¶lgesel Skorlar (7)</button>
            <button type="button" id="v2-tab-crops" class="v2-tab-btn">ÃœrÃ¼n Profilleri</button>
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
            <h2>Fenoloji, Saha OperasyonlarÄ± ve 5'li Risk Endeksi</h2>
            <p>ÃœrÃ¼n geliÅŸim evrelerine gÃ¶re Don, KuraklÄ±k, IsÄ±, YaÄŸÄ±ÅŸ ve HastalÄ±k risk daÄŸÄ±lÄ±mÄ±</p>
          </div>
          <label class="v2-toggle">
            <input type="checkbox" id="v2-only-high-risk" />
            <span>Sadece YÃ¼ksek/Kritik Risk (â‰¥55)</span>
          </label>
        </div>
        <div id="v2-phenology-grid" class="v2-grid"></div>
      </section>

      <section class="v2-section">
        <div class="v2-header">
          <div>
            <h2>AÃ§Ä±k Veri KaynaklarÄ± ve API UÃ§larÄ± (v1)</h2>
            <p>Aktif beslenen aÃ§Ä±k veri baÄŸlayÄ±cÄ±larÄ± ve planlanan kurumsal entegrasyonlar</p>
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
        <span>Ulusal Ort. SÄ±caklÄ±k</span>
        <strong>${fmtTemp(b.avg_temp_c)}</strong>
      </div>
      <div class="v2-kpi-box">
        <span>Ulusal Ort. Maks. Risk</span>
        <strong>${b.avg_max_risk_score} / 100</strong>
      </div>
      <div class="v2-kpi-box">
        <span>En YÃ¼ksek Riskli BÃ¶lge</span>
        <strong>${b.highest_risk_region}</strong>
      </div>
      <div class="v2-kpi-box">
        <span>En Kurak Sapma</span>
        <strong>${b.driest_anomaly_region}</strong>
      </div>
      <div class="v2-kpi-box">
        <span>En SÄ±cak Anomali (86Y)</span>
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
          <th>BÃ¶lge</th>
          <th>AGRIKNOW Skoru</th>
          <th>Not</th>
          <th>Ä°klim Uyumu</th>
          <th>Maks. Risk</th>
          <th>UyarÄ± SayÄ±sÄ±</th>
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
        : `<tr><td colspan="6" style="color:var(--muted,#5c6b63);">SeÃ§ili filtreye uygun bÃ¶lge skoru bulunamadÄ±.</td></tr>`;
    } else {
      thead.innerHTML = `
        <tr>
          <th>BÃ¶lge</th>
          <th>ÃœrÃ¼n</th>
          <th>Fenolojik Evre</th>
          <th>AGRIKNOW Skoru</th>
          <th>Not</th>
          <th>BaskÄ±n Risk</th>
        </tr>
      `;
      const rows = (state.scores.crops || []).filter((c) => {
        if (region !== "all" && c.region_id !== region) return false;
        if (query) {
          const hay = `${c.region_name} ${c.crop_name} ${c.stage_name} ${c.dominant_risk}`.toLocaleLowerCase("tr");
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
        : `<tr><td colspan="6" style="color:var(--muted,#5c6b63);">SeÃ§ili filtreye uygun Ã¼rÃ¼n skoru bulunamadÄ±.</td></tr>`;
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

    const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const lines = [headers.join(";")];

    (activeReport.regions || []).forEach((reg) => {
      const mNorm = state.normsLongTerm?.regions?.[reg.region_id]?.months?.[monthKey] || {};
      const profiles = reg.phenology_profiles || [];
      profiles.forEach((prof) => {
        const r = prof.risk_index || {};
        const s = r.scores || {};
        const sc = cropScoreMap[prof.profile_id] || {};
        const row = [
          activeReport.period_label,
          reg.region_name,
          prof.crop_name,
          prof.stage_name,
          sc.agriknow_score ?? "",
          sc.grade ?? "",
          r.total_risk ?? "",
          r.level ?? "",
          r.dominant_risk_label ?? "",
          s.frost ?? "",
          s.drought ?? "",
          s.heat ?? "",
          s.precipitation ?? "",
          s.disease ?? "",
          reg.observed_avg_temp_c ?? "",
          reg.reference_99y?.temp_c ?? "",
          reg.reference_99y?.delta_temp_c ?? "",
          mNorm.precip_p20_mm ?? "",
          mNorm.precip_p50_mm ?? "",
          mNorm.precip_p80_mm ?? "",
          mNorm.frost_day_prob_pct ?? "",
          mNorm.heat_35c_prob_pct ?? ""
        ];
        lines.push(row.map(esc).join(";"));
      });
    });

    const blob = new Blob(["\uFEFF" + lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `agriknow-v2-${activeReport.period_label || "rapor"}.csv`;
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
      : `<p style="font-size:0.86rem;color:var(--muted,#5c6b63);">SeÃ§ili filtre iÃ§in kritik erken uyarÄ± sinyali bulunmuyor.</p>`;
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
          ["KuraklÄ±k", s.drought || 0],
          ["IsÄ±", s.heat || 0],
          ["YaÄŸÄ±ÅŸ", s.precipitation || 0],
          ["HastalÄ±k", s.disease || 0]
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
                <strong>${reg.region_name} â€” ${prof.crop_name}</strong>
                <div><span class="v2-stage-pill">${prof.stage_name}</span></div>
              </div>
              <span class="v2-badge ${riskClass(r.level)}">Risk: ${r.total_risk}/100 (${r.level})</span>
            </div>
            <div style="font-size:0.78rem;color:var(--muted,#5c6b63);"><strong>Hassasiyet:</strong> ${prof.sensitivity}</div>
            <div class="v2-bars">${bars}</div>
            <div>
              <div style="font-size:0.78rem;font-weight:700;color:var(--primary,#1B4332);">Saha OperasyonlarÄ±</div>
              <ul class="v2-ops">${ops}</ul>
            </div>
          </article>
        `);
      });
    });

    grid.innerHTML = cards.length
      ? cards.join("")
      : `<p style="font-size:0.86rem;color:var(--muted,#5c6b63);">SeÃ§ili filtreye uygun fenoloji kaydÄ± bulunamadÄ±.</p>`;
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
          h2.textContent = "86 YÄ±l (ERA5 1940â€“2025) vs. 20 YÄ±l BÃ¶lgesel Ä°klim & OlasÄ±lÄ±k KarÅŸÄ±laÅŸtÄ±rmasÄ±";
        }
        const sub = section.querySelector("p");
        if (sub) {
          sub.textContent =
            "SeÃ§ili ay iÃ§in Copernicus ERA5 86 yÄ±llÄ±k normaller, son 20 yÄ±l trendi, yaÄŸÄ±ÅŸ daÄŸÄ±lÄ±mÄ± (P20/P50/P80) ve don/sÄ±cak gÃ¼nÃ¼ olasÄ±lÄ±klarÄ±";
        }
      }

      const table = tbody.closest("table");
      if (table && !table.dataset.v2Head) {
        const thead = table.querySelector("thead");
        if (thead) {
          thead.innerHTML = `
            <tr>
              <th>BÃ¶lge</th>
              <th>GÃ¼ncel Ort.</th>
              <th>86Y Norm. (ERA5)</th>
              <th>20Y Trend</th>
              <th>86Y / 20Y Sapma</th>
              <th>YaÄŸÄ±ÅŸ (P20 / P50 / P80)</th>
              <th>Don GÃ¼nÃ¼ (â‰¤0Â°C)</th>
              <th>SÄ±cak Stresi (â‰¥35Â°C)</th>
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
            `${p.crop_name} ${p.stage_name}`.toLocaleLowerCase("tr").includes(query)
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
            ? `<span title="86 yÄ±llÄ±k ERA5 yaÄŸÄ±ÅŸ yÃ¼zdelikleri (Kurak P20 / Medyan P50 / YaÄŸÄ±ÅŸlÄ± P80)">${mNorm.precip_p20_mm} / <strong>${mNorm.precip_p50_mm}</strong> / ${mNorm.precip_p80_mm} mm</span>`
            : `${ref20.precip_mm ?? "â€“"} mm`;

        const tr = document.createElement("tr");
        tr.dataset.v2Comp = "1";
        tr.innerHTML = `
          <td><strong>${r.region_name}</strong></td>
          <td><strong>${fmtTemp(r.observed_avg_temp_c)}</strong></td>
          <td>${fmtTemp(ref86.temp_c)}</td>
          <td>${fmtTemp(ref20.temp_c)}</td>
          <td>
            <strong style="color:${deltaColor(ref86.delta_temp_c)}">${fmtDelta(ref86.delta_temp_c)}</strong>
            <span style="color:var(--muted,#5c6b63);font-size:0.8rem;"> / ${fmtDelta(ref20.delta_temp_c)}</span>
          </td>
          <td>${precipCell}</td>
          <td>${probBadge(mNorm.frost_day_prob_pct, "frost")}</td>
          <td>${probBadge(mNorm.heat_35c_prob_pct, "heat")}</td>
        `;
        tbody.appendChild(tr);
      });
    } finally {
      isRenderingComparison = false;
    }
  }

  function getMergedTasksForCell(regionId, monthNum) {
    const mk = String(monthNum);
    const items = [];
    const profiles = (state.phenology && state.phenology.profiles) || [];

    profiles.forEach((p) => {
      if (p.region_id !== regionId) return;
      const md = p.months && p.months[mk];
      if (!md) return;
      items.push({
        crop: p.crop_name,
        stage: md.stage_name,
        sensitivity: md.sensitivity,
        operations: md.operations || []
      });
    });

    const legacy = (state.legacyCalendar[regionId] && state.legacyCalendar[regionId][mk]) || [];
    legacy.forEach((leg) => {
      const legCropNorm = (leg.crop || "").toLocaleLowerCase("tr");
      const alreadyExists = items.some((it) => {
        const cNorm = it.crop.toLocaleLowerCase("tr");
        return cNorm.includes(legCropNorm.split("/")[0].trim()) || legCropNorm.includes(cNorm.split(" ")[0]);
      });
      if (!alreadyExists) {
        items.push({
          crop: leg.crop,
          stage: leg.stage,
          sensitivity: leg.sensitivity,
          operations: []
        });
      }
    });

    return items;
  }

  function renderEnrichedCalendarMatrix() {
    const tbody = document.getElementById("calendar-matrix-tbody");
    if (!tbody || !state.phenology || isRenderingMatrix) return;

    isRenderingMatrix = true;
    try {
      const { region, query } = getActiveFilters();
      const activeReport = state.reports[state.period] || state.reports.weekly;
      const activeMonth = activeReport ? Number(activeReport.month) : new Date().getMonth() + 1;

      const visibleRegions = REGION_LIST.filter((r) => region === "all" || r.id === region);
      tbody.innerHTML = "";

      visibleRegions.forEach((reg) => {
        const tr = document.createElement("tr");
        tr.dataset.v2Row = "1";

        const nameTd = document.createElement("td");
        nameTd.innerHTML = `<strong>${reg.name}</strong>`;
        tr.appendChild(nameTd);

        for (let m = 1; m <= 12; m++) {
          const td = document.createElement("td");
          let tasks = getMergedTasksForCell(reg.id, m);

          if (query) {
            tasks = tasks.filter((t) =>
              `${reg.name} ${t.crop} ${t.stage} ${(t.operations || []).join(" ")}`
                .toLocaleLowerCase("tr")
                .includes(query)
            );
          }

          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = `cal-cell ${tasks.length > 0 ? "has-task" : ""} ${m === activeMonth ? "current-month" : ""}`;
          btn.textContent = tasks.length > 0 ? String(tasks.length) : "Â·";
          btn.title =
            tasks.length > 0
              ? `${reg.name} - ${MONTH_NAMES_TR[m - 1]}: ${tasks.map((t) => `${t.crop} (${t.stage})`).join(", ")}`
              : `${reg.name} - ${MONTH_NAMES_TR[m - 1]}: KayÄ±tlÄ± iÅŸlem yok`;

          if (tasks.length > 0) {
            btn.addEventListener("click", () => {
              const regionSelect = document.getElementById("filter-region");
              if (regionSelect && regionSelect.value !== reg.id) {
                regionSelect.value = reg.id;
                regionSelect.dispatchEvent(new Event("change"));
              }
              const meta = document.getElementById("report-meta");
              if (meta) {
                const summary = tasks
                  .map((t) => `â€¢ ${t.crop} â€” ${t.stage}${t.operations.length ? ` (${t.operations[0]})` : ""}`)
                  .join(" | ");
                meta.textContent = `${reg.name} Â· ${MONTH_NAMES_TR[m - 1]}: ${summary}`;
              }
            });
          }

          td.appendChild(btn);
          tr.appendChild(td);
        }

        tbody.appendChild(tr);
      });
    } finally {
      isRenderingMatrix = false;
    }
  }

  function syncAllV2Views() {
    requestAnimationFrame(() => {
      renderComparativeStrip();
      renderWarnings();
      renderScoresTable();
      renderPhenology();
      renderEnrichedComparisonTable();
      renderEnrichedCalendarMatrix();
      relabel99To86(document.getElementById("cards-grid"));
      relabel99To86(document.querySelector("header"));
    });
  }

  async function init() {
    const root = document.getElementById("agriknow-v2-root");
    if (!root) return;
    injectMinimalStyles();
    mountShell(root);

    const [
      weekly,
      monthly,
      scores,
      warnings,
      sources,
      phenology,
      legacyCal,
      normsLongTerm,
      comparative
    ] = await Promise.all([
      fetchJsonSafe("data/reports/weekly/latest.json"),
      fetchJsonSafe("data/reports/monthly/latest.json"),
      fetchJsonSafe("data/api/v1/scores/latest.json"),
      fetchJsonSafe("data/api/v1/warnings/latest.json"),
      fetchJsonSafe("data/metadata/sources.json"),
      fetchJsonSafe("data/crops/phenology_matrix.json"),
      fetchJsonSafe("data/crops/regional_calendar.json"),
      fetchJsonSafe("data/norms/normals_99y.json"),
      fetchJsonSafe("data/reports/comparative/latest.json")
    ]);

    state.reports = { weekly, monthly };
    state.scores = scores;
    state.warnings = warnings;
    state.sources = sources;
    state.phenology = phenology;
    state.legacyCalendar = (legacyCal && legacyCal.calendar) || {};
    state.normsLongTerm = normsLongTerm;
    state.comparative = comparative;

    const pill = document.getElementById("v2-score-pill");
    if (pill) {
      if (scores && scores.national_index) {
        const n = scores.national_index;
        pill.textContent = `AGRIKNOW Skoru: ${n.agriknow_score}/100 (${n.grade} Â· ${n.grade_label})`;
      } else {
        pill.textContent = "AGRIKNOW Skoru: Veri bekleniyor";
      }
    }

    const srcBar = document.getElementById("v2-sources-bar");
    if (srcBar && sources) {
      const activeChips = (sources.active_connectors || []).map(
        (s) => `<span class="v2-source-chip">âœ“ ${s.name} (${s.status})</span>`
      );
      const plannedChips = (sources.planned_institutional_connectors || []).map(
        (s) => `<span class="v2-source-chip planned">â—· ${s.name}</span>`
      );
      srcBar.innerHTML = [...activeChips, ...plannedChips].join("");
    }

    document.getElementById("v2-tab-regions")?.addEventListener("click", (e) => {
      state.scoreTab = "regions";
      e.target.classList.add("active");
      document.getElementById("v2-tab-crops")?.classList.remove("active");
      renderScoresTable();
    });

    document.getElementById("v2-tab-crops")?.addEventListener("click", (e) => {
      state.scoreTab = "crops";
      e.target.classList.add("active");
      document.getElementById("v2-tab-regions")?.classList.remove("active");
      renderScoresTable();
    });

    document.getElementById("v2-export-csv")?.addEventListener("click", exportV2Csv);

    const matrixTbody = document.getElementById("calendar-matrix-tbody");
    if (matrixTbody) {
      const matrixObserver = new MutationObserver(() => {
        if (isRenderingMatrix || !state.phenology) return;
        if (matrixTbody.children.length > 0 && !matrixTbody.querySelector("tr[data-v2-row='1']")) {
          renderEnrichedCalendarMatrix();
        }
      });
      matrixObserver.observe(matrixTbody, { childList: true });
    }

    const compTbody = document.getElementById("comparison-tbody");
    if (compTbody) {
      const compObserver = new MutationObserver(() => {
        if (isRenderingComparison) return;
        if (compTbody.children.length > 0 && !compTbody.querySelector("tr[data-v2-comp='1']")) {
          renderEnrichedComparisonTable();
        }
      });
      compObserver.observe(compTbody, { childList: true });
    }

    const cardsGrid = document.getElementById("cards-grid");
    if (cardsGrid) {
      const cardsObserver = new MutationObserver(() => relabel99To86(cardsGrid));
      cardsObserver.observe(cardsGrid, { childList: true });
    }

    document.getElementById("filter-region")?.addEventListener("change", syncAllV2Views);
    document.getElementById("filter-search")?.addEventListener("input", syncAllV2Views);
    document.getElementById("filter-archive")?.addEventListener("change", syncAllV2Views);
    document.getElementById("category-chips")?.addEventListener("click", syncAllV2Views);
    document.getElementById("v2-only-high-risk")?.addEventListener("change", syncAllV2Views);

    document.getElementById("btn-weekly")?.addEventListener("click", () => {
      state.period = "weekly";
      syncAllV2Views();
    });
    document.getElementById("btn-monthly")?.addEventListener("click", () => {
      state.period = "monthly";
      syncAllV2Views();
    });

    syncAllV2Views();
  }

  document.addEventListener("DOMContentLoaded", init);
})();

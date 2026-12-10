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
    reports: {},
    scores: null,
    warnings: null,
    sources: null,
    phenology: null,
    legacyCalendar: {}
  };

  let isRenderingMatrix = false;

  function riskClass(level) {
    const map = { "Düşük": "dusuk", "Orta": "orta", "Yüksek": "yuksek", "Kritik": "kritik" };
    return map[level] || "dusuk";
  }

  function barClass(score) {
    if (score >= 70) return "danger";
    if (score >= 45) return "warn";
    return "";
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

  function mountShell(root) {
    root.innerHTML = `
      <section class="v2-section">
        <div class="v2-header">
          <div>
            <h2>AGRIKNOW Ulusal Skoru ve 14–30 Günlük Erken Uyarılar</h2>
            <p>Bileşik 0–100 tarımsal sağlık skoru ve agro-ekolojik havza bazlı ileri dönem risk sinyalleri</p>
          </div>
          <div id="v2-score-pill" class="v2-score-pill">AGRIKNOW Skoru: yükleniyor...</div>
        </div>
        <div id="v2-warnings-grid" class="v2-grid"></div>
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
                <strong>${reg.region_name} — ${prof.crop_name}</strong>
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
          btn.textContent = tasks.length > 0 ? String(tasks.length) : "·";
          btn.title =
            tasks.length > 0
              ? `${reg.name} - ${MONTH_NAMES_TR[m - 1]}: ${tasks.map((t) => `${t.crop} (${t.stage})`).join(", ")}`
              : `${reg.name} - ${MONTH_NAMES_TR[m - 1]}: Kayıtlı işlem yok`;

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
                  .map((t) => `• ${t.crop} — ${t.stage}${t.operations.length ? ` (${t.operations[0]})` : ""}`)
                  .join(" | ");
                meta.textContent = `${reg.name} · ${MONTH_NAMES_TR[m - 1]}: ${summary}`;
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
      renderWarnings();
      renderPhenology();
      renderEnrichedCalendarMatrix();
    });
  }

  async function init() {
    const root = document.getElementById("agriknow-v2-root");
    if (!root) return;
    mountShell(root);

    const [weekly, monthly, scores, warnings, sources, phenology, legacyCal] = await Promise.all([
      fetchJsonSafe("data/reports/weekly/latest.json"),
      fetchJsonSafe("data/reports/monthly/latest.json"),
      fetchJsonSafe("data/api/v1/scores/latest.json"),
      fetchJsonSafe("data/api/v1/warnings/latest.json"),
      fetchJsonSafe("data/metadata/sources.json"),
      fetchJsonSafe("data/crops/phenology_matrix.json"),
      fetchJsonSafe("data/crops/regional_calendar.json")
    ]);

    state.reports = { weekly, monthly };
    state.scores = scores;
    state.warnings = warnings;
    state.sources = sources;
    state.phenology = phenology;
    state.legacyCalendar = (legacyCal && legacyCal.calendar) || {};

    const pill = document.getElementById("v2-score-pill");
    if (pill) {
      if (scores && scores.national_index) {
        const n = scores.national_index;
        pill.textContent = `AGRIKNOW Skoru: ${n.agriknow_score}/100 (${n.grade} · ${n.grade_label})`;
      } else {
        pill.textContent = "AGRIKNOW Skoru: Veri bekleniyor";
      }
    }

    const srcBar = document.getElementById("v2-sources-bar");
    if (srcBar && sources) {
      const activeChips = (sources.active_connectors || []).map(
        (s) => `<span class="v2-source-chip">✓ ${s.name} (${s.status})</span>`
      );
      const plannedChips = (sources.planned_institutional_connectors || []).map(
        (s) => `<span class="v2-source-chip planned">◷ ${s.name}</span>`
      );
      srcBar.innerHTML = [...activeChips, ...plannedChips].join("");
    }

    // app.js asenkron yükleme veya filtre sonrası matrisi ezerse fenoloji katmanını otomatik koru
    const matrixTbody = document.getElementById("calendar-matrix-tbody");
    if (matrixTbody) {
      const observer = new MutationObserver(() => {
        if (isRenderingMatrix || !state.phenology) return;
        if (matrixTbody.children.length > 0 && !matrixTbody.querySelector("tr[data-v2-row='1']")) {
          renderEnrichedCalendarMatrix();
        }
      });
      observer.observe(matrixTbody, { childList: true });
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

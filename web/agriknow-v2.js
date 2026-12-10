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
    normsLongTerm: null,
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
    return val !== undefined && val !== null ? `${Number(val).toFixed(1)}°C` : "–";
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
    return `<span style="display:inline-block;padding:0.12rem 0.45rem;border-radius:999px;font-weight:700;font-size:0.78rem;background:${bg};color:${color};">%${n.toFixed(1)}</span>`;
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
                ${z.signals.map((s) => `<li><strong>${s.horizon_days}g:</strong>${s.summary}</li>`).join("")}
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
          h2.textContent = "86 Yıl (ERA5 1940–20

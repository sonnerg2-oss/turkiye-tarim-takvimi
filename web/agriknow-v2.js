(function () {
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

  function renderPhenology(weeklyData, onlyHighRisk) {
    const grid = document.getElementById("v2-phenology-grid");
    if (!grid || !weeklyData) return;

    const cards = [];
    (weeklyData.regions || []).forEach((reg) => {
      (reg.phenology_profiles || []).forEach((prof) => {
        const r = prof.risk_index;
        if (!r) return;
        if (onlyHighRisk && r.total_risk < 55) return;

        const s = r.scores || {};
        const bars = [
          ["Don", s.frost || 0],
          ["Kuraklık", s.drought || 0],
          ["Isı", s.heat || 0],
          ["Yağış", s.precipitation || 0],
          ["Hastalık", s.disease || 0],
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

  async function init() {
    const root = document.getElementById("agriknow-v2-root");
    if (!root) return;
    mountShell(root);

    const [weekly, scores, warnings, sources] = await Promise.all([
      fetchJsonSafe("data/reports/weekly/latest.json"),
      fetchJsonSafe("data/api/v1/scores/latest.json"),
      fetchJsonSafe("data/api/v1/warnings/latest.json"),
      fetchJsonSafe("data/metadata/sources.json"),
    ]);

    const pill = document.getElementById("v2-score-pill");
    if (pill) {
      if (scores && scores.national_index) {
        const n = scores.national_index;
        pill.textContent = `AGRIKNOW Skoru: ${n.agriknow_score}/100 (${n.grade} · ${n.grade_label})`;
      } else {
        pill.textContent = "AGRIKNOW Skoru: Veri bekleniyor";
      }
    }

    const warnGrid = document.getElementById("v2-warnings-grid");
    if (warnGrid) {
      const activeZones = ((warnings && warnings.zones) || []).filter((z) => (z.signals || []).length > 0).slice(0, 6);
      warnGrid.innerHTML = activeZones.length
        ? activeZones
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
        : `<p style="font-size:0.86rem;color:var(--muted,#5c6b63);">Önümüzdeki 14–30 gün için kritik erken uyarı sinyali bulunmuyor.</p>`;
    }

    renderPhenology(weekly, false);
    const toggle = document.getElementById("v2-only-high-risk");
    if (toggle) {
      toggle.addEventListener("change", () => renderPhenology(weekly, toggle.checked));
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
  }

  document.addEventListener("DOMContentLoaded", init);
})();

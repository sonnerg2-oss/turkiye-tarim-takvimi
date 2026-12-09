const CATEGORY_LABELS = {
  toprak_hazirligi: "Toprak Hazırlığı",
  ekim_dikim: "Ekim / Dikim",
  budama_bakim: "Budama / Bakım",
  gubreleme_sulama: "Gübreleme / Sulama",
  koruma_hasat: "Koruma / Hasat",
};

const MONTH_NAMES_TR = [
  "Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran",
  "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"
];

const CLIMATE_NEWS_RULES = [
  {
    key: "drought_water",
    badge: "Kuraklık / Nem Eşleşmesi",
    keywords: ["kuraklık", "su kıtlığı", "baraj", "sulama", "nem", "yağış azlığı"],
    matchesRegion: (reg) =>
      reg.observed_precip_mm < (reg.reference_99y.precip_mm / 4) * 0.5 ||
      reg.reference_20y.delta_temp_c >= 1.0,
  },
  {
    key: "frost_cold",
    badge: "Don / Soğuk Sapma Eşleşmesi",
    keywords: ["zirai don", "don riski", "soğuk hava", "kar yağışı", "ayaz"],
    matchesRegion: (reg) =>
      reg.reference_99y.delta_temp_c <= -1.0 || reg.reference_20y.delta_temp_c <= -1.0,
  },
  {
    key: "heat_anomaly",
    badge: "Sıcaklık Sapması Eşleşmesi",
    keywords: ["sıcak hava", "sıcaklık rekoru", "erken uyanma", "buharlaşma", "rekolte"],
    matchesRegion: (reg) =>
      reg.reference_99y.delta_temp_c >= 1.5 || reg.reference_20y.delta_temp_c >= 1.2,
  },
];

let currentPeriod = "weekly";
let currentCategory = "all";
let currentNewsSource = "all";
let currentReport = null;
let archiveIndex = { weekly: [], monthly: [] };
let regionalCalendar = {};
let newsFeed = [];
let newsUpdatedAt = "";
let newsMetaSummary = { count: 0, last_7d_count: 0, by_source: {} };

const formatDelta = (val) => (val > 0 ? `+${val.toFixed(1)}°C` : `${val.toFixed(1)}°C`);
const deltaClass = (val) => (val > 0.5 ? "delta-warm" : val < -0.5 ? "delta-cool" : "");
const barWidth = (absVal) => `${Math.min(100, Math.max(12, Math.round((absVal / 4) * 100)))}%`;

async function loadArchiveIndex() {
  try {
    const res = await fetch("data/reports/index.json");
    if (res.ok) archiveIndex = await res.json();
  } catch (_) {}
  populateArchiveSelect();
}

function populateArchiveSelect() {
  const select = document.getElementById("filter-archive");
  const entries = archiveIndex[currentPeriod] || [];
  select.innerHTML = `<option value="latest">En Güncel Rapor (${currentPeriod}/latest.json)</option>`;
  entries.forEach((item) => {
    const opt = document.createElement("option");
    opt.value = item.path;
    opt.textContent = `${item.period_label} (Ay: ${item.month})`;
    select.appendChild(opt);
  });
}

async function loadRegionalCalendar() {
  try {
    const res = await fetch("data/crops/regional_calendar.json");
    if (res.ok) {
      const json = await res.json();
      regionalCalendar = json.calendar || {};
    }
  } catch (_) {
    regionalCalendar = {};
  }
}

async function loadNewsFeed() {
  const metaEl = document.getElementById("news-meta");
  try {
    const res = await fetch("data/news/latest.json");
    if (!res.ok) throw new Error("Haber verisi bulunamadı");
    const json = await res.json();
    newsFeed = json.items || [];
    newsUpdatedAt = json.updated_at_utc || "";
    newsMetaSummary = {
      count: json.count ?? newsFeed.length,
      last_7d_count: json.last_7d_count ?? 0,
      by_source: json.by_source || {},
    };
    if (metaEl && newsUpdatedAt) {
      metaEl.textContent = `Ulusal, popüler tarım portalları ve uluslararası RSS kaynakları · UTC: ${newsUpdatedAt}`;
    }
  } catch (_) {
    newsFeed = [];
    newsMetaSummary = { count: 0, last_7d_count: 0, by_source: {} };
    if (metaEl) metaEl.textContent = "Haber akışı henüz oluşturulmadı (scripts/fetch_news.py çalıştırılabilir).";
  }
  populateNewsSourceSelect();
}

function populateNewsSourceSelect() {
  const select = document.getElementById("filter-news-source");
  if (!select) return;

  const sources = Array.from(
    new Set(newsFeed.map((item) => item.source).filter(Boolean))
  ).sort((a, b) => a.localeCompare(b, "tr"));

  select.innerHTML = `<option value="all">Tüm Haber Kaynakları (${newsFeed.length})</option>`;
  sources.forEach((src) => {
    const opt = document.createElement("option");
    opt.value = src;
    opt.textContent = src;
    select.appendChild(opt);
  });

  if (currentNewsSource !== "all" && sources.includes(currentNewsSource)) {
    select.value = currentNewsSource;
  } else {
    currentNewsSource = "all";
  }
}

async function loadReport(period, customPath = null) {
  currentPeriod = period;
  const metaEl = document.getElementById("report-meta");
  metaEl.textContent = "Rapor verisi yükleniyor...";
  const targetPath = customPath || `data/reports/${period}/latest.json`;

  try {
    const res = await fetch(targetPath);
    if (!res.ok) throw new Error("Rapor dosyası bulunamadı");
    currentReport = await res.json();
    metaEl.textContent = `${currentReport.period_label} · Ay ${currentReport.month} · UTC ${currentReport.generated_at_utc}`;
    renderAll();
  } catch (err) {
    metaEl.textContent = `Rapor yüklenemedi (${err.message})`;
  }
}

function matchesSearch(reg, activity, query) {
  if (!query) return true;
  const haystack = [
    reg.region_name,
    reg.reference_99y?.note || "",
    reg.reference_20y?.trend_note || "",
    activity?.crop || "",
    activity?.stage || "",
    activity?.sensitivity || "",
  ]
    .join(" ")
    .toLocaleLowerCase("tr");
  return haystack.includes(query);
}

function getMatchedNewsForRegion(reg) {
  return newsFeed.filter((item) => {
    const regionOk =
      !Array.isArray(item.regions) ||
      item.regions.includes("all") ||
      item.regions.includes(reg.region_id);
    if (!regionOk) return false;

    const text = `${item.title || ""} ${item.summary || ""}`.toLocaleLowerCase("tr");
    const hasExplicitRegion = Array.isArray(item.regions) && item.regions.includes(reg.region_id);
    const matchedRule = CLIMATE_NEWS_RULES.find(
      (rule) => rule.matchesRegion(reg) && rule.keywords.some((kw) => text.includes(kw))
    );

    return Boolean(matchedRule) || (hasExplicitRegion && Boolean(item.title));
  });
}

function getNewsClimateBadge(item, allRegions) {
  const text = `${item.title || ""} ${item.summary || ""}`.toLocaleLowerCase("tr");
  for (const rule of CLIMATE_NEWS_RULES) {
    const kwHit = rule.keywords.some((kw) => text.includes(kw));
    if (!kwHit) continue;
    const regHit = allRegions.some((reg) => {
      const regOk =
        !Array.isArray(item.regions) ||
        item.regions.includes("all") ||
        item.regions.includes(reg.region_id);
      return regOk && rule.matchesRegion(reg);
    });
    if (regHit) return rule.badge;
  }
  return null;
}

function renderCards(filteredRegions, searchQuery) {
  const grid = document.getElementById("cards-grid");
  grid.innerHTML = "";

  filteredRegions.forEach((reg) => {
    const rawActivities = reg.scheduled_activities || [];
    const activities = rawActivities.filter((a) => {
      const catOk = currentCategory === "all" || a.category === currentCategory;
      const searchOk = matchesSearch(reg, a, searchQuery);
      return catOk && searchOk;
    });

    const regionMatchesDirectly =
      currentCategory === "all" &&
      rawActivities.length === 0 &&
      matchesSearch(reg, null, searchQuery);

    if (activities.length === 0 && !regionMatchesDirectly) return;

    const d99 = reg.reference_99y.delta_temp_c;
    const d20 = reg.reference_20y.delta_temp_c;

    const tasksHtml = activities.length
      ? activities
          .map(
            (a) => `
          <li class="task-item">
            <span class="cat-tag">${CATEGORY_LABELS[a.category] || a.category}</span>
            <div><strong>${a.crop}</strong> — ${a.stage}</div>
            <small style="color:var(--muted)">Hassasiyet: ${a.sensitivity}</small>
          </li>`
          )
          .join("")
      : `<li class="task-item"><em>${reg.reference_99y.note}</em></li>`;

    const alertsHtml = (reg.warnings || [])
      .map((w) => `<div class="alert-box">⚠️ ${w}</div>`)
      .join("");

    const matchedNews = getMatchedNewsForRegion(reg).slice(0, 2);
    const matchedNewsHtml = matchedNews.length
      ? `
      <div class="matched-news-box">
        <div class="matched-news-title">📰 Bölgeyle İlişkili Öne Çıkan Haberler</div>
        ${matchedNews
          .map((n) =>
            n.link
              ? `<a href="${n.link}" target="_blank" rel="noopener noreferrer">${n.title}</a>`
              : `<span>${n.title}</span>`
          )
          .join(" · ")}
      </div>`
      : "";

    const card = document.createElement("article");
    card.className = "card";
    card.innerHTML = `
      <div class="card-top">
        <h2>${reg.region_name}</h2>
        <span class="temp-badge">${reg.observed_avg_temp_c.toFixed(1)}°C</span>
      </div>
      <div class="ref-box">
        <div>
          <small>99 Yıl (${reg.reference_99y.temp_c}°C)</small>
          <strong>${formatDelta(d99)}</strong>
          <div class="bar-track"><div class="bar-fill ${d99 > 0 ? "warm" : ""}" style="width:${barWidth(Math.abs(d99))}"></div></div>
        </div>
        <div>
          <small>20 Yıl (${reg.reference_20y.temp_c}°C)</small>
          <strong>${formatDelta(d20)}</strong>
          <div class="bar-track"><div class="bar-fill ${d20 > 0 ? "warm" : ""}" style="width:${barWidth(Math.abs(d20))}"></div></div>
        </div>
      </div>
      <ul class="task-list">${tasksHtml}</ul>
      ${alertsHtml}
      ${matchedNewsHtml}
    `;
    grid.appendChild(card);
  });
}

function renderComparisonTable(filteredRegions) {
  const tbody = document.getElementById("comparison-tbody");
  tbody.innerHTML = "";

  filteredRegions.forEach((reg) => {
    const d99 = reg.reference_99y.delta_temp_c;
    const d20 = reg.reference_20y.delta_temp_c;
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td><strong>${reg.region_name}</strong></td>
      <td>${reg.observed_avg_temp_c.toFixed(1)}°C</td>
      <td>${reg.reference_99y.temp_c.toFixed(1)}°C</td>
      <td>${reg.reference_20y.temp_c.toFixed(1)}°C</td>
      <td class="${deltaClass(d99)}">${formatDelta(d99)}</td>
      <td class="${deltaClass(d20)}">${formatDelta(d20)}</td>
      <td>${reg.reference_20y.precip_mm} mm</td>
    `;
    tbody.appendChild(tr);
  });
}

function renderCalendarMatrix(filteredRegions) {
  const tbody = document.getElementById("calendar-matrix-tbody");
  if (!tbody) return;
  tbody.innerHTML = "";

  const activeMonth = currentReport ? Number(currentReport.month) : new Date().getMonth() + 1;

  filteredRegions.forEach((reg) => {
    const regionCal = regionalCalendar[reg.region_id] || {};
    const tr = document.createElement("tr");

    const regionTd = document.createElement("td");
    regionTd.innerHTML = `<strong>${reg.region_name}</strong>`;
    tr.appendChild(regionTd);

    for (let m = 1; m <= 12; m++) {
      const td = document.createElement("td");
      const tasks = regionCal[String(m)] || [];
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `cal-cell ${tasks.length > 0 ? "has-task" : ""} ${m === activeMonth ? "current-month" : ""}`;
      btn.textContent = tasks.length > 0 ? String(tasks.length) : "·";
      btn.title = tasks.length > 0
        ? `${reg.region_name} - ${MONTH_NAMES_TR[m - 1]}: ${tasks.map((t) => t.crop).join(", ")}`
        : `${reg.region_name} - ${MONTH_NAMES_TR[m - 1]}: Kayıtlı işlem yok`;

      if (tasks.length > 0) {
        btn.addEventListener("click", () => {
          document.getElementById("filter-region").value = reg.region_id;
          renderAll();
          const detailText = tasks
            .map((t) => `• ${t.crop} (${t.stage} — Hassasiyet: ${t.sensitivity})`)
            .join(" | ");
          document.getElementById("report-meta").textContent =
            `${reg.region_name} · ${MONTH_NAMES_TR[m - 1]}: ${detailText}`;
        });
      }

      td.appendChild(btn);
      tr.appendChild(td);
    }

    tbody.appendChild(tr);
  });
}

function renderNews(regionFilter, searchQuery) {
  const strip = document.getElementById("news-summary-strip");
  const container = document.getElementById("news-list");
  if (!container) return;

  const filtered = newsFeed.filter((item) => {
    const regOk =
      regionFilter === "all" ||
      !Array.isArray(item.regions) ||
      item.regions.includes("all") ||
      item.regions.includes(regionFilter);
    const catOk = currentCategory === "all" || item.category === currentCategory;
    const srcOk = currentNewsSource === "all" || item.source === currentNewsSource;
    const text = `${item.title || ""} ${item.summary || ""} ${item.source || ""}`.toLowerCase();
    const searchOk = !searchQuery || text.includes(searchQuery);
    return regOk && catOk && srcOk && searchOk;
  });

  if (strip) {
    const sourceChips = Object.entries(newsMetaSummary.by_source)
      .slice(0, 4)
      .map(([src, cnt]) => `<span class="news-kpi accent">${src}: ${cnt}</span>`)
      .join("");

    strip.innerHTML = `
      <span class="news-kpi">Son 7 Gün: ${newsMetaSummary.last_7d_count} haber</span>
      <span class="news-kpi">Filtrelenen: ${filtered.length} / ${newsMetaSummary.count}</span>
      ${sourceChips}
    `;
  }

  container.innerHTML = "";
  if (!filtered.length) {
    container.innerHTML = `<div class="news-card"><span class="news-summary">Seçili filtrelere uyan güncel haber bulunamadı.</span></div>`;
    return;
  }

  const allRegs = currentReport?.regions || [];
  filtered.slice(0, 12).forEach((item) => {
    const el = document.createElement("article");
    el.className = "news-card";
    const titleHtml = item.link
      ? `<a href="${item.link}" target="_blank" rel="noopener noreferrer">${item.title}</a>`
      : item.title;
    const climateBadge = getNewsClimateBadge(item, allRegs);
    const climateBadgeHtml = climateBadge
      ? `<span class="climate-match-badge">⚡ ${climateBadge}</span>`
      : "";

    el.innerHTML = `
      <div class="news-top">
        <span class="news-source">${item.source || "Dış Kaynak"}</span>
        <span>${item.published_at || ""}</span>
      </div>
      ${climateBadgeHtml}
      <h3 class="news-title">${titleHtml}</h3>
      ${item.summary ? `<p class="news-summary">${item.summary}</p>` : ""}
    `;
    container.appendChild(el);
  });
}

function getFilteredExportPayload() {
  if (!currentReport) return { report: null, news: [] };

  const regionFilter = document.getElementById("filter-region").value;
  const searchQuery = document.getElementById("filter-search").value.trim().toLocaleLowerCase("tr");

  const regions = (currentReport.regions || [])
    .filter((r) => regionFilter === "all" || r.region_id === regionFilter)
    .map((reg) => {
      const activities = (reg.scheduled_activities || []).filter((a) => {
        const catOk = currentCategory === "all" || a.category === currentCategory;
        const searchOk = matchesSearch(reg, a, searchQuery);
        return catOk && searchOk;
      });
      return { ...reg, scheduled_activities: activities };
    })
    .filter((reg) => {
      if (currentCategory === "all" && !searchQuery) return true;
      return (
        reg.scheduled_activities.length > 0 ||
        (currentCategory === "all" && matchesSearch(reg, null, searchQuery))
      );
    });

  const filteredNews = newsFeed.filter((item) => {
    const regOk =
      regionFilter === "all" ||
      !Array.isArray(item.regions) ||
      item.regions.includes("all") ||
      item.regions.includes(regionFilter);
    const catOk = currentCategory === "all" || item.category === currentCategory;
    const srcOk = currentNewsSource === "all" || item.source === currentNewsSource;
    const text = `${item.title || ""} ${item.summary || ""} ${item.source || ""}`.toLowerCase();
    const searchOk = !searchQuery || text.includes(searchQuery);
    return regOk && catOk && srcOk && searchOk;
  });

  return {
    report: { ...currentReport, regions },
    news: filteredNews,
  };
}

function triggerDownload(content, filename, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function escapeCsvCell(value) {
  const str = String(value ?? "");
  return `"${str.replace(/"/g, '""')}"`;
}

function exportAsJson() {
  const payload = getFilteredExportPayload();
  if (!payload.report) return;
  const stamp = payload.report.report_id || "agriknow-report";
  triggerDownload(JSON.stringify(payload, null, 2), `${stamp}-filtered.json`, "application/json;charset=utf-8");
}

function exportAsCsv() {
  const payload = getFilteredExportPayload();
  if (!payload.report) return;

  const headers = [
    "Donem", "Ay", "Bolge", "Guncel_Sicaklik_C", "99_Yil_Norm_C", "20_Yil_Trend_C",
    "99_Yil_Sapma_C", "20_Yil_Sapma_C", "20_Yil_Yagis_mm", "Urun", "Asama", "Kategori", "Hassasiyet", "Uyarilar"
  ];
  const rows = [headers.map(escapeCsvCell).join(",")];

  (payload.report.regions || []).forEach((reg) => {
    const baseCols = [
      payload.report.period_label,
      payload.report.month,
      reg.region_name,
      reg.observed_avg_temp_c,
      reg.reference_99y?.temp_c ?? "",
      reg.reference_20y?.temp_c ?? "",
      reg.reference_99y?.delta_temp_c ?? "",
      reg.reference_20y?.delta_temp_c ?? "",
      reg.reference_20y?.precip_mm ?? "",
    ];
    const warningsStr = (reg.warnings || []).join(" | ");
    const activities = reg.scheduled_activities || [];

    if (activities.length === 0) {
      rows.push([...baseCols, "", "", "", "", warningsStr].map(escapeCsvCell).join(","));
    } else {
      activities.forEach((act) => {
        rows.push(
          [...baseCols, act.crop || "", act.stage || "", act.category || "", act.sensitivity || "", warningsStr]
            .map(escapeCsvCell)
            .join(",")
        );
      });
    }
  });

const stamp = payload.report.report_id || "agriknow-report";
triggerDownload("\uFEFF" + rows.join("\n"), `${stamp}-filtered.csv`, "text/csv;charset=utf-8");
}

function renderAll() {
  if (!currentReport) return;
  const regionFilter = document.getElementById("filter-region").value;
  const searchQuery = document.getElementById("filter-search").value.trim().toLocaleLowerCase("tr");

  const filteredRegions = currentReport.regions.filter(
    (r) => regionFilter === "all" || r.region_id === regionFilter
  );

  renderCards(filteredRegions, searchQuery);
  renderComparisonTable(filteredRegions);
  renderCalendarMatrix(filteredRegions);
  renderNews(regionFilter, searchQuery);
}

document.querySelectorAll(".nav-btn[data-period]").forEach((btn) => {
  btn.addEventListener("click", async () => {
    document.querySelectorAll(".nav-btn[data-period]").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    currentPeriod = btn.dataset.period;
    populateArchiveSelect();
    await loadReport(currentPeriod, "latest");
  });
});

document.querySelectorAll("#category-chips .chip").forEach((chip) => {
  chip.addEventListener("click", () => {
    document.querySelectorAll("#category-chips .chip").forEach((c) => c.classList.remove("active"));
    chip.classList.add("active");
    currentCategory = chip.dataset.category;
    renderAll();
  });
});

document.getElementById("filter-archive").addEventListener("change", (e) => {
  const val = e.target.value;
  loadReport(currentPeriod, val === "latest" ? null : val);
});

document.getElementById("filter-region").addEventListener("change", renderAll);
document.getElementById("filter-search").addEventListener("input", renderAll);
document.getElementById("filter-news-source")?.addEventListener("change", (e) => {
  currentNewsSource = e.target.value;
  renderAll();
});
document.getElementById("btn-export-json")?.addEventListener("click", exportAsJson);
document.getElementById("btn-export-csv")?.addEventListener("click", exportAsCsv);

(async () => {
  await Promise.all([loadArchiveIndex(), loadRegionalCalendar(), loadNewsFeed()]);
  await loadReport("weekly");
})();

/* Chart.js v4 visualizations for PaisaLens */
window.PLCharts = (() => {
  const CATEGORY_PALETTE = [
    "#0D7A5F",
    "#2A6F97",
    "#D97706",
    "#C93B3B",
    "#4A7C59",
    "#577590",
    "#B56576",
    "#6D597A",
    "#2F6690",
    "#8D6E63",
    "#43AA8B",
    "#7C7972",
  ];

  const instances = {
    doughnut: null,
    monthly: null,
    trend: null,
    debitCredit: null,
  };

  const lastArgs = {
    doughnut: null,
    monthly: null,
    trend: null,
    debitCredit: null,
  };

  function getThemeColors() {
    const cs = getComputedStyle(document.documentElement);
    return {
      surface: cs.getPropertyValue("--bg-surface").trim() || "#FFFFFF",
      inkSecondary: cs.getPropertyValue("--ink-secondary").trim() || "#5C5A55",
      grid: cs.getPropertyValue("--border-hairline").trim() || "#E5E2DC",
    };
  }

  function destroyChart(key) {
    if (instances[key]) {
      instances[key].destroy();
      instances[key] = null;
    }
  }

  function renderCategoryDoughnut(categories, totalExpenses) {
    lastArgs.doughnut = [categories, totalExpenses];
    destroyChart("doughnut");
    const canvas = document.getElementById("categoryDoughnutChart");
    const legendEl = document.getElementById("categoryLegend");
    const centerEl = document.getElementById("doughnutCenterTotal");
    if (!canvas || !legendEl) return;

    const theme = getThemeColors();
    centerEl.textContent = PLFormat.inr(totalExpenses || 0);

    if (!categories || !categories.length) {
      legendEl.innerHTML = '<li class="legend-item">No expense data in current filter.</li>';
      return;
    }

    const labels = categories.map((c) => c.category);
    const values = categories.map((c) => c.amount);
    const colors = categories.map((_, idx) => CATEGORY_PALETTE[idx % CATEGORY_PALETTE.length]);

    instances.doughnut = new Chart(canvas, {
      type: "doughnut",
      data: {
        labels,
        datasets: [
          {
            data: values,
            backgroundColor: colors,
            borderColor: theme.surface,
            borderWidth: 2,
            hoverOffset: 6,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: "68%",
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              label(ctx) {
                const cat = categories[ctx.dataIndex];
                return ` ${cat.category}: ${PLFormat.inr(cat.amount)} (${cat.percentage}%)`;
              },
            },
          },
        },
      },
    });

    legendEl.innerHTML = categories
      .map((c, idx) => {
        const color = colors[idx];
        return `
          <li class="legend-item">
            <span class="legend-left">
              <span class="legend-swatch" style="background:${color}"></span>
              <span class="legend-name">${PLFormat.escapeHtml(c.category)}</span>
            </span>
            <span class="legend-right tabular">${PLFormat.inr(c.amount)} (${c.percentage}%)</span>
          </li>
        `;
      })
      .join("");
  }

  function renderMonthlyBar(monthly) {
    lastArgs.monthly = [monthly];
    destroyChart("monthly");
    const canvas = document.getElementById("monthlyBarChart");
    if (!canvas) return;
    const theme = getThemeColors();

    instances.monthly = new Chart(canvas, {
      type: "bar",
      data: {
        labels: (monthly || []).map((m) => m.label),
        datasets: [
          {
            label: "Expenses",
            data: (monthly || []).map((m) => m.expenses),
            backgroundColor: "#0D7A5F",
            borderRadius: 5,
            maxBarThickness: 44,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              label: (ctx) => ` Spend: ${PLFormat.inr(ctx.parsed.y)}`,
            },
          },
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: { color: theme.inkSecondary },
          },
          y: {
            beginAtZero: true,
            grid: { color: theme.grid, tickBorderDash: [4, 4] },
            ticks: { color: theme.inkSecondary, callback: (v) => PLFormat.compactInr(v) },
          },
        },
      },
    });
  }

  function renderTrendLine(series, mode) {
    lastArgs.trend = [series, mode];
    destroyChart("trend");
    const canvas = document.getElementById("trendLineChart");
    if (!canvas) return;
    const theme = getThemeColors();

    const labels = (series || []).map((p) =>
      mode === "weekly" ? `Wk ${PLFormat.dateIndian(p.week_start)}` : PLFormat.dateIndian(p.date)
    );
    const values = (series || []).map((p) => p.amount);

    instances.trend = new Chart(canvas, {
      type: "line",
      data: {
        labels,
        datasets: [
          {
            label: mode === "weekly" ? "Weekly Spend" : "Daily Spend",
            data: values,
            borderColor: "#2A6F97",
            backgroundColor: "rgba(42, 111, 151, 0.12)",
            fill: true,
            tension: 0.25,
            pointRadius: 2.5,
            pointHoverRadius: 5,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: "index", intersect: false },
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              label: (ctx) => ` ${PLFormat.inr(ctx.parsed.y)}`,
            },
          },
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: { color: theme.inkSecondary, maxTicksLimit: 8 },
          },
          y: {
            beginAtZero: true,
            grid: { color: theme.grid },
            ticks: { color: theme.inkSecondary, callback: (v) => PLFormat.compactInr(v) },
          },
        },
      },
    });
  }

  function renderDebitCredit(series) {
    lastArgs.debitCredit = [series];
    destroyChart("debitCredit");
    const canvas = document.getElementById("debitCreditChart");
    if (!canvas) return;
    const theme = getThemeColors();

    instances.debitCredit = new Chart(canvas, {
      type: "bar",
      data: {
        labels: (series || []).map((m) => m.label),
        datasets: [
          {
            label: "Income",
            data: (series || []).map((m) => m.income),
            backgroundColor: "#0D7A5F",
            borderRadius: 4,
            maxBarThickness: 32,
          },
          {
            label: "Expenses",
            data: (series || []).map((m) => m.expenses),
            backgroundColor: "#C93B3B",
            borderRadius: 4,
            maxBarThickness: 32,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { position: "top", align: "end", labels: { color: theme.inkSecondary } },
          tooltip: {
            callbacks: {
              label: (ctx) => ` ${ctx.dataset.label}: ${PLFormat.inr(ctx.parsed.y)}`,
            },
          },
        },
        scales: {
          x: { grid: { display: false }, ticks: { color: theme.inkSecondary } },
          y: {
            beginAtZero: true,
            grid: { color: theme.grid },
            ticks: { color: theme.inkSecondary, callback: (v) => PLFormat.compactInr(v) },
          },
        },
      },
    });
  }

  window.addEventListener("paisaLensThemeChange", () => {
    const theme = getThemeColors();
    if (instances.doughnut) {
      instances.doughnut.data.datasets[0].borderColor = theme.surface;
      instances.doughnut.update("none");
    }
    if (instances.monthly) {
      instances.monthly.options.scales.x.ticks.color = theme.inkSecondary;
      instances.monthly.options.scales.y.ticks.color = theme.inkSecondary;
      instances.monthly.options.scales.y.grid.color = theme.grid;
      instances.monthly.update("none");
    }
    if (instances.trend) {
      instances.trend.options.scales.x.ticks.color = theme.inkSecondary;
      instances.trend.options.scales.y.ticks.color = theme.inkSecondary;
      instances.trend.options.scales.y.grid.color = theme.grid;
      instances.trend.update("none");
    }
    if (instances.debitCredit) {
      instances.debitCredit.options.plugins.legend.labels.color = theme.inkSecondary;
      instances.debitCredit.options.scales.x.ticks.color = theme.inkSecondary;
      instances.debitCredit.options.scales.y.ticks.color = theme.inkSecondary;
      instances.debitCredit.options.scales.y.grid.color = theme.grid;
      instances.debitCredit.update("none");
    }
  });

  return {
    renderCategoryDoughnut,
    renderMonthlyBar,
    renderTrendLine,
    renderDebitCredit,
  };
})();

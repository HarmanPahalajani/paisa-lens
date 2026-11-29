/* Main frontend controller for PaisaLens */
(() => {
  const CATEGORIES = [
    "Food & Dining",
    "Shopping",
    "Transportation",
    "Utilities & Bills",
    "Entertainment",
    "Healthcare",
    "Education",
    "Travel",
    "Subscriptions",
    "Cash Withdrawals",
    "Investments",
    "Others",
  ];

  const state = {
    statementId: null,
    statements: [],
    dashboard: null,
    trendMode: "daily",
    filters: {
      start_date: "",
      end_date: "",
      category: "all",
      txn_type: "all",
      search: "",
    },
    txnQuery: {
      sort_by: "txn_date",
      sort_dir: "desc",
      page: 1,
      per_page: 15,
    },
  };

  const els = {
    uploadView: document.getElementById("uploadView"),
    dashboardView: document.getElementById("dashboardView"),
    statementSelect: document.getElementById("statementSelect"),
    uploadNewBtn: document.getElementById("uploadNewBtn"),
    exportPdfBtn: document.getElementById("exportPdfBtn"),
    dropzone: document.getElementById("dropzone"),
    pdfFileInput: document.getElementById("pdfFileInput"),
    trySampleBtn: document.getElementById("trySampleBtn"),
    uploadStatus: document.getElementById("uploadStatus"),
    filterStartDate: document.getElementById("filterStartDate"),
    filterEndDate: document.getElementById("filterEndDate"),
    filterCategory: document.getElementById("filterCategory"),
    filterType: document.getElementById("filterType"),
    filterSearch: document.getElementById("filterSearch"),
    clearFiltersBtn: document.getElementById("clearFiltersBtn"),
    kpiGrid: document.getElementById("kpiGrid"),
    trendDailyBtn: document.getElementById("trendDailyBtn"),
    trendWeeklyBtn: document.getElementById("trendWeeklyBtn"),
    highestMerchantsList: document.getElementById("highestMerchantsList"),
    frequentMerchantsList: document.getElementById("frequentMerchantsList"),
    highestDaysList: document.getElementById("highestDaysList"),
    largestTxnsList: document.getElementById("largestTxnsList"),
    insightsSourceLabel: document.getElementById("insightsSourceLabel"),
    insightsErrorBanner: document.getElementById("insightsErrorBanner"),
    insightsSummaryText: document.getElementById("insightsSummaryText"),
    insightsGrid: document.getElementById("insightsGrid"),
    refreshInsightsBtn: document.getElementById("refreshInsightsBtn"),
    anomaliesContainer: document.getElementById("anomaliesContainer"),
    recurringList: document.getElementById("recurringList"),
    behaviorSummaryMeta: document.getElementById("behaviorSummaryMeta"),
    momDeltasList: document.getElementById("momDeltasList"),
    txnCountLabel: document.getElementById("txnCountLabel"),
    txnTableBody: document.getElementById("txnTableBody"),
    mobileTxnList: document.getElementById("mobileTxnList"),
    paginationInfo: document.getElementById("paginationInfo"),
    prevPageBtn: document.getElementById("prevPageBtn"),
    nextPageBtn: document.getElementById("nextPageBtn"),
  };

  function populateCategoryFilter() {
    els.filterCategory.innerHTML =
      '<option value="all">All Categories</option>' +
      CATEGORIES.map((c) => `<option value="${PLFormat.escapeHtml(c)}">${PLFormat.escapeHtml(c)}</option>`).join("");
  }

  function showUploadStatus(message, type = "info") {
    els.uploadStatus.textContent = message;
    els.uploadStatus.className = `status-banner is-${type}`;
    els.uploadStatus.classList.remove("is-hidden");
  }

  function showUploadView() {
    els.uploadView.classList.remove("is-hidden");
    els.dashboardView.classList.add("is-hidden");
  }

  function showDashboardView() {
    els.uploadView.classList.add("is-hidden");
    els.dashboardView.classList.remove("is-hidden");
    els.statementSelect.classList.remove("is-hidden");
    els.uploadNewBtn.classList.remove("is-hidden");
    els.exportPdfBtn.classList.remove("is-hidden");
  }

  function renderStatementSelector() {
    els.statementSelect.innerHTML = state.statements
      .map(
        (s) =>
          `<option value="${s.id}" ${s.id === state.statementId ? "selected" : ""}>${PLFormat.escapeHtml(
            s.filename
          )} (${s.transaction_count} txns)</option>`
      )
      .join("");
  }

  function renderKpis(kpis) {
    const netClass = kpis.net_cash_flow >= 0 ? "text-emerald" : "text-coral";
    const highest = kpis.highest_transaction;
    const largestCat = kpis.largest_spending_category;

    const cards = [
      {
        label: "Total Income",
        value: PLFormat.inr(kpis.total_income),
        cls: "text-emerald",
        sub: kpis.total_transfers > 0 ? `Excl. ${PLFormat.inr(kpis.total_transfers)} self-transfers` : "Salary & credits",
      },
      {
        label: "Total Expenses",
        value: PLFormat.inr(kpis.total_expenses),
        cls: "text-coral",
        sub: "Categorized debits",
      },
      {
        label: "Net Cash Flow",
        value: PLFormat.inr(kpis.net_cash_flow),
        cls: netClass,
        sub: kpis.net_cash_flow >= 0 ? "Positive surplus" : "Net deficit",
      },
      {
        label: "Total Transactions",
        value: String(kpis.total_transactions),
        cls: "",
        sub: `Avg spend: ${PLFormat.inr(kpis.average_transaction_value)}`,
      },
      {
        label: "Avg Transaction Value",
        value: PLFormat.inr(kpis.average_transaction_value),
        cls: "",
        sub: "Per debit expense",
      },
      {
        label: "Highest Transaction",
        value: highest ? PLFormat.inr(highest.amount) : "—",
        cls: "",
        sub: highest ? `${highest.merchant} (${PLFormat.dateIndian(highest.txn_date)})` : "No debits",
      },
      {
        label: "Largest Category",
        value: largestCat ? largestCat.category : "—",
        cls: "",
        sub: largestCat ? `${PLFormat.inr(largestCat.amount)} (${largestCat.percentage}%)` : "No expenses",
      },
    ];

    els.kpiGrid.innerHTML = cards
      .map(
        (c) => `
      <div class="kpi-card">
        <p class="kpi-label">${PLFormat.escapeHtml(c.label)}</p>
        <p class="kpi-value tabular ${c.cls}">${PLFormat.escapeHtml(c.value)}</p>
        <p class="kpi-sub">${PLFormat.escapeHtml(c.sub)}</p>
      </div>`
      )
      .join("");
  }

  function renderRankedList(targetEl, items, formatter, emptyMsg) {
    if (!items || !items.length) {
      targetEl.innerHTML = `<li class="ranked-item"><span class="ranked-sub">${emptyMsg}</span></li>`;
      return;
    }
    targetEl.innerHTML = items.map(formatter).join("");
  }

  function renderTrendsAndMerchants(data) {
    const series = state.trendMode === "weekly" ? data.weekly : data.daily;
    PLCharts.renderTrendLine(series, state.trendMode);
    PLCharts.renderDebitCredit(data.debit_vs_credit);

    renderRankedList(
      els.highestMerchantsList,
      data.merchants.highest_spending,
      (m) => `
        <li class="ranked-item">
          <div class="ranked-meta">
            <div class="ranked-title">${PLFormat.escapeHtml(m.merchant)}</div>
            <div class="ranked-sub">${PLFormat.escapeHtml(m.category)} · ${m.count} txn(s)</div>
          </div>
          <span class="ranked-amount tabular">${PLFormat.inr(m.total)}</span>
        </li>`,
      "No merchant spend recorded."
    );

    renderRankedList(
      els.frequentMerchantsList,
      data.merchants.most_frequent,
      (m) => `
        <li class="ranked-item">
          <div class="ranked-meta">
            <div class="ranked-title">${PLFormat.escapeHtml(m.merchant)}</div>
            <div class="ranked-sub">${PLFormat.escapeHtml(m.category)} · Total ${PLFormat.inr(m.total)}</div>
          </div>
          <span class="ranked-amount tabular">${m.count}x</span>
        </li>`,
      "No frequent merchants found."
    );

    renderRankedList(
      els.highestDaysList,
      data.top_insights.highest_spending_days,
      (d) => `
        <li class="ranked-item">
          <div class="ranked-meta">
            <div class="ranked-title">${PLFormat.dateIndian(d.date)}</div>
          </div>
          <span class="ranked-amount tabular text-coral">${PLFormat.inr(d.amount)}</span>
        </li>`,
      "No daily spend data."
    );

    renderRankedList(
      els.largestTxnsList,
      data.top_insights.largest_transactions,
      (t) => `
        <li class="ranked-item">
          <div class="ranked-meta">
            <div class="ranked-title">${PLFormat.escapeHtml(t.merchant)}</div>
            <div class="ranked-sub">${PLFormat.dateIndian(t.txn_date)} · ${PLFormat.escapeHtml(t.category)}</div>
          </div>
          <span class="ranked-amount tabular text-coral">${PLFormat.inr(t.amount)}</span>
        </li>`,
      "No large transactions found."
    );
  }

  function renderIntelligence(data) {
    // Anomalies
    if (!data.anomalies || !data.anomalies.length) {
      els.anomaliesContainer.innerHTML =
        '<p class="panel-subtitle">No statistical spending anomalies detected in the current selection.</p>';
    } else {
      els.anomaliesContainer.innerHTML = data.anomalies
        .map(
          (a) => `
          <div class="anomaly-card">
            <div class="anomaly-top">
              <span>${PLFormat.escapeHtml(a.merchant)} · ${PLFormat.escapeHtml(a.category)}</span>
              <span class="tabular text-coral">${PLFormat.inr(a.amount)}</span>
            </div>
            <p class="anomaly-reason">${PLFormat.dateIndian(a.txn_date)} — ${PLFormat.escapeHtml(a.reason)}</p>
            <p class="anomaly-disclaimer">${PLFormat.escapeHtml(a.disclaimer)}</p>
          </div>`
        )
        .join("");
    }

    // Recurring
    renderRankedList(
      els.recurringList,
      data.recurring,
      (r) => `
        <li class="ranked-item">
          <div class="ranked-meta">
            <div class="ranked-title">${PLFormat.escapeHtml(r.merchant)}</div>
            <div class="ranked-sub">${PLFormat.escapeHtml(r.frequency)} · ${r.occurrences}x · Next ~${PLFormat.dateIndian(
              r.next_expected_date
            )}</div>
          </div>
          <span class="ranked-amount tabular">${PLFormat.inr(r.avg_amount)}</span>
        </li>`,
      "No recurring expenses detected."
    );

    // Behavior & MoM deltas
    const beh = data.behavior || {};
    els.behaviorSummaryMeta.textContent = `Top 3 categories account for ${beh.top3_concentration_pct || 0}% of spending · Weekday: ${PLFormat.inr(
      beh.weekday_spend || 0
    )} · Weekend: ${PLFormat.inr(beh.weekend_spend || 0)}`;

    renderRankedList(
      els.momDeltasList,
      beh.mom_deltas,
      (m) => {
        const cls = m.delta > 0 ? "text-coral" : "text-emerald";
        const sign = m.delta > 0 ? "+" : "";
        return `
          <li class="ranked-item">
            <div class="ranked-meta">
              <div class="ranked-title">${PLFormat.escapeHtml(m.category)}</div>
              <div class="ranked-sub">Prev: ${PLFormat.inr(m.previous_month)} → Curr: ${PLFormat.inr(m.current_month)}</div>
            </div>
            <span class="ranked-amount tabular ${cls}">${sign}${PLFormat.inr(m.delta)} (${sign}${m.pct_change}%)</span>
          </li>`;
      },
      "Upload at least two months of transactions to see month-over-month deltas."
    );
  }

  function renderInsightsPanel(res) {
    if (res.source === "gemini") {
      els.insightsSourceLabel.textContent = "Generated via Google Gemini API (minimized aggregate data only)";
      els.insightsErrorBanner.classList.add("is-hidden");
    } else {
      els.insightsSourceLabel.textContent = "Deterministic Statistical Summary (Fallback)";
      if (res.error) {
        els.insightsErrorBanner.textContent = res.error;
        els.insightsErrorBanner.classList.remove("is-hidden");
      }
    }

    const ins = res.insights || {};
    els.insightsSummaryText.textContent = ins.summary || "";

    const sections = [
      ["high_spend_areas", "High-Spend Areas"],
      ["mom_comparisons", "Month-over-Month Comparisons"],
      ["reduction_opportunities", "Reduction Opportunities"],
      ["budgeting_suggestions", "Budgeting Suggestions"],
      ["saving_guidance", "Saving Guidance"],
      ["recurring_review_tips", "Recurring Payment Review"],
    ];

    els.insightsGrid.innerHTML = sections
      .map(([key, title]) => {
        const items = ins[key] || [];
        return `
          <div class="insight-box">
            <h4>${PLFormat.escapeHtml(title)}</h4>
            <ul>${items.map((i) => `<li>${PLFormat.escapeHtml(i)}</li>`).join("")}</ul>
          </div>`;
      })
      .join("");
  }

  function buildCategoryOptions(selected) {
    return CATEGORIES.map(
      (c) => `<option value="${PLFormat.escapeHtml(c)}" ${c === selected ? "selected" : ""}>${PLFormat.escapeHtml(c)}</option>`
    ).join("");
  }

  function renderTransactions(res) {
    els.txnCountLabel.textContent = `${res.total} transaction(s)`;
    els.paginationInfo.textContent = `Page ${res.page} of ${res.pages}`;
    els.prevPageBtn.disabled = res.page <= 1;
    els.nextPageBtn.disabled = res.page >= res.pages;

    if (!res.items.length) {
      els.txnTableBody.innerHTML = '<tr><td colspan="6">No transactions match the active filters.</td></tr>';
      els.mobileTxnList.innerHTML = '<p class="panel-subtitle">No transactions match the active filters.</p>';
      return;
    }

    els.txnTableBody.innerHTML = res.items
      .map(
        (t) => `
        <tr>
          <td class="tabular" style="white-space:nowrap;">${PLFormat.dateIndian(t.txn_date)}</td>
          <td>
            <div style="font-weight:500;">${PLFormat.escapeHtml(t.normalized_merchant)}</div>
            <div style="font-size:0.78rem; color:var(--ink-secondary);">${PLFormat.escapeHtml(t.description)}</div>
          </td>
          <td>
            <select class="category-select" data-txn-id="${t.id}" aria-label="Category for ${PLFormat.escapeHtml(t.normalized_merchant)}">
              ${buildCategoryOptions(t.category)}
            </select>
          </td>
          <td class="is-right tabular text-coral">${t.debit > 0 ? PLFormat.inr(t.debit) : "—"}</td>
          <td class="is-right tabular text-emerald">${t.credit > 0 ? PLFormat.inr(t.credit) : "—"}</td>
          <td class="is-right tabular">${t.balance !== null ? PLFormat.inr(t.balance) : "—"}</td>
        </tr>`
      )
      .join("");

    els.mobileTxnList.innerHTML = res.items
      .map((t) => {
        const isDebit = t.debit > 0;
        const amtText = isDebit ? `-${PLFormat.inr(t.debit)}` : `+${PLFormat.inr(t.credit)}`;
        const amtCls = isDebit ? "text-coral" : "text-emerald";
        return `
          <div class="mobile-txn-card">
            <div class="mobile-txn-top">
              <span>${PLFormat.escapeHtml(t.normalized_merchant)}</span>
              <span class="tabular ${amtCls}">${amtText}</span>
            </div>
            <div class="mobile-txn-desc">${PLFormat.escapeHtml(t.description)}</div>
            <div class="mobile-txn-bottom">
              <span class="ranked-sub">${PLFormat.dateIndian(t.txn_date)}</span>
              <select class="category-select" data-txn-id="${t.id}" aria-label="Category for ${PLFormat.escapeHtml(t.normalized_merchant)}">
                ${buildCategoryOptions(t.category)}
              </select>
            </div>
          </div>`;
      })
      .join("");
  }

  async function refreshDashboardAndTransactions() {
    if (!state.statementId) return;
    const [dashData, txnData] = await Promise.all([
      PLApi.getDashboard(state.statementId, state.filters),
      PLApi.getTransactions(state.statementId, { ...state.filters, ...state.txnQuery }),
    ]);

    state.dashboard = dashData;
    renderKpis(dashData.kpis);
    PLCharts.renderCategoryDoughnut(dashData.categories, dashData.kpis.total_expenses);
    PLCharts.renderMonthlyBar(dashData.monthly);
    renderTrendsAndMerchants(dashData);
    renderIntelligence(dashData);
    renderTransactions(txnData);
  }

  async function loadInsights(forceRefresh = false) {
    if (!state.statementId) return;
    els.insightsSourceLabel.textContent = "Generating insights...";
    els.refreshInsightsBtn.disabled = true;
    try {
      const res = await PLApi.getInsights(state.statementId, state.filters, forceRefresh);
      renderInsightsPanel(res);
    } catch (err) {
      els.insightsErrorBanner.textContent = err.message;
      els.insightsErrorBanner.classList.remove("is-hidden");
    } finally {
      els.refreshInsightsBtn.disabled = false;
    }
  }

  async function handleFileUpload(file) {
    if (!file) return;
    showUploadStatus(`Processing "${file.name}"...`, "info");
    try {
      const res = await PLApi.uploadPdf(file);
      state.statementId = res.statement.id;
      const listRes = await PLApi.listStatements();
      state.statements = listRes.statements;
      renderStatementSelector();
      showDashboardView();
      await refreshDashboardAndTransactions();
      await loadInsights(false);
    } catch (err) {
      showUploadStatus(err.message, "error");
    }
  }

  function bindEvents() {
    // Dropzone
    els.dropzone.addEventListener("click", () => els.pdfFileInput.click());
    els.dropzone.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        els.pdfFileInput.click();
      }
    });
    els.dropzone.addEventListener("dragover", (e) => {
      e.preventDefault();
      els.dropzone.classList.add("is-dragover");
    });
    els.dropzone.addEventListener("dragleave", () => els.dropzone.classList.remove("is-dragover"));
    els.dropzone.addEventListener("drop", (e) => {
      e.preventDefault();
      els.dropzone.classList.remove("is-dragover");
      const file = e.dataTransfer?.files?.[0];
      handleFileUpload(file);
    });
    els.pdfFileInput.addEventListener("change", (e) => {
      const file = e.target.files?.[0];
      handleFileUpload(file);
      e.target.value = "";
    });

    if (els.trySampleBtn) {
      els.trySampleBtn.addEventListener("click", async () => {
        showUploadStatus("Loading 3-month sample bank statement...", "info");
        els.trySampleBtn.disabled = true;
        try {
          const res = await PLApi.uploadSample();
          state.statementId = res.statement.id;
          const listRes = await PLApi.listStatements();
          state.statements = listRes.statements;
          renderStatementSelector();
          showDashboardView();
          await refreshDashboardAndTransactions();
          await loadInsights(false);
        } catch (err) {
          showUploadStatus(err.message, "error");
        } finally {
          els.trySampleBtn.disabled = false;
        }
      });
    }

    // Header actions
    els.uploadNewBtn.addEventListener("click", () => {
      els.uploadStatus.classList.add("is-hidden");
      showUploadView();
    });

    els.statementSelect.addEventListener("change", async (e) => {
      state.statementId = Number(e.target.value);
      state.txnQuery.page = 1;
      await refreshDashboardAndTransactions();
      await loadInsights(false);
    });

    els.exportPdfBtn.addEventListener("click", () => {
      if (!state.statementId) return;
      window.location.href = PLApi.getExportPdfUrl(state.statementId, state.filters);
    });

    // Tabs
    document.querySelectorAll(".tab-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const target = btn.dataset.tab;
        document.querySelectorAll(".tab-btn").forEach((b) => {
          const active = b.dataset.tab === target;
          b.classList.toggle("is-active", active);
          b.setAttribute("aria-selected", active ? "true" : "false");
        });
        document.querySelectorAll(".tab-panel").forEach((panel) => {
          panel.classList.toggle("is-active", panel.id === `tab-${target}`);
        });
      });
    });

    // Trend toggle
    els.trendDailyBtn.addEventListener("click", () => {
      state.trendMode = "daily";
      els.trendDailyBtn.classList.add("is-active");
      els.trendWeeklyBtn.classList.remove("is-active");
      if (state.dashboard) PLCharts.renderTrendLine(state.dashboard.daily, "daily");
    });
    els.trendWeeklyBtn.addEventListener("click", () => {
      state.trendMode = "weekly";
      els.trendWeeklyBtn.classList.add("is-active");
      els.trendDailyBtn.classList.remove("is-active");
      if (state.dashboard) PLCharts.renderTrendLine(state.dashboard.weekly, "weekly");
    });

    // Filters
    let searchTimer = null;
    const onFilterChange = async () => {
      state.filters.start_date = els.filterStartDate.value;
      state.filters.end_date = els.filterEndDate.value;
      state.filters.category = els.filterCategory.value;
      state.filters.txn_type = els.filterType.value;
      state.filters.search = els.filterSearch.value;
      state.txnQuery.page = 1;
      await refreshDashboardAndTransactions();
    };

    [els.filterStartDate, els.filterEndDate, els.filterCategory, els.filterType].forEach((el) =>
      el.addEventListener("change", onFilterChange)
    );
    els.filterSearch.addEventListener("input", () => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(onFilterChange, 250);
    });
    els.clearFiltersBtn.addEventListener("click", async () => {
      els.filterStartDate.value = "";
      els.filterEndDate.value = "";
      els.filterCategory.value = "all";
      els.filterType.value = "all";
      els.filterSearch.value = "";
      await onFilterChange();
    });

    // Manual category edit (delegated for desktop table & mobile cards)
    const onCategorySelect = async (e) => {
      const sel = e.target.closest(".category-select");
      if (!sel) return;
      const txnId = Number(sel.dataset.txnId);
      const newCategory = sel.value;
      sel.disabled = true;
      try {
        await PLApi.updateCategory(txnId, newCategory);
        await refreshDashboardAndTransactions();
        await loadInsights(false);
      } catch (err) {
        alert(err.message);
      } finally {
        sel.disabled = false;
      }
    };
    els.txnTableBody.addEventListener("change", onCategorySelect);
    els.mobileTxnList.addEventListener("change", onCategorySelect);

    // Table sorting
    document.querySelectorAll(".txn-table th[data-sort]").forEach((th) => {
      th.addEventListener("click", async () => {
        const col = th.dataset.sort;
        if (state.txnQuery.sort_by === col) {
          state.txnQuery.sort_dir = state.txnQuery.sort_dir === "asc" ? "desc" : "asc";
        } else {
          state.txnQuery.sort_by = col;
          state.txnQuery.sort_dir = "desc";
        }
        state.txnQuery.page = 1;
        await refreshDashboardAndTransactions();
      });
    });

    // Pagination
    els.prevPageBtn.addEventListener("click", async () => {
      if (state.txnQuery.page > 1) {
        state.txnQuery.page -= 1;
        await refreshDashboardAndTransactions();
      }
    });
    els.nextPageBtn.addEventListener("click", async () => {
      state.txnQuery.page += 1;
      await refreshDashboardAndTransactions();
    });

    // Insights refresh
    els.refreshInsightsBtn.addEventListener("click", () => loadInsights(true));
  }

  async function init() {
    populateCategoryFilter();
    bindEvents();
    try {
      const listRes = await PLApi.listStatements();
      state.statements = listRes.statements || [];
      if (state.statements.length > 0) {
        state.statementId = state.statements[0].id;
        renderStatementSelector();
        showDashboardView();
        await refreshDashboardAndTransactions();
        await loadInsights(false);
      } else {
        showUploadView();
      }
    } catch {
      showUploadView();
    }
  }

  document.addEventListener("DOMContentLoaded", init);
})();

/* REST API client for PaisaLens */
window.PLApi = (() => {
  function buildQuery(params) {
    const sp = new URLSearchParams();
    Object.entries(params || {}).forEach(([k, v]) => {
      if (v !== null && v !== undefined && String(v).trim() !== "") {
        sp.set(k, String(v).trim());
      }
    });
    return sp.toString();
  }

  async function requestJson(url, options = {}) {
    const res = await fetch(url, options);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || `Request failed (${res.status})`);
    }
    return data;
  }

  function listStatements() {
    return requestJson("/api/statements");
  }

  async function uploadPdf(file) {
    const formData = new FormData();
    formData.append("file", file);
    return requestJson("/api/upload", { method: "POST", body: formData });
  }

  function uploadSample() {
    return requestJson("/api/upload/sample", { method: "POST" });
  }

  function getDashboard(statementId, filters) {
    const qs = buildQuery({ statement_id: statementId, ...filters });
    return requestJson(`/api/dashboard?${qs}`);
  }

  function getTransactions(statementId, params) {
    const qs = buildQuery({ statement_id: statementId, ...params });
    return requestJson(`/api/transactions?${qs}`);
  }

  function updateCategory(txnId, category) {
    return requestJson(`/api/transactions/${txnId}/category`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ category }),
    });
  }

  function getInsights(statementId, filters, forceRefresh = false) {
    return requestJson("/api/insights", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        statement_id: statementId,
        filters,
        force_refresh: forceRefresh,
      }),
    });
  }

  function getExportPdfUrl(statementId, filters) {
    const qs = buildQuery({ statement_id: statementId, ...filters });
    return `/api/export/pdf?${qs}`;
  }

  return {
    listStatements,
    uploadPdf,
    uploadSample,
    getDashboard,
    getTransactions,
    updateCategory,
    getInsights,
    getExportPdfUrl,
  };
})();

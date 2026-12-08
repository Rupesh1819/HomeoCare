export default function DashboardLoading() {
  return (
    <div className="page-stack animate-pulse" aria-busy="true" aria-label="Loading page">
      <div
        className="panel"
        style={{
          height: "84px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "20px",
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: "10px", width: "45%" }}>
          <div style={{ height: "18px", width: "60%", borderRadius: "6px", background: "var(--line)" }} />
          <div style={{ height: "12px", width: "90%", borderRadius: "6px", background: "var(--surface-soft)" }} />
        </div>
        <div style={{ height: "38px", width: "140px", borderRadius: "10px", background: "var(--line)" }} />
      </div>

      <div className="metric-grid metric-grid-4">
        {[1, 2, 3, 4].map((idx) => (
          <div
            key={idx}
            className="metric-card"
            style={{ minHeight: "128px", display: "flex", flexDirection: "column", gap: "10px" }}
          >
            <div style={{ width: "36px", height: "36px", borderRadius: "10px", background: "var(--line)" }} />
            <div style={{ height: "12px", width: "55%", borderRadius: "6px", background: "var(--surface-soft)" }} />
            <div style={{ height: "24px", width: "40%", borderRadius: "6px", background: "var(--line)" }} />
          </div>
        ))}
      </div>

      <div className="panel" style={{ minHeight: "320px", padding: "24px", display: "flex", flexDirection: "column", gap: "14px" }}>
        <div style={{ height: "16px", width: "220px", borderRadius: "6px", background: "var(--line)" }} />
        {[1, 2, 3, 4, 5].map((row) => (
          <div
            key={row}
            style={{
              height: "44px",
              width: "100%",
              borderRadius: "8px",
              background: "var(--surface-soft)",
            }}
          />
        ))}
      </div>
    </div>
  );
}

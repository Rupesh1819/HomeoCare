"use client";

import { useState, useTransition } from "react";
import {
  ArrowLeftRight,
  CheckCircle2,
  Download,
  PackageCheck,
  Pencil,
  Pill,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAppStore } from "@/lib/store";
import { downloadCSV } from "@/lib/csv";
import { recordExportAudit } from "@/app/actions/audit";
import { InventoryDrawer } from "@/components/inventory/InventoryDrawer";
import { Panel } from "@/components/ui/Panel";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { Modal } from "@/components/ui/Modal";
import { adjustStock, dispensePrescription } from "@/app/actions/inventory";

type InventoryData = {
  id: string;
  medicine: string;
  potency: string;
  manufacturer: string;
  batch: string;
  stock: number;
  reorderLevel?: number;
  unitCost?: number;
  expiryIso?: string;
  expiry: string;
  status: string;
};

type DispenseQueueItem = {
  id: string;
  prescriptionNo: string;
  date: string;
  patientId: string;
  patientNumber: string;
  patientName: string;
  doctorName: string;
  items: { medicine: string; potency: string; dosage: string }[];
  dispensed: boolean;
  dispensedUnits: number;
};

type StockTxItem = {
  id: string;
  medicineName: string;
  potency: string;
  batchNumber: string;
  type: string;
  quantity: number;
  reference: string;
  notes: string;
  createdAt: string;
};

export function InventoryTable({
  items,
  dispenseQueue = [],
  transactions = [],
}: {
  items: InventoryData[];
  dispenseQueue?: DispenseQueueItem[];
  transactions?: StockTxItem[];
}) {
  const { notify } = useAppStore();
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [activeTab, setActiveTab] = useState<"catalog" | "dispense" | "ledger">(
    "catalog"
  );
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("All stock status");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<InventoryData | null>(null);

  // Stock adjustment modal
  const [adjustItem, setAdjustItem] = useState<InventoryData | null>(null);
  const [adjustType, setAdjustType] = useState<
    "RESTOCK" | "DISPENSE" | "EXPIRED" | "RETURN"
  >("RESTOCK");
  const [adjustQty, setAdjustQty] = useState("10");
  const [adjustRef, setAdjustRef] = useState("");
  const [adjustNotes, setAdjustNotes] = useState("");

  // Dispense prescription modal
  const [dispensingRx, setDispensingRx] = useState<DispenseQueueItem | null>(
    null
  );
  const [dispenseLines, setDispenseLines] = useState<
    { inventoryItemId: string; quantity: string }[]
  >([]);
  const [updateInvoiceCharges, setUpdateInvoiceCharges] = useState(true);

  const visible = items.filter((item) => {
    const matchesQuery = `${item.medicine} ${item.batch} ${item.manufacturer}`
      .toLowerCase()
      .includes(query.toLowerCase());
    const matchesStatus =
      statusFilter === "All stock status" || item.status === statusFilter;
    return matchesQuery && matchesStatus;
  });

  const pendingDispenseCount = dispenseQueue.filter((d) => !d.dispensed).length;

  const isNotExpired = (expiryIso?: string) =>
    !expiryIso || new Date(expiryIso).getTime() > Date.now();

  const openDispenseModal = (rx: DispenseQueueItem) => {
    setDispensingRx(rx);
    const validStock = items.filter((inv) => inv.stock > 0 && isNotExpired(inv.expiryIso));
    const initialLines = rx.items.map((rxItem) => {
      const matchedBatch = validStock.find((inv) =>
        inv.medicine.toLowerCase().includes(rxItem.medicine.toLowerCase())
      );
      return {
        inventoryItemId: matchedBatch?.id || validStock[0]?.id || "",
        quantity: "1",
      };
    });
    setDispenseLines(
      initialLines.length > 0
        ? initialLines
        : [{ inventoryItemId: validStock[0]?.id || "", quantity: "1" }]
    );
  };

  const handleAdjustSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustItem) return;
    const qty = parseInt(adjustQty, 10);
    if (isNaN(qty) || qty <= 0) {
      notify("Enter a valid quantity.");
      return;
    }

    startTransition(async () => {
      try {
        await adjustStock(adjustItem.id, {
          type: adjustType,
          quantity: qty,
          reference: adjustRef,
          notes: adjustNotes,
        });
        notify(`Stock adjusted (${adjustType} ${qty} units) for ${adjustItem.medicine}.`);
        setAdjustItem(null);
        setAdjustRef("");
        setAdjustNotes("");
        router.refresh();
      } catch (err: any) {
        notify(`Stock adjustment failed: ${err?.message || err}`);
      }
    });
  };

  const handleDispenseSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!dispensingRx) return;

    const validLines = dispenseLines
      .filter((l) => l.inventoryItemId && parseInt(l.quantity, 10) > 0)
      .map((l) => ({
        inventoryItemId: l.inventoryItemId,
        quantity: parseInt(l.quantity, 10),
      }));

    if (validLines.length === 0) {
      notify("Select at least one medicine batch and quantity.");
      return;
    }

    startTransition(async () => {
      try {
        const res = await dispensePrescription({
          prescriptionId: dispensingRx.id,
          lines: validLines,
          updateInvoice: updateInvoiceCharges,
        });
        notify(
          `Dispensed ${dispensingRx.prescriptionNo} (${validLines.length} batch${validLines.length > 1 ? "es" : ""})${res.totalDispensedCost ? ` · ₹${res.totalDispensedCost}` : ""}.`
        );
        setDispensingRx(null);
        router.refresh();
      } catch (err: any) {
        notify(`Dispense failed: ${err?.message || err}`);
      }
    });
  };

  return (
    <Panel>
      {/* Tab switcher */}
      <div className="toolbar" style={{ marginBottom: "1rem", flexWrap: "wrap", gap: "0.75rem" }}>
        <div className="tab-group">
          <button
            type="button"
            className={`tab-item ${activeTab === "catalog" ? "tab-item-active" : ""}`}
            onClick={() => setActiveTab("catalog")}
          >
            Stock Catalog ({items.length})
          </button>
          <button
            type="button"
            className={`tab-item ${activeTab === "dispense" ? "tab-item-active" : ""}`}
            onClick={() => setActiveTab("dispense")}
          >
            Dispense Queue ({pendingDispenseCount} pending)
          </button>
          <button
            type="button"
            className={`tab-item ${activeTab === "ledger" ? "tab-item-active" : ""}`}
            onClick={() => setActiveTab("ledger")}
          >
            Stock Ledger ({transactions.length})
          </button>
        </div>
      </div>

      {activeTab === "catalog" && (
        <>
          <div className="table-toolbar">
            <div className="search-field">
              <Search size={17} />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search medicine, batch or manufacturer"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option>All stock status</option>
              <option>In stock</option>
              <option>Low stock</option>
              <option>Expiring</option>
            </select>
            <button
              className="button button-primary"
              onClick={() => {
                setEditingItem(null);
                setDrawerOpen(true);
              }}
            >
              <Plus size={16} /> Add medicine
            </button>
            <button
              className="button button-secondary"
              onClick={() => {
                const csvData = visible.map((item) => ({
                  Medicine: item.medicine,
                  Potency: item.potency,
                  Manufacturer: item.manufacturer,
                  Batch: item.batch,
                  Stock: item.stock,
                  ReorderLevel: item.reorderLevel ?? 10,
                  UnitCost: item.unitCost ?? 0,
                  Expiry: item.expiry,
                  Status: item.status,
                }));
                downloadCSV(csvData, "inventory_export");
                void recordExportAudit({
                  format: "CSV",
                  module: "MedicineBatch",
                  count: visible.length,
                }).catch(() => {});
                notify(`Exported ${visible.length} items to CSV.`);
              }}
            >
              <Download size={16} /> Export
            </button>
          </div>
          <div className="data-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Medicine</th>
                  <th>Manufacturer</th>
                  <th>Batch</th>
                  <th>Quantity</th>
                  <th>Unit Cost</th>
                  <th>Expiry</th>
                  <th>Status</th>
                  <th style={{ textAlign: "right" }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <div className="medicine-cell">
                        <span className="medicine-icon">
                          <Pill size={17} />
                        </span>
                        <span>
                          <strong>{item.medicine}</strong>
                          <small>{item.potency}</small>
                        </span>
                      </div>
                    </td>
                    <td>{item.manufacturer}</td>
                    <td>
                      <code>{item.batch}</code>
                    </td>
                    <td>
                      <strong>{item.stock}</strong> units
                      <small style={{ display: "block", color: "var(--muted)" }}>
                        Reorder ≤ {item.reorderLevel ?? 10}
                      </small>
                    </td>
                    <td>₹{item.unitCost ?? 0}</td>
                    <td>{item.expiry}</td>
                    <td>
                      <StatusBadge status={item.status} />
                    </td>
                    <td style={{ textAlign: "right" }}>
                      <div className="row-actions" style={{ justifyContent: "flex-end", gap: 6 }}>
                        <button
                          className="button button-secondary button-sm"
                          onClick={() => {
                            setAdjustItem(item);
                            setAdjustType("RESTOCK");
                            setAdjustQty("10");
                          }}
                          title="Restock / Dispense / Adjust"
                        >
                          <ArrowLeftRight size={14} /> Adjust
                        </button>
                        <button
                          className="icon-button"
                          onClick={() => {
                            setEditingItem(item);
                            setDrawerOpen(true);
                          }}
                          title="Edit batch"
                        >
                          <Pencil size={15} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {activeTab === "dispense" && (
        <div className="data-table-wrap">
          {dispenseQueue.length === 0 ? (
            <div style={{ padding: "2.5rem", textAlign: "center", color: "var(--muted)" }}>
              No prescriptions in the pharmacy queue yet.
            </div>
          ) : (
            <table className="data-table">
              <thead>
                <tr>
                  <th>Rx No</th>
                  <th>Date</th>
                  <th>Patient</th>
                  <th>Prescribed Remedies</th>
                  <th>Status</th>
                  <th style={{ textAlign: "right" }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {dispenseQueue.map((rx) => (
                  <tr key={rx.id}>
                    <td>
                      <strong>{rx.prescriptionNo}</strong>
                    </td>
                    <td>{rx.date}</td>
                    <td>
                      <Link href={`/patients/${rx.patientNumber}`}>
                        <strong>{rx.patientName}</strong>
                      </Link>
                      <small style={{ display: "block", color: "var(--muted)" }}>
                        {rx.patientNumber} · {rx.doctorName}
                      </small>
                    </td>
                    <td>
                      {rx.items.map((i, idx) => (
                        <div key={idx} style={{ fontSize: "0.85rem" }}>
                          <strong>{i.medicine}</strong> ({i.potency}) — {i.dosage}
                        </div>
                      ))}
                    </td>
                    <td>
                      {rx.dispensed ? (
                        <span className="badge badge-success">
                          <CheckCircle2 size={12} /> Dispensed ({rx.dispensedUnits}u)
                        </span>
                      ) : (
                        <span className="badge badge-amber">Pending Dispense</span>
                      )}
                    </td>
                    <td style={{ textAlign: "right" }}>
                      <button
                        className="button button-primary button-sm"
                        onClick={() => openDispenseModal(rx)}
                        disabled={items.length === 0}
                      >
                        <PackageCheck size={14} />{" "}
                        {rx.dispensed ? "Dispense More" : "Dispense"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {activeTab === "ledger" && (
        <div className="data-table-wrap">
          {transactions.length === 0 ? (
            <div style={{ padding: "2.5rem", textAlign: "center", color: "var(--muted)" }}>
              No stock movements recorded yet.
            </div>
          ) : (
            <table className="data-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Medicine &amp; Batch</th>
                  <th>Type</th>
                  <th>Quantity</th>
                  <th>Reference</th>
                  <th>Notes</th>
                </tr>
              </thead>
              <tbody>
                {transactions.map((tx) => {
                  const isOut = tx.type === "DISPENSE" || tx.type === "EXPIRED";
                  return (
                    <tr key={tx.id}>
                      <td style={{ fontSize: "0.82rem", color: "var(--muted)" }}>
                        {tx.createdAt}
                      </td>
                      <td>
                        <strong>{tx.medicineName}</strong>{" "}
                        {tx.potency && <small>({tx.potency})</small>}
                        <small style={{ display: "block", color: "var(--muted)" }}>
                          Batch: {tx.batchNumber}
                        </small>
                      </td>
                      <td>
                        <span
                          className={`badge ${isOut ? "badge-amber" : "badge-success"}`}
                        >
                          {tx.type}
                        </span>
                      </td>
                      <td>
                        <strong style={{ color: isOut ? "#c2410c" : "#047857" }}>
                          {isOut ? `-${tx.quantity}` : `+${tx.quantity}`}
                        </strong>
                      </td>
                      <td>
                        <code>{tx.reference}</code>
                      </td>
                      <td style={{ fontSize: "0.85rem", color: "var(--muted)" }}>
                        {tx.notes || "—"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      )}

      {drawerOpen && (
        <InventoryDrawer
          item={editingItem}
          onClose={() => {
            setDrawerOpen(false);
            setEditingItem(null);
          }}
        />
      )}

      {adjustItem && (
        <Modal
          title={`Adjust Stock · ${adjustItem.medicine}`}
          onClose={() => setAdjustItem(null)}
        >
          <form className="form-stack" onSubmit={handleAdjustSubmit}>
            <p style={{ margin: 0, fontSize: "0.875rem", color: "var(--muted)" }}>
              Batch: <strong>{adjustItem.batch}</strong> · Current Stock:{" "}
              <strong>{adjustItem.stock} units</strong>
            </p>
            <div className="form-grid">
              <label>
                Movement Type
                <select
                  value={adjustType}
                  onChange={(e) => setAdjustType(e.target.value as any)}
                >
                  <option value="RESTOCK">Restock (+)</option>
                  <option value="DISPENSE">Manual Dispense (-)</option>
                  <option value="EXPIRED">Expired / Damaged (-)</option>
                  <option value="RETURN">Patient Return (+)</option>
                </select>
              </label>
              <label>
                Quantity (Units)
                <input
                  type="number"
                  min="1"
                  value={adjustQty}
                  onChange={(e) => setAdjustQty(e.target.value)}
                  required
                />
              </label>
            </div>
            <label>
              Reference (PO # / Rx #)
              <input
                value={adjustRef}
                onChange={(e) => setAdjustRef(e.target.value)}
                placeholder="e.g. PO-2026-114"
              />
            </label>
            <label>
              Notes
              <input
                value={adjustNotes}
                onChange={(e) => setAdjustNotes(e.target.value)}
                placeholder="Reason for stock adjustment"
              />
            </label>
            <div className="modal-actions">
              <button
                type="button"
                className="button button-secondary"
                onClick={() => setAdjustItem(null)}
                disabled={isPending}
              >
                Cancel
              </button>
              <button type="submit" className="button button-primary" disabled={isPending}>
                {isPending ? "Saving..." : "Apply Stock Change"}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {dispensingRx && (
        <Modal
          title={`Dispense ${dispensingRx.prescriptionNo}`}
          onClose={() => setDispensingRx(null)}
        >
          <form className="form-stack" onSubmit={handleDispenseSubmit}>
            <div style={{ padding: "10px 12px", borderRadius: 8, background: "var(--surface-soft)", fontSize: "0.85rem" }}>
              <strong>Patient:</strong> {dispensingRx.patientName} ({dispensingRx.patientNumber})
              <div style={{ marginTop: 4, color: "var(--muted)" }}>
                <strong>Prescribed:</strong>{" "}
                {dispensingRx.items
                  .map((i) => `${i.medicine} ${i.potency} (${i.dosage})`)
                  .join(" · ")}
              </div>
            </div>

            {dispenseLines.map((line, idx) => (
              <div
                key={idx}
                style={{
                  display: "grid",
                  gridTemplateColumns: "1fr 90px auto",
                  gap: "8px",
                  alignItems: "end",
                }}
              >
                <label>
                  Medicine Batch
                  <select
                    value={line.inventoryItemId}
                    onChange={(e) =>
                      setDispenseLines((prev) =>
                        prev.map((l, i) =>
                          i === idx ? { ...l, inventoryItemId: e.target.value } : l
                        )
                      )
                    }
                    required
                  >
                    <option value="">-- Select batch --</option>
                    {items
                      .filter((i) => i.stock > 0)
                      .map((inv) => {
                        const expired = !isNotExpired(inv.expiryIso);
                        return (
                          <option key={inv.id} value={inv.id} disabled={expired}>
                            {inv.medicine} {inv.potency} ({inv.batch}) · {inv.stock} left ·{" "}
                            {expired ? `EXPIRED (${inv.expiry})` : `₹${inv.unitCost ?? 0}`}
                          </option>
                        );
                      })}
                  </select>
                </label>
                <label>
                  Qty
                  <input
                    type="number"
                    min="1"
                    value={line.quantity}
                    onChange={(e) =>
                      setDispenseLines((prev) =>
                        prev.map((l, i) =>
                          i === idx ? { ...l, quantity: e.target.value } : l
                        )
                      )
                    }
                    required
                  />
                </label>
                <button
                  type="button"
                  className="icon-button"
                  onClick={() =>
                    setDispenseLines((prev) => prev.filter((_, i) => i !== idx))
                  }
                  disabled={dispenseLines.length === 1}
                  title="Remove row"
                >
                  <Trash2 size={15} />
                </button>
              </div>
            ))}

            <button
              type="button"
              className="button button-secondary button-sm"
              style={{ alignSelf: "flex-start" }}
              onClick={() =>
                setDispenseLines((prev) => [
                  ...prev,
                  {
                    inventoryItemId:
                      items.find((i) => i.stock > 0 && isNotExpired(i.expiryIso))?.id || "",
                    quantity: "1",
                  },
                ])
              }
            >
              <Plus size={14} /> Add another batch
            </button>

            <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer", fontSize: "0.875rem" }}>
              <input
                type="checkbox"
                checked={updateInvoiceCharges}
                onChange={(e) => setUpdateInvoiceCharges(e.target.checked)}
              />
              Update patient&apos;s open invoice medicine charges from actual batch cost
            </label>

            <div className="modal-actions">
              <button
                type="button"
                className="button button-secondary"
                onClick={() => setDispensingRx(null)}
                disabled={isPending}
              >
                Cancel
              </button>
              <button type="submit" className="button button-primary" disabled={isPending}>
                {isPending ? "Dispensing..." : "Confirm Dispense"}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </Panel>
  );
}

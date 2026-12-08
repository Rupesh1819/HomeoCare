"use client";

import { useState, useTransition } from "react";
import {
  Download,
  Printer,
  Search,
  Plus,
  CheckCircle2,
  CreditCard,
  X,
  Loader2,
  IndianRupee,
  Trash2,
  RotateCcw,
  ReceiptText,
} from "lucide-react";
import { useAppStore } from "@/lib/store";
import { Panel } from "@/components/ui/Panel";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { downloadInvoicePDF, printInvoicePDF } from "@/lib/pdf";
import { downloadCSV } from "@/lib/csv";
import { recordExportAudit } from "@/app/actions/audit";
import {
  createInvoice,
  recordPayment,
  refundInvoice,
  deleteInvoice,
} from "@/app/actions/billing";
import { useRouter } from "next/navigation";

type PaymentItem = {
  id: string;
  amount: number;
  method: string;
  reference: string;
  receivedAt: string;
};

type InvoiceData = {
  id: string;
  dbId: string;
  patientId: string;
  patientNumber: string;
  patient: string;
  date: string;
  dueAt?: string;
  consultationFee: number;
  medicineCharges: number;
  labCharges: number;
  additionalCharges: number;
  discount: number;
  tax: number;
  totalAmountNum: number;
  paidAmount: number;
  balanceDue: number;
  amount: string;
  method: string;
  status: string;
  rawStatus: string;
  payments: PaymentItem[];
};

type SimplePatient = {
  id: string;
  dbId: string;
  name: string;
  mobile: string;
};

type ClinicBillingSettings = {
  name?: string;
  branchName?: string;
  gstin?: string;
  logoUrl?: string;
};

export function InvoiceTable({
  invoices,
  patients = [],
  clinicSettings,
}: {
  invoices: InvoiceData[];
  patients?: SimplePatient[];
  clinicSettings?: ClinicBillingSettings;
}) {
  const { notify } = useAppStore();
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");

  // Create Invoice Modal State
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [selectedPatientId, setSelectedPatientId] = useState("");
  const [consultationFee, setConsultationFee] = useState("500");
  const [medicineCharges, setMedicineCharges] = useState("0");
  const [labCharges, setLabCharges] = useState("0");
  const [additionalCharges, setAdditionalCharges] = useState("0");
  const [discount, setDiscount] = useState("0");
  const [tax, setTax] = useState("0");
  const [dueAt, setDueAt] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("CASH");
  const [invoiceStatus, setInvoiceStatus] = useState<"PAID" | "PARTIAL" | "PENDING">("PENDING");
  const [initialPaymentAmount, setInitialPaymentAmount] = useState("");
  const [paymentReference, setPaymentReference] = useState("");

  // Record Payment Modal State
  const [paymentInvoice, setPaymentInvoice] = useState<InvoiceData | null>(null);
  const [collectAmount, setCollectAmount] = useState("");
  const [selectedMethod, setSelectedMethod] = useState<
    "CASH" | "UPI" | "CREDIT_CARD" | "DEBIT_CARD" | "NET_BANKING"
  >("CASH");
  const [collectReference, setCollectReference] = useState("");

  // Payment History & Refund Modal
  const [historyInvoice, setHistoryInvoice] = useState<InvoiceData | null>(null);
  const [refundingDbId, setRefundingDbId] = useState<string | null>(null);
  const [refundReason, setRefundReason] = useState("");

  // Delete State
  const [deletingDbId, setDeletingDbId] = useState<string | null>(null);

  const computedTotal = Math.max(
    0,
    (parseFloat(consultationFee) || 0) +
      (parseFloat(medicineCharges) || 0) +
      (parseFloat(labCharges) || 0) +
      (parseFloat(additionalCharges) || 0) -
      (parseFloat(discount) || 0) +
      (parseFloat(tax) || 0)
  );

  const filteredInvoices = invoices.filter((inv) => {
    const matchesSearch =
      inv.id.toLowerCase().includes(searchQuery.toLowerCase()) ||
      inv.patient.toLowerCase().includes(searchQuery.toLowerCase()) ||
      inv.patientNumber.toLowerCase().includes(searchQuery.toLowerCase());

    const matchesStatus =
      statusFilter === "ALL" || inv.rawStatus === statusFilter;

    return matchesSearch && matchesStatus;
  });

  const handleCreateInvoiceSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPatientId) {
      notify("Please select a patient.");
      return;
    }

    startTransition(async () => {
      try {
        await createInvoice({
          patientId: selectedPatientId,
          consultationFee: parseFloat(consultationFee) || 0,
          medicineCharges: parseFloat(medicineCharges) || 0,
          labCharges: parseFloat(labCharges) || 0,
          additionalCharges: parseFloat(additionalCharges) || 0,
          discount: parseFloat(discount) || 0,
          tax: parseFloat(tax) || 0,
          dueAt: dueAt || undefined,
          initialPaymentAmount:
            invoiceStatus === "PARTIAL"
              ? parseFloat(initialPaymentAmount) || 0
              : undefined,
          paymentMethod: paymentMethod as any,
          paymentReference: paymentReference || undefined,
          status: invoiceStatus,
        });
        notify("Invoice created successfully!");
        setIsCreateOpen(false);
        setInitialPaymentAmount("");
        setPaymentReference("");
        router.refresh();
      } catch (err: any) {
        notify(`Error: ${err.message || err}`);
      }
    });
  };

  const handleRecordPaymentSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!paymentInvoice) return;

    const amt = parseFloat(collectAmount);
    if (isNaN(amt) || amt <= 0) {
      notify("Please enter a valid payment amount.");
      return;
    }

    startTransition(async () => {
      try {
        await recordPayment(
          paymentInvoice.dbId,
          selectedMethod,
          amt,
          collectReference || undefined
        );
        notify(`Payment of ₹${amt.toLocaleString("en-IN")} recorded!`);
        setPaymentInvoice(null);
        setCollectReference("");
        router.refresh();
      } catch (err: any) {
        notify(`Payment failed: ${err.message || err}`);
      }
    });
  };

  const handleRefundSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!refundingDbId) return;
    startTransition(async () => {
      try {
        await refundInvoice(refundingDbId, refundReason);
        notify("Invoice marked as Refunded.");
        setRefundingDbId(null);
        setRefundReason("");
        router.refresh();
      } catch (err: any) {
        notify(`Refund failed: ${err.message || err}`);
      }
    });
  };

  const handleDelete = (dbId: string) => {
    startTransition(async () => {
      try {
        await deleteInvoice(dbId);
        notify("Invoice deleted.");
        setDeletingDbId(null);
        router.refresh();
      } catch (err: any) {
        notify(`Delete failed: ${err.message || err}`);
      }
    });
  };

  return (
    <>
      <Panel>
        <div className="panel-heading" style={{ flexWrap: "wrap", gap: "1rem" }}>
          <div>
            <span className="panel-kicker">INVOICES &amp; BILLING</span>
            <h3>Transactions &amp; Receipts ({filteredInvoices.length})</h3>
          </div>

          <div style={{ display: "flex", gap: "0.75rem", flexWrap: "wrap", alignItems: "center" }}>
            <button className="button button-primary" onClick={() => setIsCreateOpen(true)}>
              <Plus size={16} /> Create Invoice
            </button>
            <button
              className="button button-secondary"
              onClick={() => {
                const csvData = filteredInvoices.map((inv) => ({
                  InvoiceID: inv.id,
                  Patient: inv.patient,
                  PatientID: inv.patientNumber,
                  Date: inv.date,
                  ConsultationFee: inv.consultationFee,
                  MedicineCharges: inv.medicineCharges,
                  LabCharges: inv.labCharges,
                  AdditionalCharges: inv.additionalCharges,
                  Discount: inv.discount,
                  Tax: inv.tax,
                  Total: inv.totalAmountNum,
                  Paid: inv.paidAmount,
                  BalanceDue: inv.balanceDue,
                  Method: inv.method,
                  Status: inv.status,
                }));
                downloadCSV(csvData, "invoices_export");
                void recordExportAudit({
                  format: "CSV",
                  module: "Invoice",
                  count: filteredInvoices.length,
                }).catch(() => {});
                notify(`Exported ${filteredInvoices.length} invoices to CSV.`);
              }}
            >
              <Download size={16} /> Export
            </button>
          </div>
        </div>

        {/* Filters */}
        <div className="toolbar" style={{ marginTop: "1rem", flexWrap: "wrap", gap: "1rem" }}>
          <div className="tab-group" style={{ overflowX: "auto" }}>
            {["ALL", "PENDING", "PARTIAL", "PAID", "OVERDUE", "REFUNDED"].map((st) => (
              <button
                key={st}
                type="button"
                className={`tab-item ${statusFilter === st ? "tab-item-active" : ""}`}
                onClick={() => setStatusFilter(st)}
              >
                {st === "ALL" ? "All Invoices" : st[0] + st.slice(1).toLowerCase()}
              </button>
            ))}
          </div>

          <div className="input-with-icon" style={{ minWidth: 260, flex: 1 }}>
            <Search size={16} />
            <input
              type="text"
              placeholder="Search by patient, mobile or invoice number..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
        </div>

        {filteredInvoices.length === 0 ? (
          <div style={{ padding: "3rem", textAlign: "center", color: "var(--text-muted)" }}>
            <CreditCard size={36} style={{ opacity: 0.3, marginBottom: 12 }} />
            <p style={{ fontWeight: 600, color: "var(--text-main)" }}>No Invoices Found</p>
            <p style={{ fontSize: "0.875rem" }}>
              {searchQuery ? "No invoice matches your search filter." : "Click 'Create Invoice' to generate a bill for a patient."}
            </p>
          </div>
        ) : (
          <div className="data-table-wrap" style={{ marginTop: "1rem" }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Invoice</th>
                  <th>Patient</th>
                  <th>Date</th>
                  <th>Fee Breakdown</th>
                  <th>Total / Balance</th>
                  <th>Payment</th>
                  <th>Status</th>
                  <th style={{ textAlign: "right" }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredInvoices.map((inv) => (
                  <tr key={inv.dbId}>
                    <td>
                      <strong style={{ color: "var(--text-main)" }}>{inv.id}</strong>
                      {inv.dueAt && (
                        <small style={{ display: "block", color: "var(--text-muted)" }}>
                          Due: {inv.dueAt}
                        </small>
                      )}
                    </td>
                    <td>
                      <div style={{ fontWeight: 600, color: "var(--text-main)" }}>{inv.patient}</div>
                      <small style={{ color: "var(--text-muted)" }}>ID: {inv.patientNumber}</small>
                    </td>
                    <td style={{ fontSize: "0.85rem", color: "var(--text-muted)" }}>{inv.date}</td>
                    <td style={{ fontSize: "0.8rem", color: "var(--text-muted)" }}>
                      <div>Doc: ₹{inv.consultationFee} | Med: ₹{inv.medicineCharges}</div>
                      {(inv.labCharges > 0 || inv.additionalCharges > 0) && (
                        <div style={{ color: "#0284c7" }}>
                          {inv.labCharges > 0 ? `Lab: ₹${inv.labCharges}` : ""}
                          {inv.labCharges > 0 && inv.additionalCharges > 0 ? " | " : ""}
                          {inv.additionalCharges > 0 ? `Add: ₹${inv.additionalCharges}` : ""}
                        </div>
                      )}
                      {(inv.discount > 0 || inv.tax > 0) && (
                        <div>
                          {inv.discount > 0 ? `Disc: -₹${inv.discount}` : ""}
                          {inv.discount > 0 && inv.tax > 0 ? " | " : ""}
                          {inv.tax > 0 ? `Tax: +₹${inv.tax}` : ""}
                        </div>
                      )}
                    </td>
                    <td>
                      <strong style={{ color: "var(--color-primary-600)", fontSize: "0.95rem" }}>
                        {inv.amount}
                      </strong>
                      {inv.balanceDue > 0 && inv.rawStatus !== "REFUNDED" && (
                        <small style={{ display: "block", color: "#c2410c", fontWeight: 600 }}>
                          Due: ₹{inv.balanceDue.toLocaleString("en-IN")}
                        </small>
                      )}
                    </td>
                    <td>
                      <button
                        type="button"
                        className="badge badge-neutral"
                        style={{ fontSize: "0.75rem", border: "none", cursor: "pointer" }}
                        onClick={() => setHistoryInvoice(inv)}
                        title="View payment ledger"
                      >
                        {inv.method} ({inv.payments.length})
                      </button>
                    </td>
                    <td>
                      <StatusBadge status={inv.status} />
                    </td>
                    <td style={{ textAlign: "right" }}>
                      <div className="row-actions" style={{ justifyContent: "flex-end", gap: 6 }}>
                        {inv.balanceDue > 0 && inv.rawStatus !== "REFUNDED" && (
                          <button
                            className="button button-success button-sm"
                            onClick={() => {
                              setPaymentInvoice(inv);
                              setCollectAmount(String(inv.balanceDue));
                              setSelectedMethod("CASH");
                              setCollectReference("");
                            }}
                            title="Collect full or partial payment"
                          >
                            <CheckCircle2 size={13} /> Collect
                          </button>
                        )}
                        <button
                          className="icon-button"
                          onClick={() => setHistoryInvoice(inv)}
                          title="Payment Ledger"
                        >
                          <ReceiptText size={15} />
                        </button>
                        <button
                          className="icon-button"
                          onClick={() => {
                            downloadInvoicePDF({
                              invoiceNumber: inv.id,
                              clinicName: clinicSettings?.name || "",
                              branchName: clinicSettings?.branchName || "",
                              logoUrl: clinicSettings?.logoUrl || "/logo.png",
                              patientName: inv.patient,
                              date: inv.date,
                              consultationFee: inv.consultationFee,
                              medicineCharges: inv.medicineCharges,
                              labCharges: inv.labCharges,
                              additionalCharges: inv.additionalCharges,
                              discount: inv.discount,
                              tax: inv.tax,
                              paidAmount: inv.paidAmount,
                              balanceDue: inv.balanceDue,
                              amount: inv.amount,
                              method: inv.method,
                              status: inv.status,
                              gstin: clinicSettings?.gstin || "",
                            });
                            void recordExportAudit({
                              format: "PDF",
                              module: "Invoice",
                              entityId: inv.dbId,
                            }).catch(() => {});
                            notify("Invoice PDF downloaded!");
                          }}
                          title="Download PDF Invoice"
                        >
                          <Download size={15} />
                        </button>
                        <button
                          className="icon-button"
                          onClick={() => {
                            printInvoicePDF({
                              invoiceNumber: inv.id,
                              clinicName: clinicSettings?.name || "",
                              branchName: clinicSettings?.branchName || "",
                              logoUrl: clinicSettings?.logoUrl || "/logo.png",
                              patientName: inv.patient,
                              date: inv.date,
                              consultationFee: inv.consultationFee,
                              medicineCharges: inv.medicineCharges,
                              labCharges: inv.labCharges,
                              additionalCharges: inv.additionalCharges,
                              discount: inv.discount,
                              tax: inv.tax,
                              paidAmount: inv.paidAmount,
                              balanceDue: inv.balanceDue,
                              amount: inv.amount,
                              method: inv.method,
                              status: inv.status,
                              gstin: clinicSettings?.gstin || "",
                            });
                            void recordExportAudit({
                              format: "PRINT",
                              module: "Invoice",
                              entityId: inv.dbId,
                            }).catch(() => {});
                            notify("Preparing Invoice Print...");
                          }}
                          title="Print Invoice"
                        >
                          <Printer size={15} />
                        </button>
                        {inv.rawStatus !== "REFUNDED" && inv.paidAmount > 0 && (
                          <button
                            className="icon-button"
                            onClick={() => setRefundingDbId(inv.dbId)}
                            title="Issue Refund"
                          >
                            <RotateCcw size={15} />
                          </button>
                        )}
                        <button
                          className="icon-button"
                          style={{ color: "var(--red-600)" }}
                          onClick={() => setDeletingDbId(inv.dbId)}
                          title="Delete Invoice"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      {/* Create Invoice Modal */}
      {isCreateOpen && (
        <div className="modal-backdrop">
          <div className="modal-content" style={{ maxWidth: 540 }}>
            <div className="modal-header">
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <IndianRupee size={22} className="text-primary" />
                <h3>Create New Invoice</h3>
              </div>
              <button className="icon-button" onClick={() => setIsCreateOpen(false)}>
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleCreateInvoiceSubmit}>
              <div className="modal-body" style={{ display: "flex", flexDirection: "column", gap: "0.9rem" }}>
                <div>
                  <label className="field-label">Select Patient *</label>
                  <select
                    value={selectedPatientId}
                    onChange={(e) => setSelectedPatientId(e.target.value)}
                    required
                  >
                    <option value="">-- Choose Patient --</option>
                    {patients.map((p) => (
                      <option key={p.dbId} value={p.dbId}>
                        {p.name} ({p.id} · {p.mobile})
                      </option>
                    ))}
                  </select>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.85rem" }}>
                  <div>
                    <label className="field-label">Consultation Fee (₹)</label>
                    <input
                      type="number"
                      value={consultationFee}
                      onChange={(e) => setConsultationFee(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="field-label">Medicine Charges (₹)</label>
                    <input
                      type="number"
                      value={medicineCharges}
                      onChange={(e) => setMedicineCharges(e.target.value)}
                    />
                  </div>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.85rem" }}>
                  <div>
                    <label className="field-label">Lab Charges (₹)</label>
                    <input
                      type="number"
                      value={labCharges}
                      onChange={(e) => setLabCharges(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="field-label">Additional / Procedure (₹)</label>
                    <input
                      type="number"
                      value={additionalCharges}
                      onChange={(e) => setAdditionalCharges(e.target.value)}
                    />
                  </div>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "0.85rem" }}>
                  <div>
                    <label className="field-label">Discount (₹)</label>
                    <input
                      type="number"
                      value={discount}
                      onChange={(e) => setDiscount(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="field-label">Tax / GST (₹)</label>
                    <input
                      type="number"
                      value={tax}
                      onChange={(e) => setTax(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="field-label">Due Date</label>
                    <input
                      type="date"
                      value={dueAt}
                      onChange={(e) => setDueAt(e.target.value)}
                    />
                  </div>
                </div>

                <div style={{ padding: "0.65rem 0.9rem", borderRadius: 8, background: "var(--surface-soft)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span style={{ fontWeight: 600 }}>Net Payable Total</span>
                  <strong style={{ fontSize: "1.15rem", color: "var(--color-primary-600)" }}>
                    ₹{computedTotal.toLocaleString("en-IN")}
                  </strong>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.85rem" }}>
                  <div>
                    <label className="field-label">Payment Status</label>
                    <select
                      value={invoiceStatus}
                      onChange={(e) => setInvoiceStatus(e.target.value as any)}
                    >
                      <option value="PENDING">Pending (Pay Later)</option>
                      <option value="PARTIAL">Partial / Advance Paid</option>
                      <option value="PAID">Paid in Full</option>
                    </select>
                  </div>
                  <div>
                    <label className="field-label">Payment Method</label>
                    <select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)}>
                      <option value="CASH">Cash</option>
                      <option value="UPI">UPI / GPay / PhonePe</option>
                      <option value="CREDIT_CARD">Credit Card</option>
                      <option value="DEBIT_CARD">Debit Card</option>
                      <option value="NET_BANKING">Net Banking</option>
                    </select>
                  </div>
                </div>

                {invoiceStatus !== "PENDING" && (
                  <div style={{ display: "grid", gridTemplateColumns: invoiceStatus === "PARTIAL" ? "1fr 1fr" : "1fr", gap: "0.85rem" }}>
                    {invoiceStatus === "PARTIAL" && (
                      <div>
                        <label className="field-label">Advance Amount Received (₹)</label>
                        <input
                          type="number"
                          step="0.01"
                          value={initialPaymentAmount}
                          onChange={(e) => setInitialPaymentAmount(e.target.value)}
                          placeholder="e.g. 500"
                          required
                        />
                      </div>
                    )}
                    <div>
                      <label className="field-label">Transaction Reference / UTR (Optional)</label>
                      <input
                        value={paymentReference}
                        onChange={(e) => setPaymentReference(e.target.value)}
                        placeholder="e.g. UPI-41928371"
                      />
                    </div>
                  </div>
                )}
              </div>

              <div className="modal-footer" style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
                <button
                  type="button"
                  className="button button-secondary"
                  onClick={() => setIsCreateOpen(false)}
                  disabled={isPending}
                >
                  Cancel
                </button>
                <button type="submit" className="button button-primary" disabled={isPending}>
                  {isPending ? <Loader2 size={16} className="spin-icon" /> : "Generate Invoice"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Collect Full or Partial Payment Modal */}
      {paymentInvoice && (
        <div className="modal-backdrop">
          <div className="modal-content" style={{ maxWidth: 440 }}>
            <div className="modal-header">
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <CheckCircle2 size={22} style={{ color: "#10b981" }} />
                <div>
                  <h3 style={{ margin: 0 }}>Collect Payment</h3>
                  <small style={{ color: "var(--text-muted)" }}>
                    Invoice {paymentInvoice.id} · {paymentInvoice.patient}
                  </small>
                </div>
              </div>
              <button className="icon-button" onClick={() => setPaymentInvoice(null)}>
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleRecordPaymentSubmit}>
              <div className="modal-body" style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
                <div style={{ background: "var(--surface-soft)", padding: "0.9rem", borderRadius: 8, display: "grid", gridTemplateColumns: "1fr 1fr 1fr", textAlign: "center" }}>
                  <div>
                    <small style={{ color: "var(--text-muted)", display: "block" }}>Total</small>
                    <strong>₹{paymentInvoice.totalAmountNum}</strong>
                  </div>
                  <div>
                    <small style={{ color: "var(--text-muted)", display: "block" }}>Paid</small>
                    <strong>₹{paymentInvoice.paidAmount}</strong>
                  </div>
                  <div>
                    <small style={{ color: "var(--text-muted)", display: "block" }}>Balance Due</small>
                    <strong style={{ color: "#10b981" }}>₹{paymentInvoice.balanceDue}</strong>
                  </div>
                </div>

                <div>
                  <label className="field-label">Amount to Collect (₹) — Partial or Full</label>
                  <input
                    type="number"
                    step="0.01"
                    max={paymentInvoice.balanceDue}
                    value={collectAmount}
                    onChange={(e) => setCollectAmount(e.target.value)}
                    required
                  />
                </div>

                <div>
                  <label className="field-label">Payment Mode</label>
                  <select value={selectedMethod} onChange={(e) => setSelectedMethod(e.target.value as any)}>
                    <option value="CASH">Cash</option>
                    <option value="UPI">UPI / GPay / PhonePe</option>
                    <option value="CREDIT_CARD">Credit Card</option>
                    <option value="DEBIT_CARD">Debit Card</option>
                    <option value="NET_BANKING">Net Banking</option>
                  </select>
                </div>

                <div>
                  <label className="field-label">Reference / UTR (Optional)</label>
                  <input
                    value={collectReference}
                    onChange={(e) => setCollectReference(e.target.value)}
                    placeholder="e.g. UPI Ref / Receipt #"
                  />
                </div>
              </div>

              <div className="modal-footer" style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
                <button
                  type="button"
                  className="button button-secondary"
                  onClick={() => setPaymentInvoice(null)}
                  disabled={isPending}
                >
                  Cancel
                </button>
                <button type="submit" className="button button-success" disabled={isPending}>
                  {isPending ? <Loader2 size={16} className="spin-icon" /> : "Record Payment"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Payment Ledger Modal */}
      {historyInvoice && (
        <div className="modal-backdrop">
          <div className="modal-content" style={{ maxWidth: 500 }}>
            <div className="modal-header">
              <div>
                <h3 style={{ margin: 0 }}>Payment Ledger · {historyInvoice.id}</h3>
                <small style={{ color: "var(--text-muted)" }}>
                  {historyInvoice.patient} · Total {historyInvoice.amount} · Paid ₹{historyInvoice.paidAmount}
                </small>
              </div>
              <button className="icon-button" onClick={() => setHistoryInvoice(null)}>
                <X size={18} />
              </button>
            </div>
            <div className="modal-body">
              {historyInvoice.payments.length === 0 ? (
                <p style={{ color: "var(--muted)", textAlign: "center", padding: "1rem 0" }}>
                  No payments recorded on this invoice yet.
                </p>
              ) : (
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Method</th>
                      <th>Reference</th>
                      <th style={{ textAlign: "right" }}>Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {historyInvoice.payments.map((p) => (
                      <tr key={p.id}>
                        <td>{p.receivedAt}</td>
                        <td><span className="badge badge-neutral">{p.method}</span></td>
                        <td>{p.reference || "—"}</td>
                        <td style={{ textAlign: "right" }}><strong>₹{p.amount}</strong></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
            <div className="modal-footer" style={{ display: "flex", justifyContent: "flex-end" }}>
              <button className="button button-secondary" onClick={() => setHistoryInvoice(null)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Refund Confirmation Modal */}
      {refundingDbId && (
        <div className="modal-backdrop">
          <div className="modal-content" style={{ maxWidth: 400 }}>
            <div className="modal-header">
              <h3>Issue Invoice Refund</h3>
              <button className="icon-button" onClick={() => setRefundingDbId(null)}>
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleRefundSubmit}>
              <div className="modal-body" style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
                <p style={{ margin: 0 }}>Mark this invoice as refunded in billing &amp; audit logs?</p>
                <label className="field-label">
                  Refund Reason
                  <input
                    value={refundReason}
                    onChange={(e) => setRefundReason(e.target.value)}
                    placeholder="e.g. Cancelled lab test / billing adjustment"
                    required
                  />
                </label>
              </div>
              <div className="modal-footer" style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
                <button type="button" className="button button-secondary" onClick={() => setRefundingDbId(null)} disabled={isPending}>
                  Cancel
                </button>
                <button type="submit" className="button button-danger" disabled={isPending}>
                  {isPending ? "Refunding..." : "Confirm Refund"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deletingDbId && (
        <div className="modal-backdrop">
          <div className="modal-content" style={{ maxWidth: 380 }}>
            <div className="modal-header">
              <h3>Delete Invoice</h3>
              <button className="icon-button" onClick={() => setDeletingDbId(null)}>
                <X size={18} />
              </button>
            </div>
            <div className="modal-body">
              <p>Are you sure you want to delete this invoice? This will remove all associated payment logs.</p>
            </div>
            <div className="modal-footer" style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
              <button className="button button-secondary" onClick={() => setDeletingDbId(null)} disabled={isPending}>
                Cancel
              </button>
              <button className="button button-danger" onClick={() => handleDelete(deletingDbId)} disabled={isPending}>
                {isPending ? "Deleting..." : "Delete Invoice"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

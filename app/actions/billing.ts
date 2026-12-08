"use server";

import { prisma } from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { logAudit } from "@/lib/audit";
import { PaymentMethod } from "@prisma/client";
import { requirePermission } from "@/lib/permissions";
import { getPrimaryBranch, getPrimaryClinic } from "@/lib/clinic";

function mapInvoiceStatusLabel(status: string): string {
  switch (status) {
    case "PAID":
      return "Paid";
    case "PARTIAL":
      return "Partial";
    case "OVERDUE":
      return "Overdue";
    case "REFUNDED":
      return "Refunded";
    default:
      return "Pending";
  }
}

export async function getInvoices(query?: string) {
  await requirePermission("billing:read");
  const where: any = {};

  if (query && query.trim()) {
    const q = query.trim();
    where.OR = [
      { invoiceNumber: { contains: q, mode: "insensitive" } },
      { patient: { firstName: { contains: q, mode: "insensitive" } } },
      { patient: { lastName: { contains: q, mode: "insensitive" } } },
      { patient: { patientNumber: { contains: q, mode: "insensitive" } } },
      { patient: { mobile: { contains: q, mode: "insensitive" } } },
    ];
  }

  const invoices = await prisma.invoice.findMany({
    where,
    include: {
      patient: true,
      payments: { orderBy: { receivedAt: "desc" } },
    },
    orderBy: { createdAt: "desc" },
    take: 150,
  });

  const result = invoices.map((inv: any) => {
    const total = Number(inv.total);
    const paidAmount = (inv.payments || []).reduce(
      (sum: number, p: any) => sum + Number(p.amount),
      0
    );
    const balanceDue = Math.max(0, Number((total - paidAmount).toFixed(2)));

    return {
      id: inv.invoiceNumber,
      dbId: inv.id,
      patientId: inv.patient.id,
      patientNumber: inv.patient.patientNumber,
      patient: `${inv.patient.firstName} ${inv.patient.lastName}`,
      date: inv.createdAt.toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      }),
      dueAt: inv.dueAt
        ? inv.dueAt.toLocaleDateString("en-IN", {
            day: "2-digit",
            month: "short",
            year: "numeric",
          })
        : "",
      consultationFee: Number(inv.consultationFee),
      medicineCharges: Number(inv.medicineCharges),
      labCharges: Number(inv.labCharges || 0),
      additionalCharges: Number(inv.additionalCharges || 0),
      discount: Number(inv.discount || 0),
      tax: Number(inv.tax || 0),
      totalAmountNum: total,
      paidAmount,
      balanceDue,
      amount: `₹${total.toLocaleString("en-IN")}`,
      method: inv.payments.length > 0 ? inv.payments[0].method : "CASH",
      status: mapInvoiceStatusLabel(inv.status),
      rawStatus: inv.status,
      payments: (inv.payments || []).map((p: any) => ({
        id: p.id,
        amount: Number(p.amount),
        method: p.method,
        reference: p.reference || "",
        receivedAt: p.receivedAt.toLocaleDateString("en-IN", {
          day: "2-digit",
          month: "short",
          year: "numeric",
          hour: "2-digit",
          minute: "2-digit",
        }),
      })),
    };
  });

  await logAudit("INVOICE_LIST_VIEWED", "Invoice", undefined, {
    count: result.length,
    filtered: Boolean(query && query.trim()),
  });

  return result;
}

export async function getBillingStats() {
  await requirePermission("billing:read");
  const now = new Date();
  const startOfDay = new Date(now);
  startOfDay.setHours(0, 0, 0, 0);
  const endOfDay = new Date(now);
  endOfDay.setHours(23, 59, 59, 999);
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

  const [
    todayPayments,
    monthInvoices,
    pendingOrPartialInvoices,
    overdueInvoices,
  ] = await Promise.all([
    prisma.payment.findMany({
      where: {
        receivedAt: { gte: startOfDay, lte: endOfDay },
        invoice: { status: { not: "REFUNDED" } },
      },
    }),
    prisma.invoice.findMany({
      where: {
        createdAt: { gte: startOfMonth },
        status: { not: "REFUNDED" },
      },
    }),
    prisma.invoice.findMany({
      where: { status: { in: ["PENDING", "PARTIAL"] } },
      include: { payments: true },
    }),
    prisma.invoice.findMany({
      where: { status: "OVERDUE" },
      include: { payments: true },
    }),
  ]);

  const todayRevenue = todayPayments.reduce(
    (sum, p) => sum + Number(p.amount),
    0
  );
  const monthRevenue = monthInvoices.reduce(
    (sum, inv) => sum + Number(inv.total),
    0
  );
  const pendingTotal = pendingOrPartialInvoices.reduce((sum, inv) => {
    const paid = inv.payments.reduce((s, p) => s + Number(p.amount), 0);
    return sum + Math.max(0, Number(inv.total) - paid);
  }, 0);
  const overdueTotal = overdueInvoices.reduce((sum, inv) => {
    const paid = inv.payments.reduce((s, p) => s + Number(p.amount), 0);
    return sum + Math.max(0, Number(inv.total) - paid);
  }, 0);

  const formatCurrency = (amount: number) => {
    if (amount >= 100000) return `₹${(amount / 100000).toFixed(2)}L`;
    if (amount >= 1000) return `₹${(amount / 1000).toFixed(1)}K`;
    return `₹${amount.toLocaleString("en-IN")}`;
  };

  return {
    todayRevenue: formatCurrency(todayRevenue),
    monthRevenue: formatCurrency(monthRevenue),
    pendingTotal: formatCurrency(pendingTotal),
    pendingCount: pendingOrPartialInvoices.length,
    overdueTotal: formatCurrency(overdueTotal),
    overdueCount: overdueInvoices.length,
  };
}

export async function createInvoice(data: {
  patientId?: string;
  patientName?: string;
  consultationFee: number;
  medicineCharges: number;
  labCharges?: number;
  additionalCharges?: number;
  discount?: number;
  tax?: number;
  dueAt?: string;
  initialPaymentAmount?: number;
  paymentMethod?: PaymentMethod;
  paymentReference?: string;
  status?: "PAID" | "PARTIAL" | "PENDING";
}) {
  const currentUser = await requirePermission("billing:write");
  const clinic = await getPrimaryClinic(prisma, currentUser.clinicId);
  if (!clinic) throw new Error("No clinic found.");
  const branch = await getPrimaryBranch(clinic.id);
  if (!branch) throw new Error("No branch found.");

  let patient = data.patientId
    ? await prisma.patient.findFirst({ where: { id: data.patientId, isArchived: false } })
    : null;

  if (!patient && data.patientName) {
    const nameParts = data.patientName.trim().split(" ");
    patient = await prisma.patient.findFirst({
      where: {
        clinicId: clinic.id,
        isArchived: false,
        firstName: { equals: nameParts[0], mode: "insensitive" },
      },
    });
  }

  if (!patient) throw new Error("Please select a valid patient.");

  const consultationFee = Math.max(0, data.consultationFee || 0);
  const medicineCharges = Math.max(0, data.medicineCharges || 0);
  const labCharges = Math.max(0, data.labCharges || 0);
  const additionalCharges = Math.max(0, data.additionalCharges || 0);
  const discount = Math.max(0, data.discount || 0);
  const tax = Math.max(0, data.tax || 0);

  const subtotal = consultationFee + medicineCharges + labCharges + additionalCharges;
  const total = Math.max(0, Number((subtotal - discount + tax).toFixed(2)));

  let paidAmount = 0;
  if (data.status === "PAID") {
    paidAmount = total;
  } else if (data.initialPaymentAmount && data.initialPaymentAmount > 0) {
    paidAmount = Math.min(total, Number(data.initialPaymentAmount));
  }

  const finalStatus =
    paidAmount >= total && total > 0
      ? "PAID"
      : paidAmount > 0
        ? "PARTIAL"
        : data.status || "PENDING";

  const invoice = await prisma.$transaction(async (tx) => {
    const count = await tx.invoice.count();
    let createdInvoice: Awaited<ReturnType<typeof tx.invoice.create>> | null = null;

    for (let attempt = 0; attempt < 5; attempt++) {
      const invoiceNumber = `INV-${new Date().getFullYear()}-${String(count + 1 + attempt).padStart(4, "0")}`;
      try {
        createdInvoice = await tx.invoice.create({
          data: {
            clinicId: clinic.id,
            branchId: branch.id,
            patientId: patient!.id,
            invoiceNumber,
            consultationFee,
            medicineCharges,
            labCharges,
            additionalCharges,
            discount,
            tax,
            total,
            dueAt: data.dueAt ? new Date(data.dueAt) : undefined,
            status: finalStatus,
          },
        });
        break;
      } catch (err: any) {
        if (err?.code === "P2002" && attempt < 4) continue;
        throw err;
      }
    }

    if (!createdInvoice) {
      throw new Error("Could not allocate unique invoice number.");
    }

    if (paidAmount > 0) {
      await tx.payment.create({
        data: {
          invoiceId: createdInvoice.id,
          amount: paidAmount,
          method: data.paymentMethod || "CASH",
          reference: data.paymentReference?.trim() || null,
        },
      });
    }

    return createdInvoice;
  });

  await logAudit("INVOICE_GENERATED", "Invoice", invoice.id, {
    invoiceNumber: invoice.invoiceNumber,
    patientName: `${patient.firstName} ${patient.lastName}`,
    total,
    paidAmount,
    status: finalStatus,
  });

  revalidatePath("/billing");
  revalidatePath(`/patients/${patient.patientNumber}`);
  return {
    id: invoice.id,
    invoiceNumber: invoice.invoiceNumber,
    total: Number(invoice.total),
    status: invoice.status,
  };
}

export async function recordPayment(
  invoiceDbId: string,
  method: PaymentMethod = "CASH",
  amount?: number,
  reference?: string
) {
  await requirePermission("billing:write");

  const txResult = await prisma.$transaction(
    async (tx) => {
      const invoice = await tx.invoice.findUnique({
        where: { id: invoiceDbId },
        include: { patient: true, payments: true },
      });

      if (!invoice) throw new Error("Invoice not found");
      if (invoice.status === "REFUNDED") {
        throw new Error("Cannot collect payment on a refunded invoice.");
      }

      const total = Number(invoice.total);
      const alreadyPaid = invoice.payments.reduce(
        (sum, p) => sum + Number(p.amount),
        0
      );
      const balanceDue = Math.max(0, Number((total - alreadyPaid).toFixed(2)));

      if (balanceDue <= 0) {
        throw new Error("Invoice is already fully paid.");
      }

      const collectAmount =
        amount !== undefined ? Number(amount.toFixed(2)) : balanceDue;

      if (isNaN(collectAmount) || collectAmount <= 0) {
        throw new Error("Payment amount must be greater than zero.");
      }
      if (collectAmount > balanceDue + 0.01) {
        throw new Error(
          `Payment amount (₹${collectAmount}) exceeds remaining balance (₹${balanceDue}).`
        );
      }

      const appliedAmount = Math.min(collectAmount, balanceDue);

      await tx.payment.create({
        data: {
          invoiceId: invoice.id,
          amount: appliedAmount,
          method,
          reference: reference?.trim() || null,
        },
      });

      const newPaidTotal = alreadyPaid + appliedAmount;
      const nextStatus = newPaidTotal >= total - 0.01 ? "PAID" : "PARTIAL";

      await tx.invoice.update({
        where: { id: invoiceDbId },
        data: { status: nextStatus },
      });

      return {
        invoiceId: invoice.id,
        invoiceNumber: invoice.invoiceNumber,
        patientNumber: invoice.patient.patientNumber,
        appliedAmount,
        nextStatus,
      };
    },
    { isolationLevel: "Serializable" }
  );

  await logAudit("PAYMENT_RECORDED", "Invoice", txResult.invoiceId, {
    invoiceNumber: txResult.invoiceNumber,
    method,
    amount: txResult.appliedAmount,
    status: txResult.nextStatus,
    reference: reference || undefined,
  });

  revalidatePath("/billing");
  revalidatePath(`/patients/${txResult.patientNumber}`);
}

export async function refundInvoice(invoiceDbId: string, reason?: string) {
  await requirePermission("billing:refund");
  const invoice = await prisma.invoice.findUnique({
    where: { id: invoiceDbId },
    include: { patient: true },
  });
  if (!invoice) throw new Error("Invoice not found.");

  await prisma.invoice.update({
    where: { id: invoiceDbId },
    data: { status: "REFUNDED" },
  });

  await logAudit("INVOICE_REFUNDED", "Invoice", invoice.id, {
    invoiceNumber: invoice.invoiceNumber,
    reason: reason || "Refund issued",
    total: Number(invoice.total),
  });

  revalidatePath("/billing");
  revalidatePath(`/patients/${invoice.patient.patientNumber}`);
}

export async function deleteInvoice(invoiceDbId: string) {
  await requirePermission("billing:delete_draft");
  const existing = await prisma.invoice.findUnique({
    where: { id: invoiceDbId },
    include: { payments: true },
  });
  if (!existing) {
    throw new Error("Invoice not found.");
  }
  if (
    existing.status === "PAID" ||
    existing.status === "PARTIAL" ||
    existing.payments.length > 0
  ) {
    throw new Error(
      "Cannot delete an invoice that has recorded payments. Issue a refund instead to preserve audit compliance."
    );
  }

  await prisma.invoice.delete({
    where: { id: invoiceDbId },
  });

  await logAudit("INVOICE_DELETED", "Invoice", invoiceDbId, {
    invoiceNumber: existing.invoiceNumber,
  });

  revalidatePath("/billing");
}

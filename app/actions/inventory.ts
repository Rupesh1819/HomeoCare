"use server";

import { prisma } from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/permissions";
import { logAudit } from "@/lib/audit";
import { createNotification } from "./notifications";
import { getPrimaryBranch, getPrimaryClinic } from "@/lib/clinic";
import { inventoryCreateSchema, inventoryUpdateSchema } from "@/lib/validation";

export async function getInventory(query?: string) {
  await requirePermission("inventory:read");
  const where: any = {};
  if (query) {
    where.OR = [
      { medicineName: { contains: query, mode: "insensitive" } },
      { batchNumber: { contains: query, mode: "insensitive" } },
      { manufacturer: { contains: query, mode: "insensitive" } },
    ];
  }

  const items = await prisma.inventoryItem.findMany({
    where,
    orderBy: { medicineName: "asc" },
    take: 250,
  });

  return items.map((item) => {
    const now = new Date();
    const daysToExpiry = Math.ceil(
      (item.expiryDate.getTime() - now.getTime()) / 86400000
    );
    let status: string;
    if (item.quantity <= item.reorderLevel) status = "Low stock";
    else if (daysToExpiry <= 90) status = "Expiring";
    else status = "In stock";

    return {
      id: item.id,
      medicine: item.medicineName,
      potency: item.potency || "",
      manufacturer: item.manufacturer || "",
      batch: item.batchNumber,
      stock: item.quantity,
      reorderLevel: item.reorderLevel,
      unitCost: item.unitCost ? Number(item.unitCost) : 0,
      expiryIso: item.expiryDate.toISOString().split("T")[0],
      expiry: item.expiryDate.toLocaleDateString("en-IN", {
        month: "short",
        year: "numeric",
      }),
      status,
    };
  });
}

export async function getInventoryStats() {
  await requirePermission("inventory:read");
  const items = await prisma.inventoryItem.findMany();
  const now = new Date();
  const in90Days = new Date(now);
  in90Days.setDate(in90Days.getDate() + 90);

  const totalMedicines = items.length;
  const totalUnits = items.reduce((sum, item) => sum + item.quantity, 0);
  const lowStock = items.filter(
    (item) => item.quantity <= item.reorderLevel
  ).length;
  const expiringSoon = items.filter(
    (item) => item.expiryDate <= in90Days && item.expiryDate > now
  ).length;
  const stockValue = items.reduce(
    (sum, item) => sum + item.quantity * Number(item.unitCost || 0),
    0
  );

  const formatCurrency = (amount: number) => {
    if (amount >= 100000) return `₹${(amount / 100000).toFixed(2)}L`;
    if (amount >= 1000) return `₹${(amount / 1000).toFixed(1)}K`;
    return `₹${amount.toLocaleString("en-IN")}`;
  };

  return {
    totalMedicines,
    totalUnits,
    lowStock,
    expiringSoon,
    stockValue: formatCurrency(stockValue),
  };
}

export async function addInventoryItem(data: {
  medicineName: string;
  potency: string;
  manufacturer: string;
  batchNumber: string;
  quantity: number;
  reorderLevel?: number;
  expiryDate: string;
  unitCost: number;
}) {
  const currentUser = await requirePermission("inventory:write");
  const parsed = inventoryCreateSchema.safeParse(data);
  if (!parsed.success) {
    throw new Error(parsed.error.issues[0]?.message || "Invalid inventory item.");
  }
  const input = parsed.data;

  const clinic = await getPrimaryClinic(prisma, currentUser.clinicId);
  if (!clinic) throw new Error("No clinic found.");
  const branch = await getPrimaryBranch(clinic.id);
  if (!branch) throw new Error("No branch found.");

  const created = await prisma.$transaction(async (tx) => {
    const item = await tx.inventoryItem.create({
      data: {
        clinicId: clinic.id,
        branchId: branch.id,
        medicineName: input.medicineName,
        potency: input.potency,
        manufacturer: input.manufacturer,
        batchNumber: input.batchNumber,
        quantity: input.quantity,
        reorderLevel: input.reorderLevel,
        expiryDate: new Date(input.expiryDate),
        unitCost: input.unitCost,
      },
    });

    if (input.quantity > 0) {
      await tx.stockTransaction.create({
        data: {
          inventoryItemId: item.id,
          type: "RESTOCK",
          quantity: input.quantity,
          reference: `INIT-${input.batchNumber}`,
          notes: "Initial stock batch added",
        },
      });
    }

    return item;
  });

  await logAudit("INVENTORY_ADDED", "InventoryItem", created.id, {
    medicineName: input.medicineName,
    batchNumber: input.batchNumber,
    quantity: input.quantity,
  });

  revalidatePath("/inventory");
  return { id: created.id };
}

export async function updateInventoryItem(
  dbId: string,
  data: Partial<{
    medicineName: string;
    potency: string;
    manufacturer: string;
    batchNumber: string;
    quantity: number;
    reorderLevel: number;
    expiryDate: string;
    unitCost: number;
  }>
) {
  await requirePermission("inventory:write");
  const parsed = inventoryUpdateSchema.safeParse(data);
  if (!parsed.success) {
    throw new Error(parsed.error.issues[0]?.message || "Invalid inventory update.");
  }

  let nextQty: number | undefined;
  if (data.quantity !== undefined) {
    if (!Number.isInteger(data.quantity) || data.quantity < 0) {
      throw new Error("Stock quantity must be a non-negative integer.");
    }
    nextQty = data.quantity;
  }

  const safeData = parsed.data;

  await prisma.$transaction(async (tx) => {
    const existing = await tx.inventoryItem.findUnique({ where: { id: dbId } });
    if (!existing) throw new Error("Inventory item not found.");

    await tx.inventoryItem.update({
      where: { id: dbId },
      data: {
        ...(safeData.medicineName !== undefined ? { medicineName: safeData.medicineName } : {}),
        ...(safeData.potency !== undefined ? { potency: safeData.potency } : {}),
        ...(safeData.manufacturer !== undefined ? { manufacturer: safeData.manufacturer } : {}),
        ...(safeData.batchNumber !== undefined ? { batchNumber: safeData.batchNumber } : {}),
        ...(safeData.reorderLevel !== undefined ? { reorderLevel: safeData.reorderLevel } : {}),
        ...(safeData.expiryDate ? { expiryDate: new Date(safeData.expiryDate) } : {}),
        ...(safeData.unitCost !== undefined ? { unitCost: safeData.unitCost } : {}),
        ...(nextQty !== undefined ? { quantity: nextQty } : {}),
      },
    });

    if (nextQty !== undefined && nextQty !== existing.quantity) {
      const delta = nextQty - existing.quantity;
      await tx.stockTransaction.create({
        data: {
          inventoryItemId: existing.id,
          type: delta > 0 ? "RESTOCK" : "DISPENSE",
          quantity: Math.abs(delta),
          reference: "MANUAL-EDIT",
          notes: `Adjusted from ${existing.quantity} to ${nextQty}`,
        },
      });
    }
  });

  await logAudit("INVENTORY_UPDATED", "InventoryItem", dbId, {
    ...safeData,
    ...(nextQty !== undefined ? { quantity: nextQty } : {}),
  });

  revalidatePath("/inventory");
}

export async function adjustStock(
  inventoryItemId: string,
  data: {
    type: "RESTOCK" | "DISPENSE" | "EXPIRED" | "RETURN";
    quantity: number;
    reference?: string;
    notes?: string;
  }
) {
  await requirePermission("inventory:write");
  if (!data.quantity || data.quantity <= 0) {
    throw new Error("Quantity must be greater than zero.");
  }

  const isDeduction = data.type === "DISPENSE" || data.type === "EXPIRED";

  const updated = await prisma.$transaction(async (tx) => {
    const item = await tx.inventoryItem.findUnique({
      where: { id: inventoryItemId },
    });
    if (!item) throw new Error("Medicine batch not found.");

    if (data.type === "DISPENSE" && item.expiryDate <= new Date()) {
      throw new Error(
        `Blocked: Batch ${item.medicineName} (${item.batchNumber}) expired on ${item.expiryDate.toLocaleDateString("en-IN")} and cannot be dispensed.`
      );
    }

    const newQuantity = isDeduction
      ? item.quantity - data.quantity
      : item.quantity + data.quantity;

    if (newQuantity < 0) {
      throw new Error(
        `Insufficient stock for ${item.medicineName} (${item.batchNumber}): available ${item.quantity}, requested ${data.quantity}.`
      );
    }

    const updatedItem = await tx.inventoryItem.update({
      where: { id: item.id },
      data: { quantity: newQuantity },
    });

    await tx.stockTransaction.create({
      data: {
        inventoryItemId: item.id,
        type: data.type,
        quantity: data.quantity,
        reference: data.reference?.trim() || null,
        notes: data.notes?.trim() || null,
      },
    });

    return updatedItem;
  });

  if (updated.quantity <= updated.reorderLevel) {
    await createNotification(
      "Low Medicine Stock",
      `${updated.medicineName} (${updated.batchNumber}) is down to ${updated.quantity} units (reorder level: ${updated.reorderLevel}).`,
      "INVENTORY"
    );
  }

  await logAudit("STOCK_ADJUSTED", "InventoryItem", updated.id, {
    medicineName: updated.medicineName,
    type: data.type,
    quantity: data.quantity,
    newBalance: updated.quantity,
  });

  revalidatePath("/inventory");
  return { id: updated.id, quantity: updated.quantity };
}

export async function getStockTransactions() {
  await requirePermission("inventory:read");
  const txs = await prisma.stockTransaction.findMany({
    include: {
      inventoryItem: true,
    },
    orderBy: { createdAt: "desc" },
    take: 100,
  });

  return txs.map((t) => ({
    id: t.id,
    medicineName: t.inventoryItem.medicineName,
    potency: t.inventoryItem.potency || "",
    batchNumber: t.inventoryItem.batchNumber,
    type: t.type,
    quantity: t.quantity,
    reference: t.reference || "—",
    notes: t.notes || "",
    createdAt: t.createdAt.toLocaleDateString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }),
  }));
}

export async function getDispenseQueue() {
  const currentUser = await requirePermission("inventory:read");
  const prescriptions = await prisma.prescription.findMany({
    where: {
      patient: {
        clinicId: currentUser.clinicId,
        isArchived: false,
      },
    },
    include: {
      patient: true,
      doctor: true,
      items: true,
    },
    orderBy: { createdAt: "desc" },
    take: 50,
  });

  const rxNos = prescriptions.map((r) => r.prescriptionNo);
  const dispenseTxs =
    rxNos.length > 0
      ? await prisma.stockTransaction.findMany({
          where: {
            type: "DISPENSE",
            reference: { in: rxNos },
          },
        })
      : [];

  const dispensedMap = new Map<string, number>();
  for (const tx of dispenseTxs) {
    if (!tx.reference) continue;
    dispensedMap.set(
      tx.reference,
      (dispensedMap.get(tx.reference) || 0) + tx.quantity
    );
  }

  return prescriptions.map((rx) => {
    const dispensedUnits = dispensedMap.get(rx.prescriptionNo) || 0;
    return {
      id: rx.id,
      prescriptionNo: rx.prescriptionNo,
      date: rx.createdAt.toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      }),
      patientId: rx.patientId,
      patientNumber: rx.patient.patientNumber,
      patientName: `${rx.patient.firstName} ${rx.patient.lastName}`,
      doctorName: `Dr. ${rx.doctor.firstName} ${rx.doctor.lastName}`,
      items: rx.items.map((i) => ({
        medicine: i.medicine,
        potency: i.potency,
        dosage: i.dosage,
      })),
      dispensed: dispensedUnits > 0,
      dispensedUnits,
    };
  });
}

export async function dispensePrescription(data: {
  prescriptionId: string;
  lines: { inventoryItemId: string; quantity: number }[];
  updateInvoice?: boolean;
}) {
  await requirePermission("inventory:dispense");

  if (!data.lines || data.lines.length === 0) {
    throw new Error("Select at least one medicine batch and quantity to dispense.");
  }

  const rx = await prisma.prescription.findUnique({
    where: { id: data.prescriptionId },
    include: { patient: true },
  });
  if (!rx) throw new Error("Prescription not found.");

  const lowStockWarnings: { name: string; batch: string; qty: number; reorder: number }[] = [];

  const totalDispensedCost = await prisma.$transaction(async (tx) => {
    let costSum = 0;

    for (const line of data.lines) {
      if (!line.inventoryItemId || !line.quantity || line.quantity <= 0) continue;

      const item = await tx.inventoryItem.findUnique({
        where: { id: line.inventoryItemId },
      });
      if (!item) throw new Error("Selected inventory batch not found.");

      if (item.expiryDate <= new Date()) {
        throw new Error(
          `Cannot dispense expired medicine batch: ${item.medicineName} (${item.batchNumber}) expired on ${item.expiryDate.toLocaleDateString("en-IN")}.`
        );
      }

      if (item.quantity < line.quantity) {
        throw new Error(
          `Insufficient stock for ${item.medicineName} (${item.batchNumber}): available ${item.quantity}, requested ${line.quantity}.`
        );
      }

      const nextQty = item.quantity - line.quantity;
      await tx.inventoryItem.update({
        where: { id: item.id },
        data: { quantity: nextQty },
      });

      await tx.stockTransaction.create({
        data: {
          inventoryItemId: item.id,
          type: "DISPENSE",
          quantity: line.quantity,
          reference: rx.prescriptionNo,
          notes: `Dispensed to ${rx.patient.firstName} ${rx.patient.lastName}`,
        },
      });

      if (nextQty <= item.reorderLevel) {
        lowStockWarnings.push({
          name: item.medicineName,
          batch: item.batchNumber,
          qty: nextQty,
          reorder: item.reorderLevel,
        });
      }

      costSum += line.quantity * Number(item.unitCost || 0);
    }

    if (data.updateInvoice && costSum > 0) {
      const openInvoice = await tx.invoice.findFirst({
        where: {
          patientId: rx.patientId,
          status: { in: ["PENDING", "PARTIAL"] },
        },
        orderBy: { createdAt: "desc" },
      });

      if (openInvoice) {
        const nextTotal = Math.max(
          0,
          Number(openInvoice.consultationFee) +
            costSum +
            Number(openInvoice.labCharges) +
            Number(openInvoice.additionalCharges) -
            Number(openInvoice.discount) +
            Number(openInvoice.tax)
        );
        await tx.invoice.update({
          where: { id: openInvoice.id },
          data: {
            medicineCharges: costSum,
            total: nextTotal,
          },
        });
      }
    }

    return costSum;
  });

  for (const w of lowStockWarnings) {
    await createNotification(
      "Low Medicine Stock",
      `${w.name} (${w.batch}) dropped to ${w.qty} units (reorder level: ${w.reorder}).`,
      "INVENTORY"
    );
  }

  await logAudit("PRESCRIPTION_DISPENSED", "Prescription", rx.id, {
    prescriptionNo: rx.prescriptionNo,
    patientId: rx.patientId,
    linesCount: data.lines.length,
    totalDispensedCost,
  });

  revalidatePath("/inventory");
  revalidatePath("/prescriptions");
  revalidatePath("/billing");
  revalidatePath(`/patients/${rx.patient.patientNumber}`);
  revalidatePath("/");

  return { success: true, totalDispensedCost };
}

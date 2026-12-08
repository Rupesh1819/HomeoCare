import { AlertCircle, Box, Clock3, Pill } from "lucide-react";
import {
  getInventory,
  getInventoryStats,
  getDispenseQueue,
  getStockTransactions,
} from "@/app/actions/inventory";
import { PageHeader } from "@/components/ui/PageHeader";
import { MetricCard } from "@/components/ui/MetricCard";
import { InventoryTable } from "@/components/inventory/InventoryTable";
import { requirePageRole } from "@/lib/auth";

export default async function InventoryPage() {
  await requirePageRole(["SUPER_ADMIN", "CLINIC_ADMIN", "DOCTOR", "PHARMACIST"]);

  const [items, stats, dispenseQueue, transactions] = await Promise.all([
    getInventory(),
    getInventoryStats(),
    getDispenseQueue(),
    getStockTransactions(),
  ]);

  return (
    <div className="page-stack">
      <PageHeader
        title="Pharmacy &amp; medicine inventory"
        description="Manage stock batches, dispense prescriptions, track stock movements, and monitor expiry alerts."
      />
      <div className="metric-grid metric-grid-4">
        <MetricCard
          icon={Pill}
          label="Total batches"
          value={String(stats.totalMedicines)}
          note={`${stats.totalUnits} units`}
          tone="blue"
        />
        <MetricCard
          icon={AlertCircle}
          label="Low stock"
          value={String(stats.lowStock)}
          note="Reorder recommended"
          tone="red"
        />
        <MetricCard
          icon={Clock3}
          label="Expiring soon"
          value={String(stats.expiringSoon)}
          note="Within 90 days"
          tone="amber"
        />
        <MetricCard
          icon={Box}
          label="Stock value"
          value={stats.stockValue}
          note="All branches"
          tone="green"
        />
      </div>
      <InventoryTable
        items={items}
        dispenseQueue={dispenseQueue}
        transactions={transactions}
      />
    </div>
  );
}

"use client";

import { AlertCircle, Bell, CalendarDays, Clock3, History, MessageCircleMore, Pill, ReceiptText, Send, Sparkles } from "lucide-react";
import { useAppStore } from "@/lib/store";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { getAdminProfile } from "@/app/actions/settings";
import { getWhatsAppConsoleData, sendTestMessage } from "@/app/actions/whatsapp";
import { PageHeader } from "@/components/ui/PageHeader";
import { Panel } from "@/components/ui/Panel";
import { MetricCard } from "@/components/ui/MetricCard";
import type { LucideIcon } from "lucide-react";

type WhatsAppConsoleState = {
  configured: boolean;
  sentThisMonth: number;
  failedThisMonth: number;
  lastSentAt: string | null;
  recentMessages: {
    id: string;
    recipient: string;
    template: string;
    status: string;
    createdAt: string;
  }[];
};

export default function WhatsAppPage() {
  const { notify } = useAppStore();
  const router = useRouter();
  const [stats, setStats] = useState<WhatsAppConsoleState>({
    configured: false,
    sentThisMonth: 0,
    failedThisMonth: 0,
    lastSentAt: null,
    recentMessages: [],
  });

  useEffect(() => {
    getAdminProfile().then((p) => {
      if (p.role === "LAB_TECHNICIAN" || p.role === "PHARMACIST") {
        router.push("/");
        return;
      }
      getWhatsAppConsoleData()
        .then(setStats)
        .catch(() => {});
    });
  }, [router]);

  const templates: { title: string; description: string; icon: LucideIcon; color: string }[] = [
    { title: "Appointment confirmation", description: "Appointment date/time update (no clinical diagnosis in body)", icon: CalendarDays, color: "blue" },
    { title: "Follow-up reminder", description: "Follow-up reminder sent only where patient opted in", icon: History, color: "amber" },
    { title: "Prescription ready", description: "Notice that consultation summary is ready at clinic", icon: Pill, color: "violet" },
    { title: "Payment receipt", description: "Invoice & receipt notification", icon: ReceiptText, color: "green" },
    { title: "Birthday greeting", description: "Optional patient greeting (opt-in required)", icon: Sparkles, color: "pink" },
    { title: "Clinic announcement", description: "Operational schedule / holiday notice", icon: Bell, color: "blue" },
  ];

  return (
    <div className="page-stack">
      <PageHeader
        title="Patient communication"
        description="WhatsApp Cloud API delivery is staged for Version 2; live metrics below reflect actual database Notification records."
      />
      <div className="whatsapp-status">
        <span className="whatsapp-logo"><MessageCircleMore size={23} /></span>
        <div>
          <span className="kicker">WHATSAPP BUSINESS API (VERSION 2 PLANNED)</span>
          <h3>{stats.configured ? "Cloud API Configured" : "Demo / Disabled Mode"}</h3>
          <p>
            {stats.configured
              ? stats.lastSentAt
                ? `Last message logged ${new Date(stats.lastSentAt).toLocaleString("en-IN")}`
                : "Configured · No messages dispatched yet"
              : "Live Meta WhatsApp credentials not configured (test sends simulate & log cleanly in database)."}
          </p>
        </div>
        <span className="connected-pill">
          <i />
          {stats.configured ? "Configured" : "Demo Mode (v2)"}
        </span>
      </div>
      <div className="metric-grid metric-grid-4">
        <MetricCard icon={Send} label="Sent this month" value={String(stats.sentThisMonth)} note="Verified DB Notification logs" tone="green" />
        <MetricCard icon={AlertCircle} label="Failed this month" value={String(stats.failedThisMonth)} note="Delivery failures logged" tone="amber" />
        <MetricCard icon={Clock3} label="Recent log entries" value={String(stats.recentMessages.length)} note="Latest audit records" tone="blue" />
        <MetricCard icon={MessageCircleMore} label="Consent gate" value="Required" note="DPDP opt-in enforced before v2 go-live" tone="violet" />
      </div>
      <Panel>
        <div className="panel-heading">
          <div>
            <span className="panel-kicker">PRIVACY-PRESERVING TEMPLATES (v2 PREVIEW)</span>
            <h3>Template catalog (non-clinical text only)</h3>
          </div>
        </div>
        <div className="template-grid">
          {templates.map((t) => {
            const Icon = t.icon;
            return (
              <article className="template-card" key={t.title}>
                <span className={`card-icon card-icon-${t.color}`}><Icon size={19} /></span>
                <div><h3>{t.title}</h3><p>{t.description}</p></div>
                <footer>
                  <span>Approved copy pending clinic &amp; Meta review</span>
                  <button
                    className="text-button"
                    onClick={async () => {
                      notify(`Testing "${t.title}" dry-run check...`);
                      try {
                        const res = await sendTestMessage(t.title);
                        if (res.success) {
                          notify(`WhatsApp template "${t.title}" dispatched.`);
                          getWhatsAppConsoleData().then(setStats).catch(() => {});
                        } else {
                          notify(res.error || "WhatsApp dry-run blocked.");
                        }
                      } catch (err: any) {
                        notify(`Error: ${err.message || err}`);
                      }
                    }}
                  >
                    Simulate test <Send size={14} />
                  </button>
                </footer>
              </article>
            );
          })}
        </div>
      </Panel>
    </div>
  );
}

"use client";

import { useState } from "react";
import { Check, Clock3, MessageCircleMore, Phone } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAppStore } from "@/lib/store";
import { markFollowUpCompleted } from "@/app/actions/follow-ups";
import { sendFollowUpWhatsApp } from "@/app/actions/whatsapp";

type FollowUpItem = {
  id: string;
  patientNumber?: string;
  name: string;
  mobile?: string;
  condition: string;
  due: string;
};

export function FollowUpBoard({
  overdue,
  dueToday,
  upcoming,
}: {
  overdue: FollowUpItem[];
  dueToday: FollowUpItem[];
  upcoming: FollowUpItem[];
}) {
  const { notify } = useAppStore();
  const router = useRouter();
  const [busyId, setBusyId] = useState<string | null>(null);

  const groups = [
    { title: "Overdue", tone: "red", items: overdue },
    { title: "Due today", tone: "amber", items: dueToday },
    { title: "Upcoming", tone: "green", items: upcoming },
  ];

  const handleComplete = async (item: FollowUpItem) => {
    setBusyId(item.id);
    try {
      await markFollowUpCompleted(item.id);
      notify(`Follow-up for ${item.name} marked completed.`);
      router.refresh();
    } catch (err: any) {
      notify(`Failed to complete follow-up: ${err?.message || err}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleMessage = async (item: FollowUpItem) => {
    setBusyId(item.id);
    try {
      const res = await sendFollowUpWhatsApp(item.id);
      if (res.success) {
        notify(`WhatsApp reminder sent to ${item.name}.`);
      } else {
        notify(`WhatsApp blocked/failed: ${res.error}`);
      }
    } catch (err: any) {
      notify(`Failed to send reminder: ${err?.message || err}`);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="followup-board">
      {groups.map((group) => (
        <section className="followup-column" key={group.title}>
          <header>
            <span>
              <i className={`${group.tone}-dot`} />
              {group.title}
            </span>
            <strong>{group.items.length}</strong>
          </header>
          {group.items.length === 0 && (
            <div style={{ padding: "1rem", textAlign: "center", color: "var(--muted)", fontSize: "0.875rem" }}>
              No follow-ups
            </div>
          )}
          {group.items.map((item) => (
            <article className="followup-item" key={item.id}>
              <div>
                <span className="avatar">
                  {item.name
                    .split(" ")
                    .map((p) => p[0])
                    .join("")}
                </span>
                <span>
                  {item.patientNumber ? (
                    <Link href={`/patients/${item.patientNumber}`}>
                      <strong>{item.name}</strong>
                    </Link>
                  ) : (
                    <strong>{item.name}</strong>
                  )}
                  <small>{item.condition}</small>
                </span>
              </div>
              <p>
                <Clock3 size={14} /> {item.due}
              </p>
              <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                <a
                  className="button button-small button-secondary"
                  href={item.mobile ? `tel:${item.mobile}` : undefined}
                  onClick={() => notify(`Calling ${item.name}${item.mobile ? ` (${item.mobile})` : ""}...`)}
                >
                  <Phone size={14} /> Call
                </a>
                <button
                  className="button button-small button-whatsapp"
                  disabled={busyId === item.id}
                  onClick={() => handleMessage(item)}
                >
                  <MessageCircleMore size={14} /> Message
                </button>
                <button
                  className="button button-small button-primary"
                  disabled={busyId === item.id}
                  onClick={() => handleComplete(item)}
                >
                  <Check size={14} /> Done
                </button>
              </div>
            </article>
          ))}
        </section>
      ))}
    </div>
  );
}

import { CalendarDays, FileText, FlaskConical, Pill, ReceiptText, Stethoscope } from "lucide-react";

export type TimelineEvent = {
  id: string;
  kind: "prescription" | "treatment" | "report" | "appointment" | "lab" | "invoice";
  title: string;
  description: string;
  meta: string;
};

export function Timeline({ events = [] }: { events?: TimelineEvent[] }) {
  if (events.length === 0) {
    return (
      <div style={{ padding: "1.5rem", textAlign: "center", color: "var(--muted)", fontSize: "0.875rem" }}>
        No clinical activity recorded yet.
      </div>
    );
  }

  return (
    <div className="timeline">
      {events.map((event) => {
        const iconClass =
          event.kind === "treatment"
            ? "timeline-icon timeline-icon-green"
            : event.kind === "report" || event.kind === "lab"
              ? "timeline-icon timeline-icon-amber"
              : "timeline-icon";

        const Icon =
          event.kind === "prescription"
            ? Pill
            : event.kind === "treatment"
              ? Stethoscope
              : event.kind === "report"
                ? FileText
                : event.kind === "lab"
                  ? FlaskConical
                  : event.kind === "invoice"
                    ? ReceiptText
                    : CalendarDays;

        return (
          <div key={event.id}>
            <span className={iconClass}>
              <Icon size={15} />
            </span>
            <div>
              <strong>{event.title}</strong>
              <p>{event.description}</p>
              <small>{event.meta}</small>
            </div>
          </div>
        );
      })}
    </div>
  );
}

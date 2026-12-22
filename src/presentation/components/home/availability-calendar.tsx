"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import type { AvailabilityStatus, MonthlyAvailability } from "@/application/use-cases/availability/list-monthly-availability.use-case";
import { Button } from "../ui/button";
import { cn } from "../ui/cn";

const legend = {
  available: { label: "Disponível", color: "bg-soft-highlight text-primary" },
  pending: { label: "Pendente", color: "bg-surface-subtle ring-1 ring-inset ring-border" },
  occupied: { label: "Ocupada", color: "bg-primary text-white" },
  past: { label: "Data passada", color: "text-on-surface-muted" },
} satisfies Record<AvailabilityStatus, { label: string; color: string }>;

const weekdays = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

const subscribeToNothing = () => () => {};

function getCurrentMonth() {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
  }).format(new Date());
}

export function CurrentAvailabilityCalendar() {
  const initialMonth = useSyncExternalStore<string | null>(
    subscribeToNothing,
    getCurrentMonth,
    () => null,
  );

  if (!initialMonth) {
    return (
      <div
        className="w-full max-w-md rounded-sm border border-border bg-surface p-3 sm:p-5"
        aria-hidden="true"
      />
    );
  }

  return <AvailabilityCalendar initialMonth={initialMonth} />;
}

export function AvailabilityCalendar({ initialMonth }: { initialMonth: string }) {
  const [month, setMonth] = useState(initialMonth);
  const [calendar, setCalendar] = useState<MonthlyAvailability | null>(null);
  const [failedMonth, setFailedMonth] = useState<string | null>(null);
  const firstDay = new Date(month + "-01T00:00:00Z");
  const monthLabel = new Intl.DateTimeFormat("pt-BR", {
    month: "long", year: "numeric", timeZone: "UTC",
  }).format(firstDay);

  useEffect(() => {
    const controller = new AbortController();
    let loading = false;

    async function refresh() {
      if (loading || document.visibilityState === "hidden") return;
      loading = true;
      try {
        const response = await fetch("/api/availability?month=" + month, {
          cache: "no-store", signal: controller.signal,
        });
        if (!response.ok) throw new Error("Agenda indisponível");
        const data = (await response.json()) as MonthlyAvailability;
        if (!controller.signal.aborted) {
          setCalendar(data);
          setFailedMonth(null);
        }
      } catch {
        if (!controller.signal.aborted) setFailedMonth(month);
      } finally {
        loading = false;
      }
    }

    void refresh();
    const timer = window.setInterval(refresh, 15_000);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, [month]);

  function changeMonth(step: number) {
    firstDay.setUTCMonth(firstDay.getUTCMonth() + step);
    setMonth(firstDay.toISOString().slice(0, 7));
  }

  return (
    <div className="w-full max-w-md rounded-sm border border-border bg-surface p-3 sm:p-5">
      <div className="mb-4 flex items-center justify-between gap-2">
        <Button variant="ghost" size="sm" className="min-h-11 min-w-11"
          aria-label="Mês anterior" disabled={month <= initialMonth} onClick={() => changeMonth(-1)}>
          ‹
        </Button>
        <h3 className="text-center font-headline text-headline-sm capitalize">{monthLabel}</h3>
        <Button variant="ghost" size="sm" className="min-h-11 min-w-11"
          aria-label="Próximo mês" disabled={month >= "2099-12"} onClick={() => changeMonth(1)}>
          ›
        </Button>
      </div>
      {failedMonth === month ? (
        <p role="status">Não foi possível atualizar a disponibilidade.</p>
      ) : calendar?.month !== month ? (
        <p role="status">Carregando disponibilidade…</p>
      ) : (
        <div role="group" aria-label={monthLabel} className="grid grid-cols-7 gap-1 text-center text-body-sm">
          {weekdays.map((day) => <span key={day} className="text-on-surface-muted">{day}</span>)}
          {Array.from({ length: firstDay.getUTCDay() }, (_, index) => (
            <span key={index} aria-hidden="true" />
          ))}
          {calendar.days.map(({ date, status }) => (
            <time key={date} dateTime={date} aria-label={date + " · " + legend[status].label}
              className={cn("grid min-h-8 place-items-center rounded-sm tabular-nums", legend[status].color)}>
              {Number(date.slice(-2))}
            </time>
          ))}
        </div>
      )}
      <ul className="mt-4 flex flex-wrap gap-x-3 gap-y-1 text-body-sm">
        {(["available", "pending", "occupied"] as const).map((status) => (
          <li key={status} className="flex items-center gap-1.5">
            <span aria-hidden="true" className={cn("size-3 rounded-xs", legend[status].color)} />
            {legend[status].label}
          </li>
        ))}
      </ul>
    </div>
  );
}

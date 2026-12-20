import { useEffect, useState } from "react";

const timeZone = "Africa/Algiers";

function formatClock(date: Date, options: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat("fr-FR", {
    ...options,
    timeZone,
    hourCycle: "h23",
  }).format(date);
}

function ClockValue({ date }: { date: Date }) {
  const dateTime = date.toISOString();
  return (
    <time className="topbar-clock" dateTime={dateTime}>
      <span className="topbar-clock-long">
        {formatClock(date, {
          weekday: "long",
          day: "numeric",
          month: "long",
          year: "numeric",
          hour: "2-digit",
          minute: "2-digit",
        }).replace(/ à /, " · ")}
      </span>
      <span className="topbar-clock-compact">
        {formatClock(date, {
          day: "2-digit",
          month: "2-digit",
          year: "numeric",
          hour: "2-digit",
          minute: "2-digit",
        }).replace(",", "")}
      </span>
    </time>
  );
}

export function HeaderClock() {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const nowMs = Date.now();
    const untilNextMinute = 60_000 - (nowMs % 60_000);
    let intervalId: number | undefined;
    const timeoutId = window.setTimeout(() => {
      setNow(new Date());
      intervalId = window.setInterval(() => setNow(new Date()), 60_000);
    }, untilNextMinute);
    return () => {
      window.clearTimeout(timeoutId);
      if (intervalId !== undefined) window.clearInterval(intervalId);
    };
  }, []);

  return <ClockValue date={now} />;
}

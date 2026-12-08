import { DBO } from "@ursamu/mush";
import type { IEventRSVP, IGameEvent } from "./types.ts";

export type { IEventRSVP, IGameEvent };

interface ICounters {
  id: string;
  seq: number;
}

/** Shared counter store — same collection as the engine uses for job IDs etc. */
export const counters: DBO<ICounters> = new DBO<ICounters>("server.counters");

export const gameEvents: DBO<IGameEvent> = new DBO<IGameEvent>(
  "server.game-events",
);
export const eventRsvps: DBO<IEventRSVP> = new DBO<IEventRSVP>(
  "server.event-rsvps",
);

export function getNextEventNumber(): Promise<number> {
  return counters.atomicIncrement("eventid");
}

/** Parse "YYYY-MM-DD" or "YYYY-MM-DD HH:MM" into a ms timestamp. Returns null on failure. */
export function parseDateTime(str: string): number | null {
  const normalized = str.trim().replace(" ", "T");
  const d = new Date(normalized);
  return isNaN(d.getTime()) ? null : d.getTime();
}

/** Format a ms timestamp for in-game display. */
export function formatDateTime(ms: number): string {
  return new Date(ms).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

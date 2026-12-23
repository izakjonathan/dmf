import { mock } from "node:test";

/** Sets the time for a whole test file. Attendance only opens when a show starts, so most tests run late on the night. */
export const lateEvening = Date.parse("2026-12-07T22:30:00Z"); // 23:30 in Copenhagen
export function startClock(now = lateEvening) {
  mock.timers.enable({ apis: ["Date"], now });
}
export const setClock = (now: string | number) => mock.timers.setTime(typeof now === "number" ? now : Date.parse(now));

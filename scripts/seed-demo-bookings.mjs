// Adds made-up bookings to a local demo workspace. See docs/walkthrough.md.
// Usage: node scripts/seed-demo-bookings.mjs [http://localhost:3100]
const origin = new URL(process.argv[2] ?? "http://localhost:3100").origin;
if (!["localhost", "127.0.0.1"].includes(new URL(origin).hostname)) {
  console.error("This script only runs against a local demo workspace.");
  process.exit(2);
}

// A real workspace on this address would refuse or, worse, accept the bookings, so prove it is the demo first.
const probe = await fetch(origin + "/api/session", {
  method: "POST",
  headers: { "content-type": "application/json", origin },
  body: JSON.stringify({ action: "logout" }),
});
if (probe.status !== 409 || !(await probe.text()).includes("test workspace")) {
  console.error("This is not a demo workspace. Start it with STAGEBOOK_DEMO=1 and try again.");
  process.exit(2);
}

// Days from today, act, start, end, not confirmed yet. Covers a long name, a show past midnight,
// two acts in one night and unconfirmed bookings.
const acts = [
  [0, "Night Harbour", "20:30", "21:20", false],
  [0, "Low Tide", "23:30", "00:15", true],
  [2, "Kitchen Radio", "20:00", "21:00", false],
  [4, "Velvet Ferry with the Copenhagen Improvisers Orchestra", "21:00", "22:30", false],
  [4, "Mads and the Moths", "22:45", "23:30", true],
  [20, "Copper Street", "21:00", "22:00", false],
];
const day = (offset) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Copenhagen" })
  .format(new Date(Date.now() + offset * 86_400_000));

let failed = 0;
for (const [offset, act, start, end, tentative] of acts) {
  const response = await fetch(origin + "/api/bookings", {
    method: "POST",
    headers: { "content-type": "application/json", origin },
    body: JSON.stringify({
      action: "createBooking",
      data: {
        requestId: crypto.randomUUID(), date: day(offset), act, start, end, tentative,
        contactName: "Sample Contact", contactEmail: "sample@example.test", booker: "Sample Booker",
        fee: 150000, ticketPrice: 0, // øre
      },
    }),
  });
  if (!response.ok) failed += 1;
  console.log(response.status, act, response.ok ? "" : (await response.text()).slice(0, 200));
}
process.exitCode = failed ? 1 : 0;

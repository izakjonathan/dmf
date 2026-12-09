"use client";

import { useEffect, useState } from "react";
import { WorkspaceIcon } from "@/components/WorkspaceChrome";
import styles from "./control.module.css";
import ArtistDirectory from "./ArtistDirectory";
import IndividualLedger from "./IndividualLedger";
import { ControlSignOut } from "./SessionForms";
import {
  controlPermissions,
  type Directory,
  type DirectoryChange,
  type VenueMembership,
} from "./directory-model";

type Booking = {
  id: string;
  act: string;
  date: string;
  time: string;
  members: number;
  registered: number;
  fee: number;
  attendance: boolean;
  signed: boolean;
  paid: string;
  note: string;
};
const navigation = {
  Overview: "overview",
  Calendar: "calendar",
  Bookings: "calendar",
  Artists: "people",
  Contracts: "file",
  Payments: "wallet",
  Reports: "chart",
  Documents: "file",
  Settings: "settings",
} as const;
type Section = keyof typeof navigation;
const sections = Object.keys(navigation) as Section[];
const names = [
  "North Window Quartet",
  "Paper Lanterns",
  "The Midnight Assembly and Copenhagen Improvisation Collective",
  "Soft Current",
  "Blue Orchard",
  "Parallel Lines",
  "Sunday Static",
  "Amber Field",
];
const bookingStatuses = [
  "Lineup incomplete",
  "Attendance pending",
  "Signature pending",
  "Ready to pay",
  "Paid",
] as const;
const tabs = [
  "Overview",
  "Lineup",
  "Contracts",
  "Finance",
  "Activity",
] as const;
const seed: Booking[] = Array.from({ length: 24 }, (_, i) => ({
  id: "DEMO-" + (100 + i),
  act: names[i % 8],
  date: "2026-12-" + String(1 + Math.floor(i / 2)).padStart(2, "0"),
  time: i % 2 ? "22:00" : "19:30",
  members: 2 + (i % 4),
  registered: i % 5 === 0 ? 1 : 2 + (i % 4),
  fee: 1500 + (i % 4) * 750,
  attendance: i < 16,
  signed: i < 16 && i % 4 !== 0,
  paid: i < 8 && i % 4 !== 0 ? "2026-12-09" : "",
  note: "Synthetic booking; no live contact details.",
}));
const currency = new Intl.NumberFormat("da-DK", {
  style: "currency",
  currency: "DKK",
  maximumFractionDigits: 0,
});
const monthFormat = new Intl.DateTimeFormat("en-GB", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
const money = (n: number) => currency.format(n);
const dateLabel = (date: string) => date.split("-").reverse().join(".");
const status = (b: Booking) =>
  b.paid
    ? "Paid"
    : b.registered < b.members
      ? "Lineup incomplete"
      : !b.attendance
        ? "Attendance pending"
        : !b.signed
          ? "Signature pending"
          : "Ready to pay";

function BookingStatus({ booking }: { booking: Booking }) {
  const state = status(booking);
  return (
    <span className={styles.status} data-state={state}>
      {state}
    </span>
  );
}

export default function Workspace({
  scope,
  activeVenue,
  memberships,
}: {
  scope: string;
  activeVenue: VenueMembership;
  memberships: VenueMembership[];
}) {
  const permissions = controlPermissions(activeVenue.role);
  const bookingKey = "stagebook-control-demo-v2:" + scope;
  const ledgerKey = "stagebook-control-individual-v2:" + scope;
  const directoryUrl =
    "/control/directory?venue=" + encodeURIComponent(activeVenue.id);
  const [directory, setDirectory] = useState<Directory | null>(null);
  const [directoryError, setDirectoryError] = useState("");
  const [rows, setRows] = useState(seed);
  const [section, setSection] = useState<Section>("Overview");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("All");
  const [month, setMonth] = useState("2026-12");
  const [selected, setSelected] = useState<string[]>([]);
  const [draft, setDraft] = useState<Booking | null>(null);
  const [layout, setLayout] = useState("ledger");
  const [ready, setReady] = useState(false);
  const [reverse, setReverse] = useState(false);
  const [notice, setNotice] = useState("");
  const [calendarMode, setCalendarMode] = useState("Month");
  const [detailTab, setDetailTab] = useState<(typeof tabs)[number]>("Overview");
  const [sortKey, setSortKey] = useState<"date" | "act" | "fee">("date");

  async function refreshDirectory(signal?: AbortSignal) {
    try {
      const response = await fetch(directoryUrl, { cache: "no-store", signal });
      if (response.status === 401) {
        window.location.replace("/control");
        return;
      }
      if (response.status === 403) {
        setDirectory(null);
        throw Error();
      }
      if (!response.ok) throw Error();
      const records: Directory = await response.json();
      if (!signal?.aborted) {
        setDirectory(records);
        setDirectoryError("");
      }
    } catch {
      if (!signal?.aborted)
        setDirectoryError("Could not load the artist directory.");
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    void refreshDirectory(controller.signal);
    return () => controller.abort();
  }, [directoryUrl]);

  async function saveDirectory(change: DirectoryChange) {
    const response = await fetch(directoryUrl, {
      method: "POST",
      cache: "no-store",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(change),
    });
    if (response.status === 401) {
      window.location.replace("/control");
      throw Error("Sign in again to continue.");
    }
    if (!response.ok) {
      const result = await response.json().catch(() => ({}));
      throw Error(result.error || "Could not save the directory record.");
    }
    await refreshDirectory();
  }

  useEffect(() => {
    try {
      const saved = localStorage.getItem(bookingKey);
      if (saved) setRows(JSON.parse(saved));
    } catch {}
    setReady(true);
  }, [bookingKey]);
  useEffect(() => {
    if (ready) localStorage.setItem(bookingKey, JSON.stringify(rows));
  }, [bookingKey, rows, ready]);

  const isBookingView =
    section === "Overview" || section === "Bookings" || section === "Calendar";
  const ledger =
    section === "Contracts" || section === "Payments" || section === "Reports";
  const showBookingFilters = isBookingView || section === "Documents";
  const showMonth = showBookingFilters || ledger;
  const period = rows.filter((b) => !month || b.date.startsWith(month));
  const search = query.trim().toLowerCase();
  const visible = period
    .filter(
      (b) =>
        (b.act + " " + b.id).toLowerCase().includes(search) &&
        (filter === "All" || status(b) === filter),
    )
    .sort(
      (a, b) =>
        (reverse ? -1 : 1) *
        (sortKey === "fee"
          ? a.fee - b.fee
          : a[sortKey].localeCompare(b[sortKey])),
    );
  const attention = bookingStatuses
    .slice(0, 3)
    .map((state) => ({
      state,
      count: period.filter((booking) => status(booking) === state).length,
    }))
    .filter((item) => item.count > 0);
  const readyToPay = period.filter(
    (booking) => status(booking) === "Ready to pay",
  );
  const paid = period.filter((booking) => booking.paid);
  const readyTotal = readyToPay.reduce(
    (total, booking) => total + booking.fee,
    0,
  );
  const metrics = [
    {
      label: "Bookings",
      value: period.length,
      detail: month
        ? monthFormat.format(new Date(`${month}-01T12:00:00Z`))
        : "All dates",
    },
    {
      label: "Committed fees",
      value: money(period.reduce((total, booking) => total + booking.fee, 0)),
    },
    {
      label: "Ready to pay",
      value: money(readyTotal),
      detail: `${readyToPay.length} ${readyToPay.length === 1 ? "booking" : "bookings"}`,
      featured: readyToPay.length > 0,
    },
    {
      label: "Paid",
      value: money(paid.reduce((total, booking) => total + booking.fee, 0)),
      detail: `${paid.length} ${paid.length === 1 ? "booking" : "bookings"}`,
    },
  ];

  function navigate(next: Section, bookingFilter = "All") {
    setSection(next);
    setFilter(bookingFilter);
    setSelected([]);
    setQuery("");
    setNotice("");
  }
  function openBooking(booking: Booking) {
    setDetailTab("Overview");
    setDraft({ ...booking });
  }
  function save() {
    if (!permissions.editBookings) return;
    if (
      !draft ||
      !draft.act.trim() ||
      !draft.date ||
      draft.members < 1 ||
      draft.registered < 0 ||
      draft.registered > draft.members ||
      draft.fee < 0
    ) {
      setNotice("Check booking name, date, lineup and fee.");
      return;
    }
    const normalized =
      draft.registered !== draft.members || !draft.attendance
        ? { ...draft, signed: false, paid: "" }
        : draft;
    setRows((old) =>
      old.some((b) => b.id === draft.id)
        ? old.map((b) => (b.id === draft.id ? normalized : b))
        : [...old, normalized],
    );
    setDraft(null);
    setNotice("Demo booking saved.");
  }
  function add() {
    setNotice("");
    openBooking({
      id: "DEMO-" + crypto.randomUUID().slice(0, 8),
      act: "",
      date: "2026-12-15",
      time: "20:00",
      members: 1,
      registered: 0,
      fee: 0,
      attendance: false,
      signed: false,
      paid: "",
      note: "",
    });
  }
  function exportCsv() {
    const csv = [
      ["Demo ID", "Act", "Date", "Fee DKK", "Status", "Paid date"],
      ...visible.map((b) => [b.id, b.act, b.date, b.fee, status(b), b.paid]),
    ]
      .map((row) =>
        row
          .map(
            (value) =>
              '"' +
              String(value)
                .replace(/^[=+@-]/, "'$&")
                .replaceAll('"', '""') +
              '"',
          )
          .join(","),
      )
      .join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "stagebook-DEMO.csv";
    link.click();
    URL.revokeObjectURL(url);
  }

  const calendarMonth = month || "2026-12";
  const [year, mon] = calendarMonth.split("-").map(Number);
  const first = new Date(Date.UTC(year, mon - 1, 1));
  const offset = (first.getUTCDay() + 6) % 7;
  const days = new Date(Date.UTC(year, mon, 0)).getUTCDate();
  const shiftMonth = (delta: number) =>
    setMonth(
      new Date(Date.UTC(year, mon - 1 + delta, 1)).toISOString().slice(0, 7),
    );
  const calendar = (
    <div className={styles.monthGrid}>
      {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((day) => (
        <small key={day}>{day}</small>
      ))}
      {Array.from(
        { length: Math.ceil((offset + days) / 7) * 7 },
        (_, index) => {
          const day = index - offset + 1;
          const date = calendarMonth + "-" + String(day).padStart(2, "0");
          return (
            <article key={index} data-empty={day < 1 || day > days}>
              {day >= 1 && day <= days && (
                <>
                  <strong>{day}</strong>
                  {visible
                    .filter((b) => b.date === date)
                    .map((b) => (
                      <button key={b.id} onClick={() => openBooking(b)}>
                        <small>{b.time}</small>
                        {b.act}
                      </button>
                    ))}
                </>
              )}
            </article>
          );
        },
      )}
    </div>
  );

  function sortHeading(key: typeof sortKey, label: string) {
    const order =
      sortKey === key ? (reverse ? "descending" : "ascending") : "none";
    return (
      <th scope="col" aria-sort={order}>
        <button
          onClick={() => {
            setReverse(sortKey === key && !reverse);
            setSortKey(key);
          }}
        >
          {label}
          <span aria-hidden="true">
            {order === "none" ? "↕" : reverse ? "↓" : "↑"}
          </span>
        </button>
      </th>
    );
  }
  const bookingTable = visible.length ? (
    <>
      <div className={styles.mobileTableTools}>
        <label>
          <input
            aria-label="Select all bookings"
            type="checkbox"
            checked={visible.every((b) => selected.includes(b.id))}
            onChange={(event) =>
              setSelected(event.target.checked ? visible.map((b) => b.id) : [])
            }
          />{" "}
          Select all
        </label>
        <select
          aria-label="Sort bookings"
          value={`${sortKey}:${reverse}`}
          onChange={(event) => {
            const [key, descending] = event.target.value.split(":");
            if (key === "act" || key === "date" || key === "fee")
              setSortKey(key);
            setReverse(descending === "true");
          }}
        >
          <option value="date:false">Date · earliest</option>
          <option value="date:true">Date · latest</option>
          <option value="act:false">Act · A–Z</option>
          <option value="act:true">Act · Z–A</option>
          <option value="fee:false">Fee · lowest</option>
          <option value="fee:true">Fee · highest</option>
        </select>
      </div>
      <div
        className={`${styles.tableWrap} ${styles.bookingTable}`}
        tabIndex={0}
        aria-label="Booking register"
      >
        <table role="table">
          <thead>
            <tr>
              <th scope="col">
                <input
                  aria-label="Select visible records"
                  type="checkbox"
                  checked={visible.every((b) => selected.includes(b.id))}
                  onChange={(event) =>
                    setSelected(
                      event.target.checked ? visible.map((b) => b.id) : [],
                    )
                  }
                />
              </th>
              {sortHeading("act", "Act")}
              {sortHeading("date", "Performance")}
              <th scope="col">Status</th>
              <th scope="col">Lineup</th>
              {sortHeading("fee", "Fee")}
              <th scope="col">Paid date</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((b) => (
              <tr role="row" key={b.id} data-selected={selected.includes(b.id)}>
                <td>
                  <input
                    aria-label={"Select " + b.id}
                    type="checkbox"
                    checked={selected.includes(b.id)}
                    onChange={(event) =>
                      setSelected((old) =>
                        event.target.checked
                          ? [...old, b.id]
                          : old.filter((id) => id !== b.id),
                      )
                    }
                  />
                </td>
                <td>
                  <button className={styles.act} onClick={() => openBooking(b)}>
                    {b.act}
                    <small>{b.id}</small>
                  </button>
                </td>
                <td>
                  {dateLabel(b.date)}
                  <small className={styles.cellMeta}>{b.time}</small>
                </td>
                <td>
                  <BookingStatus booking={b} />
                </td>
                <td data-label="Lineup">
                  {b.registered}/{b.members}
                </td>
                <td data-label="Fee">{money(b.fee)}</td>
                <td data-label={b.paid ? "Paid" : undefined}>
                  {b.paid ? dateLabel(b.paid) : "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  ) : (
    <p className={styles.empty}>No bookings match these filters.</p>
  );

  const board = (
    <div className={styles.board}>
      {Array.from(
        new Set(
          visible.map((b) => (section === "Calendar" ? b.date : status(b))),
        ),
      ).map((group) => (
        <section key={group}>
          <h3>{section === "Calendar" ? dateLabel(group) : group}</h3>
          {visible
            .filter(
              (b) => (section === "Calendar" ? b.date : status(b)) === group,
            )
            .map((b) => (
              <button key={b.id} onClick={() => openBooking(b)}>
                <small>
                  {b.time} · {b.id}
                </small>
                <b>{b.act}</b>
                <BookingStatus booking={b} />
                <span>{money(b.fee)}</span>
              </button>
            ))}
        </section>
      ))}
      {!visible.length && (
        <p className={styles.empty}>No bookings match these filters.</p>
      )}
    </div>
  );

  const filters = (
    <div className={styles.toolbar}>
      {section !== "Settings" && (
        <label className={styles.search}>
          <WorkspaceIcon name="search" />
          <input
            aria-label={
              section === "Artists" ? "Search artists" : "Search bookings"
            }
            placeholder={
              section === "Artists"
                ? "Search musicians or bands"
                : ledger
                  ? "Search act, performer or reference"
                  : "Search act or reference"
            }
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
      )}
      {showBookingFilters && (
        <>
          <select
            aria-label="Booking status"
            value={filter}
            onChange={(event) => {
              setFilter(event.target.value);
              setSelected([]);
            }}
          >
            <option value="All">All statuses</option>
            {bookingStatuses.map((state) => (
              <option key={state}>{state}</option>
            ))}
          </select>
          <button onClick={exportCsv}>Export bookings CSV</button>
        </>
      )}
    </div>
  );

  return (
    <div className={styles.shell} data-control-workspace="">
      <aside className={styles.sidebar}>
        <div className={styles.identity}>
          <strong className={styles.wordmark}>
            stagebook<span>.</span>
          </strong>
          <span>Control Center</span>
        </div>
        <nav aria-label="Control Center">
          {sections.map((item) => (
            <button
              key={item}
              aria-current={section === item ? "page" : undefined}
              onClick={() => navigate(item)}
            >
              <WorkspaceIcon name={navigation[item]} />
              {item}
            </button>
          ))}
        </nav>
        <footer className={styles.sidebarFooter}>
          {memberships.length > 1 ? (
            <label>
              Venue{" "}
              <select
                aria-label="Venue"
                value={activeVenue.id}
                onChange={(event) =>
                  window.location.assign(
                    "/control?venue=" + encodeURIComponent(event.target.value),
                  )
                }
              >
                {memberships.map((item) => (
                  <option value={item.id} key={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <strong>{activeVenue.name}</strong>
          )}
          <small>
            {activeVenue.role === "admin"
              ? "Administrator"
              : activeVenue.role === "booker"
                ? "Booker"
                : "Finance"}
          </small>
          <div>
            <a href="/">
              Stagebook Mobile <WorkspaceIcon name="arrow" />
            </a>
            <ControlSignOut />
          </div>
        </footer>
      </aside>
      <main className={styles.main}>
        <header className={styles.pageHeader}>
          <div>
            <h1>{section}</h1>
            {section === "Overview" && (
              <p>Bookings and payments in this workspace are simulations.</p>
            )}
          </div>
          <div className={styles.headerActions}>
            {showMonth && (
              <label className={styles.monthControl}>
                <span>Reporting month</span>
                <input
                  aria-label="Reporting month"
                  type="month"
                  value={month}
                  onChange={(event) => setMonth(event.target.value)}
                />
              </label>
            )}
            {permissions.editBookings && isBookingView && (
              <button className={styles.primary} onClick={add}>
                + New booking
              </button>
            )}
          </div>
        </header>
        {notice && !draft && (
          <p className={styles.notice} role="status">
            {notice}
          </p>
        )}
        {section === "Overview" && (
          <div className={styles.metrics} aria-label="Booking totals">
            {metrics.map((metric) => (
              <article
                key={metric.label}
                data-featured={metric.featured || undefined}
              >
                <small>{metric.label}</small>
                <b>{metric.value}</b>
                {metric.detail && <small>{metric.detail}</small>}
              </article>
            ))}
          </div>
        )}
        {isBookingView ? (
          <div
            className={`${styles.dashboard} ${section === "Overview" ? styles.overview : ""}`}
          >
            {section === "Overview" && (
              <section
                className={styles.attention}
                aria-labelledby="control-attention"
              >
                <h2 id="control-attention">Needs attention</h2>
                {attention.length ? (
                  <ul>
                    {attention.map((item) => (
                      <li key={item.state}>
                        <button
                          onClick={() => navigate("Bookings", item.state)}
                        >
                          <span>
                            <b>{item.state}</b>
                            <small>
                              {item.count}{" "}
                              {item.count === 1 ? "booking" : "bookings"}
                            </small>
                          </span>
                          <WorkspaceIcon name="arrow" />
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p>No bookings need attention in this period.</p>
                )}
              </section>
            )}
            <section
              className={styles.register}
              aria-labelledby="control-register"
            >
              <header className={styles.listHead}>
                <div>
                  <h2 id="control-register">
                    {section === "Calendar"
                      ? "Running order"
                      : "Booking register"}
                  </h2>
                  <small>
                    {visible.length}{" "}
                    {visible.length === 1 ? "booking" : "bookings"}
                    {selected.length ? ` · ${selected.length} selected` : ""}
                  </small>
                </div>
                {section !== "Calendar" && (
                  <div className={styles.segments} aria-label="Booking view">
                    <button
                      aria-pressed={layout === "ledger"}
                      onClick={() => setLayout("ledger")}
                    >
                      List
                    </button>
                    <button
                      aria-pressed={layout === "board"}
                      onClick={() => setLayout("board")}
                    >
                      Board
                    </button>
                  </div>
                )}
              </header>
              {filters}
              {section === "Calendar" && (
                <div className={styles.calendarTools}>
                  <button onClick={() => shiftMonth(-1)}>← Previous</button>
                  <strong>{monthFormat.format(first)}</strong>
                  <button onClick={() => shiftMonth(1)}>Next →</button>
                  <button
                    onClick={() =>
                      setCalendarMode(
                        calendarMode === "Month" ? "Agenda" : "Month",
                      )
                    }
                  >
                    {calendarMode === "Month" ? "Agenda view" : "Month view"}
                  </button>
                </div>
              )}
              {section === "Calendar" && calendarMode === "Month"
                ? calendar
                : layout === "board" || section === "Calendar"
                  ? board
                  : bookingTable}
            </section>
          </div>
        ) : (
          <>
            {section !== "Settings" && filters}
            {ledger ? (
              <IndividualLedger
                key={section}
                storageKey={ledgerKey}
                profiles={directory?.musicians || []}
                permissions={permissions}
                bookings={rows}
                mode={section}
                query={query}
                month={month}
              />
            ) : null}
            {section === "Artists" && (
              <>
                {directoryError && (
                  <p role="alert" className={styles.notice}>
                    {directoryError}{" "}
                    <button onClick={() => void refreshDirectory()}>
                      Retry
                    </button>
                  </p>
                )}
                {directory ? (
                  <ArtistDirectory
                    directory={directory}
                    editable={permissions.editDirectory}
                    onSave={saveDirectory}
                    bookings={rows}
                    query={query}
                    onBooking={(id) => {
                      const booking = rows.find((row) => row.id === id);
                      if (booking) openBooking(booking);
                    }}
                  />
                ) : (
                  !directoryError && (
                    <p role="status" className={styles.empty}>
                      Loading artist directory…
                    </p>
                  )
                )}
              </>
            )}
            {section === "Documents" && (
              <article className={styles.panel}>
                <h2>Demo document register</h2>
                <ul className={styles.documentList}>
                  {visible
                    .filter((b) => b.signed)
                    .map((b) => (
                      <li key={b.id}>
                        <button onClick={() => openBooking(b)}>
                          <WorkspaceIcon name="file" />
                          <span>
                            <b>{b.act}</b>
                            <small>{b.id} · Simulated agreement</small>
                          </span>
                          <WorkspaceIcon name="arrow" />
                        </button>
                      </li>
                    ))}
                </ul>
              </article>
            )}
            {section === "Settings" && (
              <article className={styles.panel}>
                <h2>Sandbox preferences</h2>
                <p>
                  Booking and payment simulations are saved in this browser.
                </p>
                {permissions.resetDemo && (
                  <button
                    onClick={() => {
                      if (confirm("Reset your demo bookings and payments?")) {
                        setRows(seed);
                        setSelected([]);
                        localStorage.removeItem(ledgerKey);
                      }
                    }}
                  >
                    Reset demo data
                  </button>
                )}
              </article>
            )}
          </>
        )}
      </main>
      {draft && (
        <div className={styles.overlay}>
          <form
            className={styles.drawer}
            aria-label="Booking details"
            onSubmit={(event) => {
              event.preventDefault();
              save();
            }}
          >
            <header>
              <div>
                <small>{draft.id} · Demo booking</small>
                <h2>{draft.act || "New booking"}</h2>
              </div>
              <button
                type="button"
                onClick={() => {
                  setDraft(null);
                  setNotice("");
                }}
                aria-label="Close booking"
              >
                <WorkspaceIcon name="close" />
              </button>
            </header>
            {draft.act && (
              <div>
                <BookingStatus booking={draft} />
              </div>
            )}
            <div className={styles.detailTabs}>
              {tabs.map((tab) => (
                <button
                  type="button"
                  key={tab}
                  aria-pressed={detailTab === tab}
                  onClick={() => setDetailTab(tab)}
                >
                  {tab}
                </button>
              ))}
            </div>
            {detailTab === "Activity" && (
              <p>
                Current demo status: {status(draft)}. No external actions or
                audit events recorded.
              </p>
            )}
            {detailTab === "Finance" && (
              <p>Actual paid date: {draft.paid || "Not recorded"}</p>
            )}
            {(
              [
                {
                  key: "act",
                  label: "Act name",
                  tab: "Overview",
                  type: "text",
                },
                {
                  key: "date",
                  label: "Performance date",
                  tab: "Overview",
                  type: "date",
                },
                {
                  key: "time",
                  label: "Start time",
                  tab: "Overview",
                  type: "time",
                },
                { key: "note", label: "Notes", tab: "Overview", type: "text" },
                {
                  key: "members",
                  label: "Expected musicians",
                  tab: "Lineup",
                  type: "number",
                },
                {
                  key: "registered",
                  label: "Registered musicians",
                  tab: "Lineup",
                  type: "number",
                },
                {
                  key: "fee",
                  label: "Fee (DKK)",
                  tab: "Finance",
                  type: "number",
                },
              ] as const
            )
              .filter((field) => field.tab === detailTab)
              .map(({ key, label, type }) => (
                <label key={key}>
                  {label}
                  <input
                    required={key !== "note"}
                    type={type}
                    min={key === "members" ? 1 : 0}
                    value={draft[key]}
                    readOnly={!permissions.editBookings}
                    onChange={(event) =>
                      setDraft({
                        ...draft,
                        [key]:
                          type === "number"
                            ? Number(event.target.value)
                            : event.target.value,
                      })
                    }
                  />
                </label>
              ))}
            {detailTab === "Lineup" && (
              <label>
                <input
                  type="checkbox"
                  disabled={!permissions.editBookings}
                  checked={draft.attendance}
                  onChange={(event) =>
                    setDraft({
                      ...draft,
                      attendance: event.target.checked,
                      signed: event.target.checked && draft.signed,
                      paid: event.target.checked ? draft.paid : "",
                    })
                  }
                />{" "}
                Attendance confirmed (demo)
              </label>
            )}
            {detailTab === "Contracts" && (
              <label>
                <input
                  type="checkbox"
                  disabled={
                    !permissions.editBookings ||
                    !draft.attendance ||
                    draft.registered !== draft.members
                  }
                  checked={draft.signed}
                  onChange={(event) =>
                    setDraft({
                      ...draft,
                      signed: event.target.checked,
                      paid: event.target.checked ? draft.paid : "",
                    })
                  }
                />{" "}
                Signed (demo)
              </label>
            )}
            {notice && <p role="alert">{notice}</p>}
            {permissions.editBookings && (
              <button className={styles.primary} type="submit">
                Save demo booking
              </button>
            )}
          </form>
        </div>
      )}
    </div>
  );
}

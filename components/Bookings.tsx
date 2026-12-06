"use client";
import { RevealSensitive } from "./RevealSensitive";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  bookingOverview,
  bookingRegistrationClosed,
  signingDeadline,
  type Booking,
  type BookingMail,
} from "@/lib/bookings";
import { AttendanceEditor } from "./AttendanceEditor";
import { PerformanceOverview } from "./PerformanceOverview";
import { WorkflowHint } from "./WorkflowHint";
import { DeskHeading, WorkspaceIcon } from "./WorkspaceChrome";
import {
  bookingActionLabels,
  bookingDestination,
  bookingMailStatus,
  mailIssueText,
  bookingInvitationProgress,
  venueNextStep,
  workbenchGroups,
} from "@/lib/workflow-copy";
import { money, tariffWarning, today } from "@/lib/model";
const dateHeading = new Intl.DateTimeFormat("en-GB", {
  weekday: "short",
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

function bookingDate(date: string) {
  const [year, month, day] = date.split("-");
  return `${day}/${month}/${year}`;
}
type View = ReturnType<typeof bookingOverview>[number] & {
  link: string;
  contactLink: string;
};
type Account = {
  memberId: string;
  name: string;
  email: string;
  registration?: string;
  account?: string;
  iban?: string;
  mobilePayNumber?: string;
  payee?: string;
  cvr?: string;
};
async function request(body?: object, query = "") {
  const response = await fetch(
    "/api/bookings" + query,
    body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : undefined,
  );
  const result = await response.json();
  if (!response.ok) throw Error(result.error || "Please try again.");
  return result;
}
export default function Bookings({
  payments = false,
  contracts = false,
  focusBooking: linkedBooking = "",
  onPaid,
}: {
  payments?: boolean;
  contracts?: boolean;
  focusBooking?: string;
  onPaid?: () => void;
}) {
  const [bookings, setBookings] = useState<View[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [selectedDate, setSelectedDate] = useState("");
  const [bookingView, setBookingView] = useState<"workbench" | "calendar">(
    "workbench",
  );
  const [past, setPast] = useState(false);
  const [management, setManagement] = useState(true);
  const [employee, setEmployee] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [sheet, setSheet] = useState("");
  const [accounts, setAccounts] = useState<Record<string, Account[]>>({});
  const [selected, setSelected] = useState<string[]>([]);
  const [filter, setFilter] = useState(
    linkedBooking && payments ? "Ready to pay" : "Pending",
  );
  const [bookingSelection, setBookingSelection] = useState("");
  const [paymentSelection, setPaymentSelection] = useState("");
  const [reviewingPayments, setReviewingPayments] = useState(false);
  const paymentAccess = useRef(0);
  const desk = useRef<HTMLElement>(null);
  const bookingReturn = useRef<HTMLElement>(null);
  const paymentReturn = useRef<HTMLElement>(null);

  function focusDesk(selector: string, fallback?: HTMLElement | null) {
    requestAnimationFrame(() => {
      const match = selector.split(",").map((query) =>
        Array.from(desk.current?.querySelectorAll<HTMLElement>(query.trim()) ?? [])
          .find((element) => element.getClientRects().length > 0),
      ).find(Boolean);
      const target = match ?? fallback;
      target?.focus({ preventScroll: true });
      if (target && match === target) target.scrollIntoView({ block: "nearest" });
    });
  }
  function hideAccounts() {
    paymentAccess.current++;
    setAccounts({});
  }
  function closePayment() {
    hideAccounts();
    setPaymentSelection("");
    requestAnimationFrame(() => {
      if (paymentReturn.current?.isConnected) paymentReturn.current.focus();
      else focusDesk("[data-payment-return]");
    });
  }
  function changePaymentFilter(next: string) {
    hideAccounts();
    setPaymentSelection("");
    setReviewingPayments(false);
    setFilter(next);
  }
  const requestGeneration = useRef(0);
  const saving = useRef(false);
  const bookingRequest = useRef("");
  const [updated, setUpdated] = useState("");
  const [refreshingInvitation, setRefreshingInvitation] = useState("");
  async function refreshInvitation(id: string) {
    if (refreshingInvitation || saving.current) return;
    setRefreshingInvitation(id);
    setError("");
    try {
      await load();
    } finally {
      setRefreshingInvitation("");
    }
  }
  const [feeDraft, setFeeDraft] = useState({ date: "", fee: 0 });
  const feeWarning = tariffWarning(feeDraft.date, feeDraft.fee);
  const load = useCallback(async () => {
    if (saving.current) return;
    const generation = ++requestGeneration.current;
    try {
      const result = await request();
      if (generation !== requestGeneration.current) return;
      setBookings(result.bookings);
      paymentAccess.current++;
      setAccounts({});
      const ready = new Set<string>(
        result.bookings.flatMap((b: View) =>
          b.members
            .filter((m) => m.status === "Ready to pay")
            .map((m) => b.id + ":" + m.id),
        ),
      );
      setSelected((current) => current.filter((key) => ready.has(key)));
      setUpdated(
        new Date().toLocaleTimeString("en-DK", {
          hour: "2-digit",
          minute: "2-digit",
        }),
      );
      setSheet(result.sheet || "");
    } catch (e) {
      if (generation === requestGeneration.current)
        setError((e as Error).message);
    } finally {
      setLoaded(true);
    }
  }, []);
  useEffect(() => {
    const savedDate = sessionStorage.getItem("stagebook-booking-date");
    const savedEmployee = sessionStorage.getItem("stagebook-employee");
    if (savedDate) {
      setSelectedDate(savedDate);
      setPast(savedDate < today());
    }
    if (savedEmployee) setEmployee(savedEmployee);
    void load();
    const refresh = () => {
      if (!document.hidden) void load();
    };
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [load]);
  const bookingDesk = !payments && !contracts && !linkedBooking && bookingView === "workbench";
  const bookingQueue = bookingDesk ? workbenchGroups(bookings) : [];
  const firstBooking = bookingQueue.find((row) => row.group === "blockers")
    ?? bookingQueue.find((row) => row.group === "venue")
    ?? bookingQueue[0];
  const focusBooking = linkedBooking || (bookingDesk ? bookingSelection || firstBooking?.booking.id || "" : "");
  const focusedDate = bookings.find((booking) => booking.id === focusBooking)?.date;
  const viewDate = focusBooking ? focusedDate || "" : selectedDate;
  const calendarVisible = Boolean(focusBooking) || bookingView === "calendar";
  useEffect(() => {
    if (!linkedBooking || !focusedDate || payments || contracts) return;
    if (location.hash === "#confirm-performance") {
      // The focused screen already shows the form. Start at its heading, not halfway down it.
      const frame = requestAnimationFrame(() => {
        desk.current?.querySelector<HTMLElement>("[data-booking-heading]")?.focus({ preventScroll: true });
        window.scrollTo(0, 0);
      });
      return () => cancelAnimationFrame(frame);
    }
    if (location.hash !== "#booking-details") return;
    const details = document.getElementById("booking-details");
    if (!(details instanceof HTMLDetailsElement)) return;
    details.open = true;
    const summary = details.querySelector("summary");
    summary?.focus();
    summary?.scrollIntoView({ block: "nearest" });
  }, [linkedBooking, focusedDate, payments, contracts]);

  function openBooking(id: string, trigger: HTMLElement) {
    bookingReturn.current = trigger;
    setManagement(true);
    setBookingSelection(id);
    focusDesk("[data-booking-heading]");
  }
  function closeBooking() {
    setBookingSelection("");
    requestAnimationFrame(() => bookingReturn.current?.focus());
  }
  function chooseDate(date: string) {
    setSelectedDate(date);
    sessionStorage.setItem("stagebook-booking-date", date);
  }
  async function act(action: string, id?: string, data?: unknown) {
    if (saving.current) return;
    saving.current = true;
    requestGeneration.current++;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result =
        action === "link" || action === "contactLink"
          ? {
              link: bookings.find((booking) => booking.id === id)?.[
                action === "link" ? "link" : "contactLink"
              ],
            }
          : await request({ action, id, data });
      if (action === "createBooking") bookingRequest.current = "";
      if (result.bookingDate) {
        setPast(result.bookingDate < today());
        chooseDate(result.bookingDate);
        setBookingView("calendar");
        setManagement(true);
      }
      if (result.bookings) {
        setBookings(result.bookings);
        setUpdated(
          new Date().toLocaleTimeString("en-DK", {
            hour: "2-digit",
            minute: "2-digit",
          }),
        );
      }
      if (result.link) {
        const url = location.origin + result.link;
        try {
          await navigator.clipboard.writeText(url);
          setNotice(
            {
              link: "Musician registration link copied.",
              contactLink: "Private band contact link copied.",
              staffLink:
                "Staff link copied. Share it with the named staff member only.",
              signingLink: "Signing link copied.",
              receiptLink: "Signed contract link copied.",
            }[action] || "Link copied.",
          );
        } catch {
          setNotice(url);
        }
      } else
        setNotice(
          result.message ||
            result.warning ||
            (result.delivery?.failed
              ? "Saved. Some emails need attention below."
              : {
                  correctBooking:
                    "Booking reopened. Review the corrected terms before issuing new contracts.",
                  issueContracts:
                    "Contracts queued. Check email status for delivery.",
                  approve:
                    "Company signature saved. Check email status for each signing request.",
                  resendInvitation:
                    "Current invitation queued for the next email run.",
                  reissue:
                    "New signing link created. Check email status for delivery.",
                  attendance: "Performance recorded.",
                  resolveException: "Performance exception closed.",
                  attendanceDate: "Night confirmed.",
                  paid: "Processed payments recorded.",
                  sync: "Bookings updated from Google Sheets.",
                  retry:
                    "Email retry completed. Check email status for delivery.",
                }[action] || "Saved."),
        );
      if (action === "attendance" && id === focusBooking)
        focusDesk("[data-attendance-recorded]");
      if (action === "paid") {
        setSelected([]);
        setReviewingPayments(false);
        setPaymentSelection("");
        hideAccounts();
        focusDesk("[data-payment-return]", paymentReturn.current);
        onPaid?.();
      }
      return true;
    } catch (e) {
      setError((e as Error).message);
      if (action === "attendance" && id === focusBooking)
        focusDesk("[data-booking-error]");
      return false;
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }
  async function showAccounts(id: string, disclosure: HTMLElement | null) {
    const access = ++paymentAccess.current;
    setBusy(true);
    setError("");
    try {
      const result = await request(undefined, "?accounts=" + id);
      if (disclosure?.isConnected && paymentAccess.current === access)
        setAccounts((current) => ({ ...current, [id]: result.accounts }));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const days = Array.from(
    new Set(
      bookings
        .filter((b) => (past ? b.date < today() : b.date >= today()))
        .map((b) => b.date),
    ),
  ).sort();
  if (past) days.reverse();
  const dated = bookings
    .filter(
      (b) =>
        b.date === viewDate && (!focusBooking || focusBooking === b.id),
    )
    .sort((a, b) =>
      (a.performance?.start || "99:99").localeCompare(
        b.performance?.start || "99:99",
      ),
    );
  const scopedBookings =
    payments && focusBooking
      ? bookings.filter((booking) => booking.id === focusBooking)
      : bookings;
  const obligations = scopedBookings.flatMap((booking) =>
    booking.members.map((member) => ({
      booking,
      member,
      key: booking.id + ":" + member.id,
    })),
  );
  const unregistered = scopedBookings
    .filter((b) => !b.cancelled)
    .map((b) => ({
      booking: b,
      missing: b.performance
        ? Math.max(0, b.expectedMembers - b.members.length)
        : 0,
    }))
    .filter((entry) => entry.missing > 0);
  const missingCost = unregistered.reduce(
    (sum, { booking, missing }) => sum + booking.fee * missing,
    0,
  );
  const unconfirmedLineups = scopedBookings.filter(
    (b) => !b.cancelled && !b.performance,
  ).length;
  const pendingCost = obligations
    .filter(
      (o) => !["Paid", "Cancelled", "Artist absent"].includes(o.member.status),
    )
    .reduce((sum, o) => sum + o.member.amount, missingCost);
  const readyCost = obligations
    .filter(({ member }) => member.status === "Ready to pay")
    .reduce((sum, { member }) => sum + member.amount, 0);
  const showUnregistered =
    ["Pending", "Needs attention", "Overdue"].includes(filter) &&
    unregistered.length > 0;
  const filtered = obligations.filter(({ booking, member }) =>
    filter === "Paid"
      ? member.status === "Paid"
      : filter === "Ready to pay"
        ? member.status === "Ready to pay"
        : filter === "Overdue"
          ? !["Paid", "Cancelled", "Artist absent"].includes(member.status) &&
            booking.dueOn < today()
          : filter === "Needs attention"
            ? !["Ready to pay", "Paid", "Cancelled"].includes(member.status)
            : !["Paid", "Cancelled"].includes(member.status),
  );
  const groups = bookings
    .map((booking) => ({
      booking,
      rows: filtered.filter((row) => row.booking.id === booking.id),
    }))
    .filter((group) => group.rows.length)
    .sort(
      (a, b) =>
        a.booking.dueOn.localeCompare(b.booking.dueOn) ||
        a.booking.act.localeCompare(b.booking.act),
    );
  const activePayment = paymentSelection
    ? groups.find(({ booking }) => booking.id === paymentSelection)
    : groups[0];
  const reviewOpen = reviewingPayments && selected.length > 0;

  function openBookingDetails(trigger: HTMLElement) {
    const details = trigger.closest("article")?.querySelector<HTMLDetailsElement>("details.booking-details");
    if (details) {
      details.open = true;
      details.querySelector("summary")?.focus();
    }
  }

  function openPerformanceExceptions(trigger: HTMLElement) {
    const exceptions = trigger.closest("article")?.querySelector<HTMLDetailsElement>(".booking-attendance-details");
    if (!exceptions) return;
    const outer = exceptions.closest<HTMLDetailsElement>(".booking-details");
    if (outer) outer.open = true;
    exceptions.open = true;
    const summary = exceptions.querySelector("summary");
    summary?.focus();
    summary?.scrollIntoView({ block: "nearest" });
  }

  function confirmFullLineup(booking: View, by: string) {
    void act("attendance", booking.id, {
      by,
      members: booking.members.map(({ id }) => ({ id, status: "played" })),
    });
  }

  function nextAction(booking: View) {
    const { action } = booking.workflow;
    if (action === "sign")
      return (
        <a className="secondary" href={bookingDestination(booking.id, action)}>
          {bookingActionLabels[action]}
        </a>
      );
    if (action === "pay")
      return (
        <a className="secondary" href={bookingDestination(booking.id, action)}>
          {bookingActionLabels[action]}
        </a>
      );
    if (action === "issue")
      return (
        <button
          disabled={busy}
          onClick={() => void act("issueContracts", booking.id)}
        >
          {bookingActionLabels[action]}
        </button>
      );
    if (action === "confirm")
      return (
        <details
          className="booking-confirm-step"
          id={focusBooking === booking.id ? "confirm-performance" : undefined}
          open={focusBooking === booking.id || undefined}
        >
          <summary className="secondary">{bookingActionLabels[action]}</summary>
          <form
            className="booking-confirm-form"
            onSubmit={(event) => {
              const fields = values(event);
              confirmFullLineup(booking, String(fields.by || "").trim());
            }}
          >
            <label>
              Your name
              <input name="by" required minLength={2} defaultValue={employee} />
            </label>
            <button disabled={busy}>Confirm everyone played</button>
          </form>
          <button
            type="button"
            className="link"
            onClick={(event) => openPerformanceExceptions(event.currentTarget)}
          >
            Record a different lineup or issue
          </button>
        </details>
      );
    if (action === "details")
      return (
        <button
          className="secondary"
          onClick={(event) => openBookingDetails(event.currentTarget)}
        >
          {bookingActionLabels[action]}
        </button>
      );
    return null;
  }

  const singleBookingLink = Boolean(linkedBooking && !payments && !contracts);
  const showingFocusedBooking = Boolean(focusBooking && !payments && !contracts);
  const attendanceRecordedInView =
    showingFocusedBooking && notice === "Performance recorded.";

  function attendanceExceptions(booking: View) {
    if (booking.cancelled || booking.sourceError || booking.date > today() ||
        booking.members.some((member) => member.paymentId)) return null;
    return (
      <details className="booking-form booking-attendance-details">
        <summary>{booking.confirmedAt ? "Correct performance confirmation" : "Record performance exceptions"}</summary>
        <form onSubmit={(event) => {
          const fields = values(event);
          void act("attendance", booking.id, {
            by: fields.by,
            note: fields.note,
            members: booking.members.map(({ id }) => ({ id, status: fields[id] })),
          });
        }}>
          {booking.members.map((member) => (
            <label key={member.id}>
              {member.name}
              <select name={member.id} defaultValue={member.attendance || "played"}>
                <option value="played">Played as agreed</option>
                <option value="absent">Absent</option>
                <option value="issue">Performance issue</option>
              </select>
            </label>
          ))}
          <label>
            What changed?
            <textarea name="note" rows={2} defaultValue={booking.attendanceNote} maxLength={2000}
              required={booking.members.length !== booking.expectedMembers} />
          </label>
          <label>
            Your name
            <input name="by" autoComplete="name" required minLength={2} maxLength={300} defaultValue={employee} />
          </label>
          <button type="submit" disabled={busy}>Save performance confirmation</button>
        </form>
      </details>
    );
  }

  function values(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    return Object.fromEntries(new FormData(event.currentTarget));
  }
  return (
    <section
      ref={desk}
      className={
        payments || contracts
          ? "booking-workspace"
          : "booking-workspace bookings-screen"
      }
      data-desk-open={bookingDesk && bookingSelection ? "true" : undefined}
      data-record-link={singleBookingLink || undefined}
      aria-label={payments ? "Pending payments" : "Bookings"}
    >
      {singleBookingLink && (
        <a className="performance-back" href="/">
          <span aria-hidden="true">←</span> Bookings
        </a>
      )}
      {error && (
        <p className="error" role="alert" data-booking-error tabIndex={-1}>
          {error}
        </p>
      )}
      {notice && !attendanceRecordedInView && (
        <p className="banner" role="status">
          {notice}
        </p>
      )}
      {!loaded && (payments || contracts || (calendarVisible && !bookingDesk)) && (
        <p role="status">Loading bookings…</p>
      )}
      {linkedBooking && !singleBookingLink && (
        <p className="booking-focus-links">
          {payments && focusedDate && (
            <a href={bookingDestination(focusBooking)}>Back to this booking</a>
          )}
          <a href="/">
            {payments && focusedDate ? "All bookings" : "Back to all bookings"}
          </a>
        </p>
      )}
      {loaded && linkedBooking && !focusedDate && (
        <p className="panel">This booking is unavailable.</p>
      )}
      {contracts ? (
        <>
          <h2>Booking contracts</h2>
          {bookings
            .filter(
              (booking) =>
                !booking.cancelled &&
                booking.approvedVersion !== booking.version,
            )
            .map((booking) => (
              <div className="invite-row" key={booking.id}>
                <span>
                  <strong>{booking.act}</strong> · {bookingDate(booking.date)} ·{" "}
                  {booking.contractStatus}
                </span>
                {!booking.sourceError &&
                  booking.artistFirst &&
                  booking.performance &&
                  booking.members.length === booking.expectedMembers &&
                  booking.fee > 0 &&
                  booking.contractsVersion !== booking.version && (
                    <button
                      className="secondary"
                      disabled={busy}
                      onClick={() => void act("issueContracts", booking.id)}
                    >
                      Issue signing requests
                    </button>
                  )}
                {!booking.sourceError && booking.workflow.action === "sign" && (
                  <a
                    className="link"
                    href={bookingDestination(booking.id, "sign")}
                  >
                    {bookingActionLabels.sign}
                  </a>
                )}
              </div>
            ))}
        </>
      ) : !payments ? (
        <>
          {!linkedBooking && (
            <div className="booking-command-bar desk-command">
              <DeskHeading title="Bookings" />
              <div className="booking-actions">
                <details className="booking-create">
                  <summary className="button">
                    <span aria-hidden="true">+</span> New booking
                  </summary>
                  <form
                    onSubmit={(event) => {
                      const form = event.currentTarget;
                      const fields = values(event);
                      bookingRequest.current ||= crypto.randomUUID();
                      void act("createBooking", undefined, {
                        ...fields,
                        requestId: bookingRequest.current,
                        fee: Math.round(Number(fields.fee) * 100),
                        ticketPrice: Math.round(
                          Number(fields.ticketPrice) * 100,
                        ),
                      }).then((saved) => {
                        if (saved) {
                          form.reset();
                          const disclosure = form.closest("details");
                          if (disclosure) disclosure.open = false;
                          setFeeDraft({ date: "", fee: 0 });
                        }
                      });
                    }}
                  >
                    <div className="grid">
                      <label>
                        Performance date
                        <input
                          name="date"
                          type="date"
                          required
                          onChange={(event) =>
                            setFeeDraft({
                              ...feeDraft,
                              date: event.currentTarget.value,
                            })
                          }
                        />
                      </label>
                      <label>
                        Artist or band
                        <input name="act" required maxLength={300} />
                      </label>
                      <label>
                        Contact name
                        <input name="contactName" required maxLength={300} />
                      </label>
                      <label>
                        Contact email
                        <input
                          name="contactEmail"
                          type="email"
                          required
                          maxLength={254}
                        />
                      </label>
                      <label>
                        Contact phone (optional)
                        <input name="contactPhone" type="tel" maxLength={50} />
                      </label>
                      <label>
                        Responsible booker
                        <input name="booker" required maxLength={300} />
                      </label>
                      <label>
                        Fee per musician (DKK)
                        <input
                          name="fee"
                          onChange={(event) =>
                            setFeeDraft({
                              ...feeDraft,
                              fee: Math.round(
                                event.currentTarget.valueAsNumber * 100,
                              ),
                            })
                          }
                          type="number"
                          min="0.01"
                          max={1000000}
                          step="0.01"
                          required
                        />
                      </label>
                      <label>
                        Ticket price (DKK)
                        <input
                          name="ticketPrice"
                          type="number"
                          min="0"
                          max={1000000}
                          step="0.01"
                          required
                        />
                      </label>
                    </div>
                    {feeWarning && (
                      <p role="status" className="fine">
                        {feeWarning}
                      </p>
                    )}
                    <button disabled={busy}>Save booking</button>
                  </form>
                </details>
                <button
                  type="button"
                  className="secondary booking-options-toggle"
                  popoverTarget="booking-options"
                  aria-haspopup="true"
                  aria-label="Options"
                  title="Booking options"
                >
                  <WorkspaceIcon name="more" />
                </button>
                <div
                  id="booking-options"
                  className="booking-options"
                  popover="auto"
                >
                  <button
                    type="button"
                    popoverTarget="booking-options"
                    popoverTargetAction="hide"
                    onClick={() => void act("sync")}
                    disabled={busy}
                  >
                    Sync from Google Sheet
                  </button>
                  {sheet && (
                    <a href={sheet} target="_blank" rel="noreferrer">
                      Open booking sheet
                    </a>
                  )}
                  <button
                    type="button"
                    popoverTarget="booking-options"
                    popoverTargetAction="hide"
                    onClick={() => void load()}
                    disabled={busy}
                  >
                    Refresh view
                  </button>
                  {updated && <small>Updated {updated}</small>}
                </div>
              </div>
              <div
                className="booking-segments booking-workbench-controls"
                role="group"
                aria-label="Bookings sections"
              >
                <button
                  type="button"
                  aria-pressed={bookingView === "workbench"}
                  onClick={() => { setManagement(true); setBookingView("workbench"); }}
                >
                  To do
                </button>
                <button
                  type="button"
                  aria-pressed={bookingView === "calendar"}
                  onClick={() => setBookingView("calendar")}
                >
                  Calendar
                </button>
              </div>
            </div>
          )}
          <div className={bookingDesk ? "desk-layout" : undefined} data-split-desk={bookingDesk || undefined}>
            {bookingDesk && (
              <div className="desk-index">
                <BookingsWorkbench bookings={bookings} loaded={loaded} current={focusBooking} onOpen={openBooking} />
              </div>
            )}
            <div className={bookingDesk ? "desk-detail" : undefined}>
              {bookingDesk && (
                <button type="button" className="link desk-back performance-back" onClick={closeBooking}>
                  <span aria-hidden="true">←</span> Bookings
                </button>
              )}
              {bookingDesk && (!focusBooking || (loaded && !focusedDate)) && (
                <div className="desk-placeholder">
                  <p className="press-label">Booking workspace</p>
                  <h2>{focusBooking ? "Booking unavailable" : loaded ? "No booking selected" : "Loading bookings…"}</h2>
                  <p>Choose an act to see the schedule and what needs doing.</p>
                </div>
              )}
          {calendarVisible && !focusBooking && (
            <div className="booking-toolbar">
              {viewDate ? (
                <div
                  className="booking-segments"
                  role="group"
                  aria-label="Booking view"
                >
                  <button
                    type="button"
                    aria-pressed={management}
                    onClick={() => setManagement(true)}
                  >
                    Overview
                  </button>
                  <button
                    type="button"
                    aria-pressed={!management}
                    onClick={() => setManagement(false)}
                  >
                    Night view
                  </button>
                </div>
              ) : (
                <div
                  className="booking-segments"
                  role="group"
                  aria-label="Date range"
                >
                  <button
                    type="button"
                    aria-pressed={!past}
                    onClick={() => setPast(false)}
                  >
                    Upcoming
                  </button>
                  <button
                    type="button"
                    aria-pressed={past}
                    onClick={() => setPast(true)}
                  >
                    Past dates
                  </button>
                </div>
              )}
              {bookings.some((booking) => booking.date === today()) &&
                viewDate !== today() && (
                  <button
                    type="button"
                    className="secondary booking-tonight"
                    onClick={() => {
                      setPast(false);
                      chooseDate(today());
                    }}
                  >
                    Tonight
                  </button>
                )}
            </div>
          )}
          {calendarVisible && loaded && !bookings.length && (
            <p className="panel">
              Add dates, act names, contact emails and musician counts to the
              Bookings tab in your Google Sheet, then update bookings.
              Invitations and reminders run automatically once booking
              automation is enabled.
            </p>
          )}
          {calendarVisible &&
            loaded &&
            bookings.length > 0 &&
            !viewDate &&
            !days.length && (
              <p className="panel">
                {past ? "No past bookings." : "No upcoming bookings."}
              </p>
            )}
          {calendarVisible && !focusBooking && !viewDate && (
            <ul className="booking-day-list">
              {days.map((date) => {
                const acts = bookings.filter((b) => b.date === date);
                return (
                  <li key={date}>
                    <button
                      className="booking-day-summary"
                      aria-expanded={false}
                      onClick={() => chooseDate(date)}
                    >
                      <span>
                        <strong>{bookingDate(date)}</strong>
                        <span className="booking-day-acts">
                          {acts.map((b) => (
                            <span key={b.id}>{b.act}</span>
                          ))}
                        </span>
                      </span>
                      <span className="booking-day-meta">
                        <small>
                          {acts.length} {acts.length === 1 ? "act" : "acts"}
                        </small>
                        <span className="card-chevron" aria-hidden="true" />
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          {calendarVisible && viewDate && (
            <>
              <section className="booking-day-card is-expanded">
                {!showingFocusedBooking && <div className="booking-date-heading">
                  {!focusBooking && (
                    <button
                      type="button"
                      className="secondary booking-date-back"
                      onClick={() => chooseDate("")}
                    >
                      <span aria-hidden="true">←</span> All dates
                    </button>
                  )}
                  <div>
                    <h2>
                      <time dateTime={viewDate}>
                        {dateHeading.format(
                          new Date(viewDate + "T00:00:00Z"),
                        )}
                      </time>
                    </h2>
                    {!focusBooking && <p>{dated.length} {dated.length === 1 ? "act" : "acts"}</p>}
                  </div>
                </div>}
                <div className="booking-day-body">
                  {management ? (
                    <>
                      {!focusBooking &&
                        dated.length > 1 &&
                        dated.some((b) => !b.cancelled && !b.confirmedAt) &&
                        viewDate <= today() && (
                          <form
                            className="panel"
                            onSubmit={(e) => {
                              const fields = values(e);
                              void act("attendanceDate", undefined, {
                                date: viewDate,
                                by: fields.by,
                              });
                            }}
                          >
                            <h2>Confirm the night</h2>
                            <p className="fine">
                              Confirm that every listed act and musician played
                              as agreed. Use an act’s exceptions form if
                              anything changed.
                            </p>
                            <label>
                              Your full name
                              <input name="by" required minLength={2} />
                            </label>
                            <label className="check">
                              <input type="checkbox" required />
                              All acts performed as agreed
                            </label>
                            <button
                              disabled={
                                busy ||
                                dated.some(
                                  (b) =>
                                    !b.cancelled &&
                                    !b.confirmedAt &&
                                    b.members.length !== b.expectedMembers,
                                )
                              }
                            >
                              Confirm this date
                            </button>
                            {dated.some(
                              (b) =>
                                !b.cancelled &&
                                !b.confirmedAt &&
                                b.members.length !== b.expectedMembers,
                            ) && (
                              <p className="fine">
                                Open each act with missing registrations and
                                record who played.
                              </p>
                            )}
                          </form>
                        )}
                      {dated.map((booking) => (
                        <article
                          className={showingFocusedBooking
                            ? "booking-act booking-act-card performance-record"
                            : "booking-act booking-act-card"}
                          key={booking.id}
                        >
                          {showingFocusedBooking ? (
                            <>
                              <PerformanceOverview
                                booking={booking}
                                linked={singleBookingLink}
                                busy={busy}
                                employee={employee}
                                onConfirm={(name) => confirmFullLineup(booking, name)}
                                onExceptions={openPerformanceExceptions}
                                onMailIssue={openBookingDetails}
                                mailIssue={booking.workflow.action === "confirm"
                                  ? mailIssueText(booking.workflow.attendanceMailIssue)
                                  : undefined}
                                action={booking.workflow.action === "confirm" ? undefined : nextAction(booking)}
                                handoff={showBookingHandoff(booking) && (
                                  <BookingHandoff
                                    booking={booking}
                                    busy={busy || Boolean(refreshingInvitation)}
                                    refreshing={refreshingInvitation === booking.id}
                                    updated={updated}
                                    onRefresh={() => void refreshInvitation(booking.id)}
                                    onCopy={() => void act("contactLink", booking.id)}
                                  />
                                )}
                              />
                              {booking.workflow.action === "confirm" && (
                                <div className="performance-exceptions">{attendanceExceptions(booking)}</div>
                              )}
                            </>
                          ) : <div className="booking-act-overview">
                            <div className="booking-act-heading">
                              <h3>{booking.act}</h3>
                              <span
                                className="booking-status"
                                data-action={booking.workflow.action}
                              >
                                {booking.workflow.label}
                              </span>
                            </div>
                            <dl className="booking-act-facts">
                              <div>
                                <dt>Set time</dt>
                                <dd>
                                  {booking.performance
                                    ? `${booking.performance.start}–${booking.performance.end}`
                                    : "Pending"}
                                  {booking.performance &&
                                    booking.performance.end <
                                      booking.performance.start && (
                                      <small>Ends next day</small>
                                    )}
                                </dd>
                              </div>
                              <div>
                                <dt>Lineup</dt>
                                <dd>
                                  {booking.members.length}/
                                  {booking.expectedMembers}{" "}
                                  <small>registered</small>
                                </dd>
                              </div>
                              <div>
                                <dt>Sets</dt>
                                <dd>
                                  {booking.performance
                                    ? `${booking.performance.sets} × ${booking.performance.minutesPerSet} min`
                                    : "Pending"}
                                </dd>
                              </div>
                            </dl>
                            {showBookingHandoff(booking) && (
                              <BookingHandoff
                                booking={booking}
                                busy={busy || Boolean(refreshingInvitation)}
                                refreshing={refreshingInvitation === booking.id}
                                updated={updated}
                                onRefresh={() => void refreshInvitation(booking.id)}
                                onCopy={() => void act("contactLink", booking.id)}
                              />
                            )}
                            <div className="booking-act-next">
                              {(!showBookingHandoff(booking) ||
                                booking.workflow.action !== "none") && (
                                <BookingNextStep booking={booking} />
                              )}
                              {booking.workflow.action === "confirm" && (
                                <>
                                  {booking.workflow.reason && (
                                    <p className="fine">{booking.workflow.reason}. Attendance can be recorded now.</p>
                                  )}
                                  {booking.workflow.attendanceMailIssue && (
                                    <div className="fine">
                                      <p>{mailIssueText(booking.workflow.attendanceMailIssue)}</p>
                                      <button
                                        type="button"
                                        onClick={(event) => openBookingDetails(event.currentTarget)}
                                        className="link"
                                      >
                                        Review signing or email issue
                                      </button>
                                    </div>
                                  )}
                                </>
                              )}
                              {nextAction(booking)}
                            </div>
                          </div>}
                          <details
                            className="booking-details"
                            id={
                              focusBooking === booking.id
                                ? "booking-details"
                                : undefined
                            }
                            open={
                              linkedBooking === booking.id &&
                              booking.workflow.action === "details"
                                ? true
                                : undefined
                            }
                          >
                            <summary className="act-card-summary">
                              Booking details
                              <span
                                className="card-chevron"
                                aria-hidden="true"
                              />
                            </summary>
                            <div className="act-card-body">
                              <div className="section-title">
                                <button
                                  className="link"
                                  disabled={busy}
                                  onClick={() => void act("link", booking.id)}
                                >
                                  Copy musician link
                                </button>
                                <button
                                  className="link"
                                  disabled={busy}
                                  onClick={() =>
                                    void act("contactLink", booking.id)
                                  }
                                >
                                  Copy private band contact link
                                </button>
                              </div>
                              <p className="fine">{booking.contractStatus}</p>
                              {booking.sourceError && (
                                <p className="error">{booking.sourceError}</p>
                              )}
                              <Schedule booking={booking} />
                              {tariffWarning(booking.date, booking.fee) && (
                                <p className="fine">
                                  {tariffWarning(booking.date, booking.fee)}
                                </p>
                              )}
                              {booking.performance &&
                                !booking.cancelled &&
                                !booking.sourceError &&
                                booking.contractsVersion !== booking.version &&
                                booking.approvedVersion !== booking.version && (
                                  <TechnicalSchedule
                                    key={booking.id + ":" + booking.version}
                                    performance={booking.performance}
                                    busy={busy}
                                    save={(fields) =>
                                      void act(
                                        "technicalSchedule",
                                        booking.id,
                                        fields,
                                      )
                                    }
                                  />
                                )}
                              {booking.date <= today() &&
                                !booking.cancelled &&
                                !booking.sourceError &&
                                booking.artistFirst && (
                                  <form
                                    className="booking-form"
                                    onSubmit={(event) => {
                                      const fields = values(event);
                                      void act("ticketSales", booking.id, {
                                        sold: Number(fields.sold),
                                      });
                                    }}
                                  >
                                    <div className="row">
                                      <label>
                                        Tickets sold
                                        <input
                                          name="sold"
                                          type="number"
                                          step="1"
                                          min="0"
                                          max="1000000"
                                          defaultValue={
                                            booking.operations?.ticketsSold
                                          }
                                          required
                                        />
                                      </label>
                                      <button
                                        className="secondary"
                                        disabled={busy}
                                      >
                                        Save ticket sales
                                      </button>
                                    </div>
                                    {booking.operations?.ticketsSold !==
                                      undefined &&
                                      typeof booking.operations.ticketPrice ===
                                        "number" && (
                                        <p className="fine">
                                          Ticket revenue ·{" "}
                                          {money(
                                            Math.round(
                                              booking.operations.ticketPrice *
                                                booking.operations.ticketsSold *
                                                100,
                                            ),
                                          )}
                                        </p>
                                      )}
                                  </form>
                                )}
                              {booking.promotion &&
                                (booking.promotion.bio ||
                                  booking.promotion.photoUrl ||
                                  booking.promotion.website) && (
                                  <details className="booking-form">
                                    <summary>Promotion details</summary>
                                    {booking.promotion.bio && (
                                      <p>{booking.promotion.bio}</p>
                                    )}
                                    {booking.promotion.photoUrl && (
                                      <p>
                                        <a
                                          href={booking.promotion.photoUrl}
                                          target="_blank"
                                          rel="noreferrer"
                                        >
                                          Press photo
                                        </a>
                                      </p>
                                    )}
                                    {booking.promotion.website && (
                                      <p>
                                        <a
                                          href={booking.promotion.website}
                                          target="_blank"
                                          rel="noreferrer"
                                        >
                                          Artist website
                                        </a>
                                      </p>
                                    )}
                                  </details>
                                )}
                              <BookingChecklist booking={booking} />
                              <p>
                                {booking.fee ? (
                                  <>
                                    {money(booking.fee)} per musician ·{" "}
                                    {money(
                                      booking.fee * booking.expectedMembers,
                                    )}{" "}
                                    total
                                  </>
                                ) : (
                                  "Fee to confirm"
                                )}
                              </p>
                              <ul className="booking-member-list">
                                {booking.members.map((member) => (
                                  <li
                                    className="booking-member-row"
                                    key={member.id}
                                  >
                                    <span className="booking-member-identity">
                                      <strong>{member.name}</strong>
                                      <small>{member.email}</small>
                                    </span>
                                    <span className="booking-member-status">
                                      {member.signatureStatus} ·{" "}
                                      {member.paymentType} · {member.status}
                                      {member.exceptionResolution && (
                                        <p className="fine">
                                          {member.exceptionResolution.reason}
                                        </p>
                                      )}
                                      {!booking.cancelled &&
                                        !booking.sourceError &&
                                        booking.artistFirst &&
                                        !member.exceptionResolution &&
                                        !member.paymentId &&
                                        (member.attendance === "absent" ||
                                          member.attendance === "issue") && (
                                          <details className="booking-form">
                                            <summary>
                                              Resolve performance exception
                                            </summary>
                                            <form
                                              onSubmit={(event) => {
                                                const fields = values(event);
                                                void act(
                                                  "resolveException",
                                                  booking.id,
                                                  {
                                                    memberId: member.id,
                                                    by: fields.by,
                                                    reason: fields.reason,
                                                    accepted:
                                                      fields.accepted === "on",
                                                  },
                                                );
                                              }}
                                            >
                                              <label>
                                                Resolution
                                                <input
                                                  name="reason"
                                                  required
                                                  minLength={5}
                                                  maxLength={1000}
                                                />
                                              </label>
                                              <label>
                                                Your name
                                                <input
                                                  name="by"
                                                  required
                                                  minLength={2}
                                                  defaultValue={employee}
                                                />
                                              </label>
                                              <label className="check">
                                                <input
                                                  type="checkbox"
                                                  name="accepted"
                                                  required
                                                />
                                                Any fee has been dealt with
                                                separately or no fee is due.
                                              </label>
                                              <button disabled={busy}>
                                                Close exception
                                              </button>
                                            </form>
                                          </details>
                                        )}
                                      {member.signingDeadline &&
                                        ["Expired", "Revoked"].includes(
                                          member.signatureStatus,
                                        ) && (
                                          <form
                                            onSubmit={(e) => {
                                              const fields = values(e);
                                              void act("reissue", booking.id, {
                                                memberId: member.id,
                                                returnBy: fields.returnBy,
                                              });
                                            }}
                                          >
                                            <label>
                                              New signing deadline
                                              <input
                                                type="date"
                                                name="returnBy"
                                                min={today()}
                                                defaultValue={signingDeadline(
                                                  booking.date,
                                                )}
                                                required
                                              />
                                            </label>
                                            <button
                                              className="secondary"
                                              disabled={busy}
                                            >
                                              Reissue contract
                                            </button>
                                          </form>
                                        )}
                                      {member.signingDeadline &&
                                        member.signingDeadline >= today() &&
                                        member.contractId &&
                                        !member.signed &&
                                        member.signatureStatus !==
                                          "Revoked" && (
                                          <button
                                            className="link"
                                            disabled={busy}
                                            onClick={() =>
                                              void act(
                                                "signingLink",
                                                booking.id,
                                                {
                                                  memberId: member.id,
                                                },
                                              )
                                            }
                                          >
                                            Copy signing link
                                          </button>
                                        )}
                                    </span>
                                  </li>
                                ))}
                              </ul>
                              {!booking.cancelled &&
                                !booking.members.some((m) => m.paymentId) && (
                                  <details className="booking-form">
                                    <summary>Correct terms or roster</summary>
                                    <form
                                      onSubmit={(event) => {
                                        const fields = values(event);
                                        void act("correctBooking", booking.id, {
                                          reason: fields.reason,
                                          memberId:
                                            fields.memberId || undefined,
                                        });
                                      }}
                                    >
                                      <p className="fine">
                                        This reopens registration and requires a
                                        new company signature. Existing signed
                                        copies are retained. Attendance remains
                                        recorded for the current lineup.
                                      </p>
                                      <label>
                                        Remove a roster entry
                                        <select name="memberId" defaultValue="">
                                          <option value="">
                                            Keep all musicians
                                          </option>
                                          {booking.members.map((member) => (
                                            <option
                                              key={member.id}
                                              value={member.id}
                                            >
                                              {member.name} · {member.email}
                                            </option>
                                          ))}
                                        </select>
                                      </label>
                                      <label>
                                        Reason
                                        <input
                                          name="reason"
                                          required
                                          minLength={5}
                                          maxLength={500}
                                        />
                                      </label>
                                      <button
                                        className="secondary"
                                        disabled={busy}
                                      >
                                        Reopen booking
                                      </button>
                                    </form>
                                  </details>
                                )}
                              {booking.correction && (
                                <p className="fine">
                                  Last correction · {booking.correction.reason}
                                </p>
                              )}
                              {booking.approvedBy && (
                                <p className="fine">
                                  Company signed by {booking.approvedBy} ·{" "}
                                  {booking.approvedAt?.slice(0, 10)}
                                </p>
                              )}
                              {booking.confirmedAt && !showingFocusedBooking && (
                                <p className="banner">
                                  Performance confirmed by {booking.confirmedBy}
                                  . {booking.attendanceNote}
                                </p>
                              )}
                              {(!showingFocusedBooking || booking.workflow.action !== "confirm") &&
                                attendanceExceptions(booking)}
                              <details
                                className="booking-form"
                                open={
                                  focusBooking === booking.id &&
                                  Boolean(
                                    booking.mail.find(
                                      (mail) =>
                                        ["failed", "uncertain"].includes(
                                          mail.status,
                                        ) ||
                                        (mail.status === "pending" &&
                                          mail.error),
                                    ),
                                  )
                                    ? true
                                    : undefined
                                }
                              >
                                <summary>Email status</summary>
                                {!booking.cancelled &&
                                  !booking.sourceError &&
                                  !bookingRegistrationClosed(booking) &&
                                  !booking.performance &&
                                  !booking.mail.some(
                                    (mail) =>
                                      mail.kind === "invitation" &&
                                      ["pending", "uncertain", "failed"].includes(
                                        mail.status,
                                      ),
                                  ) && (
                                    <button
                                      className="link"
                                      disabled={busy}
                                      onClick={() =>
                                        void act("resendInvitation", booking.id)
                                      }
                                    >
                                      Resend invitation to{" "}
                                      {booking.contactEmail}
                                    </button>
                                  )}
                                {booking.mail.length ? (
                                  booking.mail.map((mail) => (
                                    <div className="invite-row" key={mail.id}>
                                      <BookingEmailCopy mail={mail} />
                                      {mail.kind === "receipt" &&
                                        ["failed", "uncertain"].includes(
                                          mail.status,
                                        ) && (
                                          <button
                                            className="secondary"
                                            disabled={busy}
                                            onClick={() =>
                                              void act(
                                                "receiptLink",
                                                booking.id,
                                                { mailId: mail.id },
                                              )
                                            }
                                          >
                                            Copy signed contract link
                                          </button>
                                        )}
                                      {mail.status === "failed" &&
                                        mail.kind !== "verification" && (
                                          <button
                                            className="secondary"
                                            disabled={busy}
                                            onClick={() =>
                                              void act("retry", booking.id, {
                                                mailId: mail.id,
                                              })
                                            }
                                          >
                                            Retry email
                                          </button>
                                        )}
                                    </div>
                                  ))
                                ) : (
                                  <p>No emails queued yet.</p>
                                )}
                              </details>
                            </div>
                          </details>
                        </article>
                      ))}
                      {!focusBooking && dated.some((b) => !b.cancelled) && (
                        <details className="booking-staff-access">
                          <summary>Staff access</summary>
                          <form
                            className="booking-form"
                            onSubmit={(e) => {
                              const fields = values(e);
                              void act("staffLink", undefined, {
                                day: viewDate,
                                name: fields.name,
                              });
                            }}
                          >
                            <p className="fine">
                              Share a link for this date only. Creating a new
                              link replaces the previous one. It expires the day
                              after the performance, or the day after creation
                              for past bookings.
                            </p>
                            <label>
                              Staff member’s full name
                              <input
                                name="name"
                                required
                                minLength={2}
                                maxLength={100}
                              />
                            </label>
                            <div className="row">
                              <button disabled={busy}>Copy staff link</button>
                              <button
                                type="button"
                                className="secondary"
                                disabled={busy}
                                onClick={() =>
                                  void act("revokeStaff", undefined, {
                                    day: viewDate,
                                  })
                                }
                              >
                                Revoke staff link
                              </button>
                            </div>
                          </form>
                        </details>
                      )}
                    </>
                  ) : (
                    <div className="night-view">
                      {viewDate <= today() &&
                        dated.some((b) => !b.cancelled && !b.confirmedAt) && (
                          <label className="night-employee">
                            Confirmed by
                            <input
                              value={employee}
                              onChange={(e) => {
                                setEmployee(e.target.value);
                                sessionStorage.setItem(
                                  "stagebook-employee",
                                  e.target.value,
                                );
                              }}
                              autoComplete="name"
                              placeholder="Your full name"
                              minLength={2}
                              maxLength={300}
                            />
                            <span className="fine">
                              Enter your name, then check each act after they
                              have played.
                            </span>
                          </label>
                        )}
                      {dated.map((booking) => {
                        const missing = Math.max(
                          0,
                          booking.expectedMembers - booking.members.length,
                        );
                        const confirmed =
                          Boolean(booking.confirmedAt) &&
                          booking.members.every((m) => m.attendance);
                        const allPlayed =
                          confirmed &&
                          booking.members.every(
                            (m) => m.attendance === "played",
                          );
                        const canConfirm =
                          !busy &&
                          !confirmed &&
                          !booking.cancelled &&
                          !booking.sourceError &&
                          viewDate <= today() &&
                          employee.trim().length >= 2 &&
                          !missing;
                        return (
                          <details
                            className="night-act booking-act-card"
                            key={booking.id}
                          >
                            <summary className="act-card-summary">
                              <span className="act-card-title">
                                <strong>{booking.act}</strong>
                                <small>
                                  {booking.cancelled
                                    ? "Cancelled"
                                    : missing
                                      ? `${missing} ${missing === 1 ? "registration" : "registrations"} missing`
                                      : "Registration complete"}
                                </small>
                              </span>
                              <span className="act-card-meta">
                                <time>
                                  {booking.performance?.start || "Time pending"}
                                </time>
                                <span
                                  className="card-chevron"
                                  aria-hidden="true"
                                />
                              </span>
                            </summary>
                            <div className="act-card-body">
                              {booking.cancelled ? (
                                <p className="fine">Cancelled</p>
                              ) : (
                                <>
                                  <p className="night-members-label">Members</p>
                                  <ul className="night-members">
                                    {booking.members.map((member) => (
                                      <li key={member.id}>{member.name}</li>
                                    ))}
                                    {!booking.members.length && (
                                      <li className="fine">
                                        No musicians registered yet
                                      </li>
                                    )}
                                  </ul>
                                  {booking.performance ? (
                                    <p className="night-set-info">
                                      {booking.performance.sets}{" "}
                                      {booking.performance.sets === 1
                                        ? "set"
                                        : "sets"}{" "}
                                      of {booking.performance.minutesPerSet}{" "}
                                      min.
                                      <span className="fine">
                                        Finishes {booking.performance.end}
                                        {booking.performance.end <
                                          booking.performance.start &&
                                          " (next day)"}
                                      </span>
                                    </p>
                                  ) : (
                                    <p className="fine">Schedule pending</p>
                                  )}
                                  {booking.performance?.requests && (
                                    <p className="fine">
                                      Requests: {booking.performance.requests}
                                    </p>
                                  )}
                                  {booking.sourceError && (
                                    <p className="fine">
                                      Booking details need attention. Contact
                                      the manager.
                                    </p>
                                  )}
                                  <label className="check night-confirm">
                                    <input
                                      type="checkbox"
                                      checked={allPlayed}
                                      disabled={!canConfirm}
                                      onChange={(e) => {
                                        if (e.target.checked)
                                          void act("attendance", booking.id, {
                                            by: employee.trim(),
                                            note: "",
                                            members: booking.members.map(
                                              (m) => ({
                                                id: m.id,
                                                status: "played",
                                              }),
                                            ),
                                          });
                                      }}
                                    />
                                    Act performed as agreed
                                  </label>
                                  {confirmed ? (
                                    <p className="fine">
                                      {allPlayed
                                        ? "Confirmed"
                                        : "Exceptions recorded"}{" "}
                                      by {booking.confirmedBy}
                                      {booking.attendanceNote &&
                                        ` · ${booking.attendanceNote}`}
                                    </p>
                                  ) : viewDate > today() ? (
                                    <p className="fine">
                                      Confirm on the performance date.
                                    </p>
                                  ) : null}
                                  {booking.date <= today() &&
                                    !booking.sourceError &&
                                    !booking.members.some(
                                      (m) => m.paymentId,
                                    ) && (
                                      <AttendanceEditor
                                        booking={booking}
                                        busy={busy}
                                        by={employee}
                                        onSave={(data) =>
                                          void act(
                                            "attendance",
                                            booking.id,
                                            data,
                                          )
                                        }
                                      />
                                    )}
                                </>
                              )}
                            </div>
                          </details>
                        );
                      })}
                    </div>
                  )}
                </div>
              </section>
            </>
          )}
            </div>
          </div>
        </>
      ) : (
        <div
          className="desk-layout payment-desk"
          data-desk-open={Boolean(paymentSelection || reviewOpen)}
          data-linked={Boolean(linkedBooking)}
        >
          <div className="desk-index">
          {loaded && (
            <div className="payment-summary">
              <button
                type="button"
                className="payment-ready-filter"
                aria-pressed={filter === "Ready to pay"}
                onClick={() => changePaymentFilter("Ready to pay")}
              >
                <span>Ready to pay</span>
                <strong>
                  {money(readyCost)} <WorkspaceIcon name="arrow" />
                </strong>
              </button>
              <p>{money(pendingCost)} in known pending fees</p>
            </div>
          )}
          <div className="payment-list-toolbar">
            <h2>Bookings</h2>
            <label>
              <span className="sr-only">Payment status</span>
              <select
                aria-label="Payment status"
                value={filter}
                data-payment-return
                onChange={(event) => changePaymentFilter(event.target.value)}
              >
                <option>Pending</option>
                <option>Ready to pay</option>
                <option>Needs attention</option>
                <option>Overdue</option>
                <option value="Paid">Paid bookings</option>
              </select>
            </label>
          </div>
          <div className="payment-groups">
            {groups.map(({ booking, rows }) => (
              <button
                type="button"
                className="payment-booking-summary"
                key={booking.id}
                aria-current={activePayment?.booking.id === booking.id && !reviewOpen ? "true" : undefined}
                onClick={(event) => {
                  paymentReturn.current = event.currentTarget;
                  hideAccounts();
                  setReviewingPayments(false);
                  setPaymentSelection(booking.id);
                  focusDesk("[data-payment-heading]");
                }}
              >
                <span className="payment-booking-label">
                  <strong>{booking.act}</strong>
                  <small>{rows.length === 1 ? "1 musician" : `${rows.length} musicians`} · Due <time dateTime={booking.dueOn}>{queueDateLabel(booking.dueOn)}</time></small>
                </span>
                <strong className="payment-booking-amount">{money(rows.reduce((sum, row) => sum + row.member.amount, 0))}</strong>
                <WorkspaceIcon name="arrow" />
              </button>
            ))}
          </div>
          {loaded && !filtered.length && !showUnregistered && (
            <p className="payment-empty">
              {filter === "Ready to pay"
                ? "No bookings are ready to pay."
                : "No bookings in this view."}
            </p>
          )}
          {unconfirmedLineups > 0 && filter === "Pending" && (
            <p className="payment-lineup-note">
              Fees aren’t final for {unconfirmedLineups}{" "}
              {unconfirmedLineups === 1 ? "booking" : "bookings"} awaiting a
              lineup.
            </p>
          )}
          {showUnregistered && (
            <details className="payment-missing">
              <summary>
                Waiting for{" "}
                {unregistered.reduce((sum, entry) => sum + entry.missing, 0)}{" "}
                registrations · {money(missingCost)} in known fees
              </summary>
              <ul className="booking-checklist">
                {unregistered.map(({ booking, missing }) => (
                  <li key={booking.id}>
                    <strong>
                      {booking.act} · {bookingDate(booking.date)}
                    </strong>
                    <span>
                      {missing} missing ·{" "}
                      {booking.fee
                        ? money(booking.fee * missing)
                        : "Fee to confirm"}
                    </span>
                  </li>
                ))}
              </ul>
            </details>
          )}
          </div>
          <div className="desk-detail">
            {paymentSelection && !linkedBooking && !reviewOpen && (
              <button type="button" className="link desk-back" onClick={closePayment}>
                <span aria-hidden="true">←</span> Payment queue
              </button>
            )}
            {reviewOpen && (
              <button type="button" className="link desk-back" onClick={() => {
                setReviewingPayments(false);
                focusDesk("[data-payment-heading], [data-payment-review], [data-payment-return]");
              }}>
                <span aria-hidden="true">←</span> Back to payments
              </button>
            )}
            {!reviewOpen && (activePayment ? (({ booking, rows }) => (
              <section className="payment-record" key={booking.id}>
                <p className="press-label">Payout details · Due {queueDateLabel(booking.dueOn)}</p>
                <h2 className="desk-record-title" data-payment-heading tabIndex={-1}>{booking.act}</h2>
                <div className="payment-booking-content">
                  <div className="row">
                    <button
                      className="link"
                      disabled={busy}
                      onClick={(event) => {
                        if (accounts[booking.id]) hideAccounts();
                        else void showAccounts(booking.id, event.currentTarget.closest(".payment-record"));
                      }}
                    >
                      {accounts[booking.id]
                        ? "Hide payment details"
                        : "Show payment details"}
                    </button>
                    {rows.some(
                      (row) => row.member.status === "Ready to pay",
                    ) && (
                      <button
                        className="link"
                        disabled={busy}
                        onClick={() =>
                          setSelected((current) => [
                            ...new Set([
                              ...current,
                              ...rows
                                .filter(
                                  (row) => row.member.status === "Ready to pay",
                                )
                                .map((row) => row.key),
                            ]),
                          ])
                        }
                      >
                        Select ready musicians
                      </button>
                    )}
                  </div>
                  {rows.map(({ member, key }) => (
                    <article className="payment-person" key={key}>
                      <div className="section-title">
                        {member.status === "Ready to pay" ? (
                          <label className="check">
                            <input
                              type="checkbox"
                              disabled={busy}
                              checked={selected.includes(key)}
                              onChange={(e) =>
                                setSelected((current) =>
                                  e.target.checked
                                    ? [...current, key]
                                    : current.filter((v) => v !== key),
                                )
                              }
                            />
                            <strong>{member.name}</strong>
                          </label>
                        ) : (
                          <strong>{member.name}</strong>
                        )}
                        <strong>
                          {member.amount
                            ? money(member.amount)
                            : "Fee to confirm"}
                        </strong>
                      </div>
                      <p className="payment-person-meta">
                        {member.status}
                        {member.paymentType ? " · " + member.paymentType : ""}
                        {booking.dueOn < today() &&
                          ![
                            "Paid",
                            "Cancelled",
                            "Artist absent",
                            "Exception resolved",
                          ].includes(member.status) &&
                          " · Overdue"}
                      </p>
                      {accounts[booking.id]
                        ?.filter((a) => a.memberId === member.id)
                        .map((account) => (
                          <div
                            className="booking-account"
                            key={account.memberId}
                          >
                            <PaymentDetails
                              method={member.paymentType}
                              account={account}
                              bookingId={booking.id}
                            />
                          </div>
                        ))}
                    </article>
                  ))}
                </div>
              </section>
            ))(activePayment) : (
              <div className="desk-placeholder">
                <p className="press-label">Payout details</p>
                <h2>No payouts in this view</h2>
                <p>Payments appear here when the booking has registered musicians.</p>
              </div>
            ))}
          {reviewOpen && selected.length > 0 && (
            <form
              id="selected-payment-review"
              className="panel payment-confirm"
              onSubmit={(e) => {
                const fields = values(e);
                void act("paid", undefined, {
                  by: fields.by,
                  paidOn: fields.paidOn,
                  reference: fields.reference,
                  members: selected.map((key) => {
                    const [bookingId, memberId] = key.split(":");
                    return { bookingId, memberId };
                  }),
                });
              }}
            >
              <h2 className="desk-record-title" data-review-heading tabIndex={-1}>
                Review {selected.length} processed{" "}
                {selected.length === 1 ? "payment" : "payments"}
              </h2>
              <p>Pay outside Stagebook first. This only records the payment.</p>
              <ul className="booking-checklist">
                {obligations
                  .filter((row) => selected.includes(row.key))
                  .map(({ booking, member, key }) => (
                    <li key={key}>
                      <span>
                        {member.name} · {booking.act}
                      </span>
                      <strong>{money(member.amount)}</strong>
                    </li>
                  ))}
              </ul>
              <p>
                {money(
                  obligations
                    .filter((o) => selected.includes(o.key))
                    .reduce((sum, o) => sum + o.member.amount, 0),
                )}{" "}
                total
              </p>
              <label>
                Actual payment date
                <input
                  name="paidOn"
                  type="date"
                  required
                  max={today()}
                  defaultValue={today()}
                />
              </label>
              <label>
                Transaction reference (optional)
                <input name="reference" maxLength={300} />
              </label>
              <label>
                Your full name
                <input name="by" required minLength={2} />
              </label>
              <label className="check">
                <input type="checkbox" required />I already paid the selected
                musicians outside Stagebook.
              </label>
              <div className="row">
                <button disabled={busy}>Record selected payments</button>
                <button
                  type="button"
                  className="secondary"
                  onClick={() => {
                    setSelected([]);
                    setReviewingPayments(false);
                    if (activePayment) focusDesk("[data-payment-heading]");
                    else closePayment();
                  }}
                >
                  Clear selection
                </button>
              </div>
            </form>
          )}
          </div>
          {!reviewOpen && selected.length > 0 && (
            <div className="payment-desk-footer">
              <button type="button" className="payment-review-link" data-payment-review onClick={() => {
                hideAccounts();
                setReviewingPayments(true);
                focusDesk("[data-review-heading]");
              }}>
                Review {selected.length} selected <WorkspaceIcon name="arrow" />
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
const queueDate = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

function queueDateLabel(date: string) {
  const value = new Date(date + "T00:00:00Z");
  return Number.isNaN(value.getTime())
    ? "Date pending"
    : queueDate.format(value);
}

function BookingsWorkbench({
  bookings,
  loaded,
  current,
  onOpen,
}: {
  bookings: View[];
  loaded: boolean;
  current: string;
  onOpen: (id: string, trigger: HTMLElement) => void;
}) {
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const searchTrigger = useRef<HTMLButtonElement>(null);
  const searchField = useRef<HTMLInputElement>(null);
  const items = workbenchGroups(bookings);
  const search = query.trim().toLocaleLowerCase();
  const prioritized = [
    ...items.filter((item) => item.group === "blockers"),
    ...items.filter((item) => item.group === "venue"),
  ];
  const waiting = items.filter((item) => item.group === "waiting");
  const matches = search
    ? [...prioritized, ...waiting].filter((item) =>
        item.booking.act.toLocaleLowerCase().includes(search),
      )
    : [];

  useEffect(() => {
    if (searchOpen) searchField.current?.focus();
  }, [searchOpen]);

  function closeSearch() {
    setSearchOpen(false);
    setQuery("");
    searchTrigger.current?.focus();
  }

  return (
    <section className="booking-queue" aria-labelledby="queue-heading">
      <div className="booking-queue-head">
        <h2 id="queue-heading">
          {search ? "Search results" : "Needs your attention"}
          {loaded && (
            <span>{search ? matches.length : prioritized.length}</span>
          )}
        </h2>
        {(searchOpen || (loaded && items.length > 0)) && (
          <button
            type="button"
            className="booking-search-toggle"
            ref={searchTrigger}
            aria-label={searchOpen ? "Close booking search" : "Find a booking"}
            aria-expanded={searchOpen}
            aria-controls={searchOpen ? "queue-search" : undefined}
            onClick={() => (searchOpen ? closeSearch() : setSearchOpen(true))}
          >
            <WorkspaceIcon name={searchOpen ? "close" : "search"} />
          </button>
        )}
      </div>
      {searchOpen && (
        <input
          id="queue-search"
          className="booking-queue-search"
          ref={searchField}
          type="search"
          aria-label="Find an active booking"
          placeholder="Search by artist or band"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.preventDefault();
              closeSearch();
            }
          }}
        />
      )}
      {!loaded ? (
        <p className="booking-queue-empty" role="status">
          Loading bookings…
        </p>
      ) : search ? (
        matches.length ? (
          <BookingQueueRows items={matches} current={current} onOpen={onOpen} />
        ) : (
          <p className="booking-queue-empty" role="status">
            No active bookings match that name.
          </p>
        )
      ) : (
        <>
          {prioritized.length ? (
            <BookingQueueRows items={prioritized} current={current} onOpen={onOpen} />
          ) : (
            <p className="booking-queue-empty">
              {bookings.length
                ? "No bookings need action right now."
                : "No bookings yet. Add one to get started."}
            </p>
          )}
          {waiting.length > 0 && (
            <details className="booking-queue-waiting">
              <summary>
                Waiting <span>{waiting.length}</span>
                <span className="card-chevron" aria-hidden="true" />
              </summary>
              <BookingQueueRows items={waiting} current={current} onOpen={onOpen} />
            </details>
          )}
        </>
      )}
    </section>
  );
}

function bookingIssueLabel(sourceError: string | undefined, detail: string) {
  if (sourceError?.startsWith("The booking row is missing"))
    return "Missing from the booking sheet";
  if (detail === "A signing link has expired or been revoked.")
    return "Signing link unavailable";
  if (detail.length > 64 || sourceError) return "Booking needs review";
  return detail;
}

function BookingQueueRows({
  items,
  current,
  onOpen,
}: {
  items: ReturnType<typeof workbenchGroups<View>>;
  current: string;
  onOpen: (id: string, trigger: HTMLElement) => void;
}) {
  return (
    <ul className="booking-queue-list">
      {items.map(({ booking, title, detail, cta, group }) => {
        const note =
          group === "blockers"
            ? bookingIssueLabel(booking.sourceError, detail)
            : group === "waiting"
              ? title
              : null;
        const payment = booking.workflow.action === "pay";
        const sameDate = payment && booking.date === booking.dueOn;
        return (
          <li key={booking.id}>
            <a
              className="booking-queue-row"
              href={bookingDestination(booking.id)}
              data-group={group}
              aria-current={current === booking.id ? "true" : undefined}
              onClick={(event) => {
                if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
                event.preventDefault();
                onOpen(booking.id, event.currentTarget);
              }}
            >
              <time className="booking-date-stub" dateTime={sameDate ? booking.dueOn : booking.date}>
                {sameDate && <span>Due</span>}
                {queueDateLabel(sameDate ? booking.dueOn : booking.date)}
              </time>
              <div className="booking-queue-act">
                <h3>{booking.act}</h3>
                {payment && !sameDate && (
                  <p className="booking-queue-date">
                    Due <time dateTime={booking.dueOn}>{queueDateLabel(booking.dueOn)}</time>
                  </p>
                )}
                {(note || cta) && <p className="booking-queue-note">{note || cta}</p>}
              </div>
              <WorkspaceIcon name="arrow" />
            </a>
          </li>
        );
      })}
    </ul>
  );
}

function TechnicalSchedule({
  performance,
  busy,
  save,
}: {
  performance: NonNullable<Booking["performance"]>;
  busy: boolean;
  save: (data: Record<string, FormDataEntryValue>) => void;
}) {
  const [soundcheck, setSoundcheck] = useState(performance.soundcheck);
  return (
    <details>
      <summary>Adjust technical schedule</summary>
      <form
        className="booking-form"
        onSubmit={(event) => {
          event.preventDefault();
          save({
            soundcheckTime: "",
            ...Object.fromEntries(new FormData(event.currentTarget)),
          });
        }}
      >
        <label>
          Get-in time
          <input name="getIn" type="time" defaultValue={performance.getIn} />
        </label>
        <label>
          Soundcheck
          <select
            name="soundcheck"
            value={soundcheck}
            onChange={(event) =>
              setSoundcheck(event.target.value as typeof soundcheck)
            }
          >
            <option>Yes</option>
            <option>No</option>
          </select>
        </label>
        {soundcheck === "Yes" && (
          <label>
            Soundcheck time
            <input
              name="soundcheckTime"
              type="time"
              defaultValue={performance.soundcheckTime}
              required
            />
          </label>
        )}
        <label>
          Notes for technicians (optional)
          <textarea
            name="technicalNotes"
            rows={2}
            maxLength={1000}
            defaultValue={performance.technicalNotes}
          />
        </label>
        <button disabled={busy}>Save technical schedule</button>
      </form>
    </details>
  );
}

function Schedule({ booking }: { booking: Booking }) {
  const p = booking.performance;
  return p ? (
    <div className="booking-schedule">
      <strong>
        {p.start}–{p.end}
        {p.end < p.start && " (next day)"}
      </strong>
      <span>
        {p.sets} × {p.minutesPerSet} minutes
      </span>
      {p.genre && <span>Genre · {p.genre}</span>}
      {p.getIn && <span>Get-in · {p.getIn}</span>}
      <span>
        Soundcheck · {p.soundcheck}
        {p.soundcheckTime && " · " + p.soundcheckTime}
      </span>
      {p.technicalNotes && <p>Notes · {p.technicalNotes}</p>}
      {p.requests && <p>Requests · {p.requests}</p>}
    </div>
  ) : (
    <p className="fine">
      Waiting for the band contact to complete the schedule.
    </p>
  );
}

function showBookingHandoff(booking: View) {
  return (
    !booking.cancelled &&
    !booking.sourceError &&
    !bookingRegistrationClosed(booking) &&
    (!booking.performance || booking.members.length < booking.expectedMembers)
  );
}

function BookingHandoff({
  booking,
  busy,
  refreshing,
  updated,
  onRefresh,
  onCopy,
}: {
  booking: View;
  busy: boolean;
  refreshing: boolean;
  updated: string;
  onRefresh: () => void;
  onCopy: () => void;
}) {
  const invitation = bookingInvitationProgress(booking.mail);
  const scheduled = Boolean(booking.performance);
  return (
    <section className="booking-handoff" aria-label="Booking setup">
      <ol className="booking-checklist">
        <li>
          <span>Invitation</span>
          <strong>{invitation.label}</strong>
        </li>
        <li>
          <span>Schedule</span>
          <strong>{scheduled ? "Confirmed" : "With band contact"}</strong>
        </li>
        <li>
          <span>Musician registrations</span>
          <strong>{booking.members.length}/{booking.expectedMembers}</strong>
        </li>
      </ol>
      <p className="fine">
        {scheduled
          ? "Each musician registers separately from the link shared by the band contact."
          : invitation.detail}
      </p>
      {!scheduled && invitation.action === "refresh" && (
        <div className="booking-handoff-action">
          <button type="button" className="secondary" disabled={busy} onClick={onRefresh}>
            {refreshing ? "Checking…" : "Refresh status"}
          </button>
          {updated && <small className="fine">Checked at {updated}</small>}
        </div>
      )}
      {!scheduled && invitation.action === "copy" && (
        <button type="button" className="secondary" disabled={busy} onClick={onCopy}>
          Copy private band contact link
        </button>
      )}
    </section>
  );
}

function BookingChecklist({ booking }: { booking: View }) {
  const registered = booking.members.length;
  const signed = booking.members.filter((m) => m.signed).length;
  const paid = booking.members.filter((m) => m.status === "Paid").length;
  const recorded = booking.members.filter((m) => m.attendance).length;
  const company = booking.approvedVersion === booking.version;
  return (
    <div className="booking-progress">
      <p>
        <strong>{booking.contractStatus}</strong>
      </p>
      <ul className="booking-checklist">
        <li>
          <span>Schedule</span>
          <strong>{booking.performance ? "Ready" : "Waiting"}</strong>
        </li>
        <li>
          <span>Musicians registered</span>
          <strong>
            {registered}/{booking.expectedMembers}
          </strong>
        </li>
        <li>
          <span>Company signature</span>
          <strong>{company ? "Signed" : "Waiting"}</strong>
        </li>
        <li>
          <span>Artist signatures</span>
          <strong>
            {signed}/{booking.expectedMembers}
          </strong>
        </li>
        <li>
          <span>Attendance recorded</span>
          <strong>
            {recorded}/{booking.expectedMembers}
          </strong>
        </li>
        <li>
          <span>Payments recorded</span>
          <strong>
            {paid}/{booking.expectedMembers}
          </strong>
        </li>
      </ul>
    </div>
  );
}

function BookingEmailCopy({
  mail,
}: {
  mail: Pick<BookingMail, "kind" | "status" | "error" | "to">;
}) {
  const { title, label, detail } = bookingMailStatus(mail);
  return (
    <span className="booking-email-copy">
      <strong>
        {title} · {label}
      </strong>
      <small>{mail.to}</small>
      {detail && <small>{detail}</small>}
    </span>
  );
}

function BookingNextStep({ booking }: { booking: View }) {
  const hint = venueNextStep(booking);
  return hint && <WorkflowHint {...hint} />;
}

function PaymentDetails({
  method,
  account,
  bookingId,
}: {
  method: View["members"][number]["paymentType"];
  account: Account;
  bookingId: string;
}) {
  const details =
    method === "Bank transfer"
      ? account.iban ||
        [account.registration, account.account].filter(Boolean).join(" ")
      : method === "Mobilepay"
        ? account.mobilePayNumber
        : "";
  return (
    <>
      <p>
        <strong>{account.name}</strong> · {account.payee}
        {account.cvr && " · CVR " + account.cvr}
      </p>
      {method === "Cash" ? (
        <p>Cash payment</p>
      ) : details ? (
        <div className="row">
          <span>
            {method === "Mobilepay"
              ? "Mobilepay " + details
              : account.iban
                ? "IBAN " + details
                : "Reg. " +
                  account.registration +
                  " · Account " +
                  account.account}
          </span>
          <RevealSensitive
            target={{ bookingId, memberId: account.memberId }}
            keys={
              method === "Mobilepay"
                ? ["mobilePayNumber"]
                : ["iban", "registration", "account"]
            }
          />
        </div>
      ) : (
        <p>Payment details missing. Contact the musician.</p>
      )}
    </>
  );
}

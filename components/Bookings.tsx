"use client";
import { showTimes } from "@/lib/calendar-view";
import { useWorkspaceHref } from "./WorkspaceSurface";
import { BookingContractProgress, BookingPaymentSplit, displayWorkflowPaymentAmount } from "./ContractPaymentProgress";
import { contractProgress, excludedFromPayment, paymentProgress, readyToReviewContract } from "@/lib/contract-payment-view";
import { RevealSensitive } from "./RevealSensitive";
import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import {
  bookingRegistrationClosed,
  signingDeadline,
  type Booking,
  type BookingMail,
} from "@/lib/bookings";
import { bookingToolLabels, BookingToolDialog, type BookingTool } from "./BookingToolDialog";
import { BookingChangeForm } from "./BookingChangeForm";
import { BookingRecord } from "./BookingRecord";
import DesktopBookings from "./DesktopBookings";
import { PerformanceOverview } from "./PerformanceOverview";
import { WorkspaceIcon } from "./WorkspaceChrome";
import { DayCardContent, ScheduledDayContent } from "./DayCard";
import { calendarAttendance, calendarDays } from "@/lib/calendar-view";
import {
  bookingActionLabels,
  bookingDestination,
  bookingMailStatus,
  mailIssueText,
  bookingInvitationProgress,
  venueNextStep,
} from "@/lib/workflow-copy";
import { date, money, tariffWarning, today } from "@/lib/model";
import type { WorkspaceView } from "@/lib/workspace-view";
import { workspacePath } from "@/lib/workspace-location";
import { readTableState, sortRows, writeTableState, type SortDir } from "@/lib/table-state";
import { attendanceReview, bookingQueueItems, canResolveMember } from "@/lib/booking-workbench";
import "./booking-queue.css";
function bookingDate(date: string) {
  const [year, month, day] = date.split("-");
  return `${day}/${month}/${year}`;
}
type View = WorkspaceView["bookings"][number];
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
    "/api/bookings" + (body ? "?desk=1" : query),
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
  snapshot,
  accept,
  refresh,
  onViewContract,
  viewingContract = false,
  initialQuery = "",
  initialCreate = false,
  desktop = false,
  onSelectBooking,
}: {
  payments?: boolean;
  contracts?: boolean;
  focusBooking?: string;
  snapshot: WorkspaceView & { checkedAt: number };
  accept: (view: WorkspaceView) => void;
  refresh: (force?: boolean) => Promise<void>;
  onViewContract?: (id: string) => void;
  viewingContract?: boolean;
  initialQuery?: string;
  initialCreate?: boolean;
  desktop?: boolean;
  onSelectBooking?: (id: string) => void;
}) {
  const href = useWorkspaceHref();
  const { bookings, sheet, checkedAt } = snapshot;
  const [selectedDate, setSelectedDate] = useState("");
  const [workbenchView, setWorkbenchView] = useState<"queue" | "dates">("queue");
  const [bookingQuery, setBookingQuery] = useState(initialQuery);
  const [newBookingOpen, setNewBookingOpen] = useState(initialCreate);
  const [createdBookingId, setCreatedBookingId] = useState("");
  useEffect(() => {
    if (!desktop || !newBookingOpen) return;
    document.querySelector<HTMLInputElement>("#new-booking-form input")?.focus();
    try {
      const draft = JSON.parse(window.sessionStorage.getItem(draftKey) || "{}") as Record<string, string>;
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
      for (const name of draftFields) {
        const input = document.querySelector<HTMLInputElement>(`#new-booking-form [name="${name}"]`);
        if (input && typeof draft[name] === "string" && !input.value) {
          setter?.call(input, draft[name]);
          input.dispatchEvent(new Event("input", { bubbles: true }));
        }
      }
    } catch { /* storage unavailable */ }
    const close = (event: KeyboardEvent) => { if (event.key === "Escape") setNewBookingOpen(false); };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [desktop, newBookingOpen]);
  const [past, setPast] = useState(false);
  const [employee, setEmployee] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [filter, setFilter] = useState(
    linkedBooking && payments ? "Ready to pay" : "Pending",
  );
  const [bookingTool, setBookingTool] = useState<{ id: string; tool: BookingTool; exceptionId?: string } | null>(null);
  const handledToolLink = useRef("");
  const toolReturn = useRef<HTMLElement | null>(null);
  const [paymentSelection, setPaymentSelection] = useState(payments ? linkedBooking : "");
  const [reviewingPayments, setReviewingPayments] = useState(false);
  const desk = useRef<HTMLElement>(null);
  const paymentReturn = useRef<HTMLElement>(null);
  const paymentFilters = ["Pending", "Ready to pay", "Needs attention", "Overdue", "Paid"] as const;
  const paymentSorts = ["due", "act", "amount"] as const;
  const [paymentSort, setPaymentSort] = useState<string>("due");
  const [paymentDir, setPaymentDir] = useState<SortDir>("asc");
  const tableStateReady = useRef(false);
  const [contractSort, setContractSort] = useState("date");
  const [contractDir, setContractDir] = useState<SortDir>("asc");
  const [contractSelection, setContractSelection] = useState("");
  const contractUrlReady = useRef(false);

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
  function changePaymentFilter(next: string) {
    setPaymentSelection("");
    setReviewingPayments(false);
    setFilter(next);
  }
  const saving = useRef(false);
  const bookingRequest = useRef("");
  const updated = new Date(checkedAt).toLocaleTimeString("en-DK", {
    hour: "2-digit",
    minute: "2-digit",
  });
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
  async function load() {
    if (saving.current) return;
    setError("");
    try {
      await refresh(true);
    } catch (e) {
      setError((e as Error).message);
    }
  }
  useEffect(() => {
    if (!payments) return;
    const ready = new Set(
      bookings.flatMap((b) =>
        b.members.filter((m) => m.status === "Ready to pay").map((m) => b.id + ":" + m.id),
      ),
    );
    setSelected((current) => current.filter((key) => ready.has(key)));
  }, [bookings, payments]);
  useEffect(() => {
    const savedDate = sessionStorage.getItem("stagebook-booking-date");
    const savedEmployee = sessionStorage.getItem("stagebook-employee");
    if (savedDate) {
      setSelectedDate(savedDate);
      setPast(savedDate < today());
    }
    if (savedEmployee) setEmployee(savedEmployee);
  }, []);
  const controlBookings = desktop && !payments && !contracts;
  const showQueue = !payments && !contracts && (!linkedBooking || controlBookings) && workbenchView === "queue";
  const focusBooking = linkedBooking;
  const linkedRecord = bookings.find((booking) => booking.id === focusBooking);
  const focusedDate = linkedRecord?.date;
  const viewDate = focusBooking && !controlBookings ? focusedDate || "" : selectedDate;
  const datesVisible = (Boolean(focusBooking) && !controlBookings) || workbenchView === "dates";
  useEffect(() => {
    if (!linkedBooking || !linkedRecord || payments || contracts || desktop) return;
    const openFromLink = () => {
      if (location.hash !== "#booking-details") {
        handledToolLink.current = "";
        return;
      }
      if (new URLSearchParams(location.search).get("booking") !== linkedBooking ||
        handledToolLink.current === linkedBooking) return;
      handledToolLink.current = linkedBooking;
      toolReturn.current = null;
      setError("");
      setNotice("");
      setBookingTool({ id: linkedBooking, tool: "details" });
    };
    openFromLink();
    window.addEventListener("hashchange", openFromLink);
    return () => window.removeEventListener("hashchange", openFromLink);
  }, [linkedBooking, linkedRecord, payments, contracts, desktop]);

  function openBookingTool(id: string, tool: BookingTool, trigger: HTMLElement, exceptionId?: string) {
    toolReturn.current = trigger;
    setError("");
    setNotice("");
    setBookingTool({ id, tool, exceptionId });
  }
  function closeBookingTool(pointer: boolean) {
    const trigger = toolReturn.current ?? document.getElementById("booking-details");
    const id = bookingTool?.id;
    const tool = bookingTool?.tool;
    if (trigger && pointer) trigger.dataset.pointerReturn = "true";
    toolReturn.current = null;
    setBookingTool(null);
    setError("");
    setNotice("");
    requestAnimationFrame(() => {
      const current = trigger?.isConnected && trigger.getClientRects().length ? trigger
        : document.getElementById(`booking-act-toggle-${id}`);
      if (current) {
        if (pointer) current.dataset.pointerReturn = "true";
        current.focus({ preventScroll: true });
      } else if (tool && id) {
        focusDesk("[data-booking-heading], .booking-strip input");
      }
    });
  }

  function chooseDate(date: string) {
    setSelectedDate(date);
    sessionStorage.setItem("stagebook-booking-date", date);
  }
  async function act(action: string, id?: string, data?: unknown) {
    if (saving.current) return;
    saving.current = true;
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
      if (action === "createBooking") {
        if (desktop) {
          setCreatedBookingId(bookingRequest.current);
          onSelectBooking?.(bookingRequest.current);
          setBookingQuery("");
        }
        bookingRequest.current = "";
      }
      if (result.bookingDate && !desktop) {
        setPast(result.bookingDate < today());
        chooseDate(result.bookingDate);
        setWorkbenchView("dates");
      }
      if (result.workspace && result.bookings) accept(result);
      if (result.link) {
        const url = location.origin + result.link;
        try {
          await navigator.clipboard.writeText(url);
          setNotice(
            {
              link: "Musician registration link copied.",
              contactLink: "Private band contact link copied.",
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
              ? "Saved. Check Email status for deliveries that need attention."
              : {
                  amendBooking: "Booking updated. Review the amended terms before signing.",
                  cancelBooking: "Booking cancelled.",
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
                  resolveException: "Performance exception closed.",
                  paid: "Processed payments recorded.",
                  sync: "Bookings updated from Google Sheets.",
                  retry:
                    "Email retry completed. Check email status for delivery.",
                }[action] || "Saved."),
        );
      if (action === "paid") {
        setSelected([]);
        setReviewingPayments(false);
        setPaymentSelection("");
        focusDesk("[data-payment-return]", paymentReturn.current);
      }
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }
  const venueToday = today();
  const dayCards = workbenchView === "dates"
    ? calendarDays(bookings, venueToday, { includeArchived: true })
      .filter(({ date }) => date && (past ? date < venueToday : date >= venueToday))
    : [];
  const selectedDay = dayCards.find((day) => day.date === viewDate);
  const dated = bookings
    .filter(
      (b) =>
        b.date === viewDate && (!focusBooking || focusBooking === b.id),
    )
    .sort((a, b) =>
      (showTimes(a)?.start || "99:99").localeCompare(
        showTimes(b)?.start || "99:99",
      ),
    );
  const toolBooking = bookingTool && bookings.find((booking) => booking.id === bookingTool.id);
  const activeBookingTool = toolBooking ? bookingTool : null;
  const scopedBookings = !payments ? [] : focusBooking
    ? bookings.filter((booking) => booking.id === focusBooking)
    : bookings;
  const obligations = scopedBookings.flatMap((booking) =>
    booking.companyFirst && (!booking.confirmedAt || booking.approvedVersion !== booking.version) ? [] :
    booking.members.filter((member) => !booking.companyFirst || member.attendance === "played").map((member) => ({
      booking,
      member,
      key: booking.id + ":" + member.id,
    })),
  );
  const unregistered = scopedBookings
    .filter((b) => !b.cancelled && !b.companyFirst)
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
      (o) => o.member.status !== "Paid" && !excludedFromPayment(o.member),
    )
    .reduce((sum, o) => sum + o.member.amount, missingCost);
  const readyFees = obligations.filter(({ member }) => member.status === "Ready to pay");
  const readyCost = readyFees.reduce((sum, { member }) => sum + member.amount, 0);
  const showUnregistered =
    ["Pending", "Needs attention", "Overdue"].includes(filter) &&
    unregistered.length > 0;
  const filtered = obligations.filter(({ booking, member }) =>
    filter === "Paid"
      ? member.status === "Paid"
      : filter === "Ready to pay"
        ? member.status === "Ready to pay"
        : filter === "Overdue"
          ? member.status !== "Paid" && !excludedFromPayment(member) &&
            booking.dueOn < today()
          : filter === "Needs attention"
            ? !["Ready to pay", "Paid", "Cancelled"].includes(member.status)
            : !["Paid", "Cancelled"].includes(member.status),
  );
  const byBooking = new Map<string, typeof filtered>();
  for (const row of filtered) {
    const existing = byBooking.get(row.booking.id);
    if (existing) existing.push(row);
    else byBooking.set(row.booking.id, [row]);
  }
  const groups = scopedBookings.flatMap((booking) => {
    const rows = byBooking.get(booking.id) || [];
    const heldBeforePerformance = booking.companyFirst && !booking.cancelled &&
      !booking.retentionArchived && (!booking.confirmedAt || booking.approvedVersion !== booking.version);
    const needsReview = !booking.cancelled && !booking.retentionArchived &&
      (Boolean(booking.sourceError) || booking.members.some((member) =>
        member.status === "Artist absent" || member.status === "Performance issue" ||
        member.status === "Manual payment needs reconciliation"));
    const showHeld = filter === "Pending" && heldBeforePerformance;
    const showBlocker = ["Pending", "Needs attention"].includes(filter) && needsReview;
    const showLinked = linkedBooking === booking.id && filter === "Ready to pay";
    return rows.length || showHeld || showBlocker || showLinked ? [{ booking, rows }] : [];
  }).sort(
      (a, b) =>
        a.booking.dueOn.localeCompare(b.booking.dueOn) ||
        a.booking.act.localeCompare(b.booking.act),
    );
  const reviewOpen = reviewingPayments && selected.length > 0;

  useEffect(() => {
    if (!payments || !desktop) return;
    const saved = readTableState(window.location.search, "p", { filters: paymentFilters, sorts: paymentSorts });
    if (saved.filter) setFilter(saved.filter);
    if (saved.sort) setPaymentSort(saved.sort);
    if (saved.dir) setPaymentDir(saved.dir);
    if (saved.selected && !linkedBooking) setPaymentSelection(saved.selected);
    tableStateReady.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [payments, desktop]);
  useEffect(() => {
    if (!payments || !desktop || !tableStateReady.current) return;
    const search = writeTableState(window.location.search, "p", {
      filter: filter === "Pending" ? "" : filter,
      sort: paymentSort === "due" ? "" : paymentSort,
      dir: paymentDir === "asc" ? "" : paymentDir,
      selected: paymentSelection,
    });
    if (search !== window.location.search)
      window.history.replaceState(window.history.state, "", window.location.pathname + search + window.location.hash);
  }, [payments, desktop, filter, paymentSort, paymentDir, paymentSelection]);

  function sortPayments(key: string) {
    if (paymentSort === key) setPaymentDir(paymentDir === "asc" ? "desc" : "asc");
    else {
      setPaymentSort(key);
      setPaymentDir(key === "amount" ? "desc" : "asc");
    }
  }
  const groupAmount = (rows: { member: { amount: number } }[]) => rows.reduce((sum, { member }) => sum + member.amount, 0);
  const sortedGroups = sortRows(groups, paymentSort, paymentDir, {
    due: (g) => g.booking.dueOn,
    act: (g) => g.booking.act,
    amount: (g) => groupAmount(g.rows),
  });
  const visibleTotal = groups.reduce((sum, g) => sum + groupAmount(g.rows), 0);
  const inspected = groups.find((g) => g.booking.id === paymentSelection);

  function paymentRowKeys(event: React.KeyboardEvent<HTMLElement>, index: number) {
    if (event.key === "Escape" && paymentSelection) {
      event.preventDefault();
      setPaymentSelection("");
      return;
    }
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    const next = sortedGroups[index + (event.key === "ArrowDown" ? 1 : -1)];
    if (!next) return;
    setPaymentSelection(next.booking.id);
    requestAnimationFrame(() => {
      document.querySelector<HTMLElement>(`[data-payment-row="${CSS.escape(next.booking.id)}"]`)?.focus();
    });
  }
  const sortMark = (key: string) => paymentSort === key ? (paymentDir === "asc" ? "▲" : "▼") : "";
  const ariaSort = (key: string) => paymentSort === key ? (paymentDir === "asc" ? "ascending" as const : "descending" as const) : "none" as const;

  useEffect(() => {
    if (!contracts || !desktop) return;
    const saved = readTableState(window.location.search, "c", { filters: [], sorts: ["date", "act", "signed"] });
    if (saved.sort) setContractSort(saved.sort);
    if (saved.dir) setContractDir(saved.dir);
    if (saved.selected) setContractSelection(saved.selected);
    contractUrlReady.current = true;
  }, [contracts, desktop]);
  useEffect(() => {
    if (!contracts || !desktop || !contractUrlReady.current) return;
    const search = writeTableState(window.location.search, "c", {
      sort: contractSort === "date" ? "" : contractSort,
      dir: contractDir === "asc" ? "" : contractDir,
      selected: contractSelection,
    });
    if (search !== window.location.search)
      window.history.replaceState(window.history.state, "", window.location.pathname + search + window.location.hash);
  }, [contracts, desktop, contractSort, contractDir, contractSelection]);
  const contractRows = contracts ? bookings.filter(readyToReviewContract).map((booking) => {
    const canIssue = Boolean(!booking.sourceError && booking.artistFirst && !booking.companyFirst &&
      booking.performance && booking.members.length === booking.expectedMembers && booking.fee > 0 &&
      booking.contractsVersion !== booking.version);
    const canSign = !booking.sourceError && booking.workflow.action === "sign";
    return { booking, canIssue, canSign, signed: booking.members.filter((member) => member.signed).length };
  }) : [];
  const sortedContracts = sortRows(contractRows, contractSort, contractDir, {
    date: (r) => r.booking.date,
    act: (r) => r.booking.act,
    signed: (r) => r.booking.members.length ? r.signed / r.booking.members.length : -1,
  });
  const issuable = contractRows.filter((r) => r.canIssue);
  const inspectedContract = contractRows.find((r) => r.booking.id === contractSelection);
  function sortContracts(key: string) {
    if (contractSort === key) setContractDir(contractDir === "asc" ? "desc" : "asc");
    else { setContractSort(key); setContractDir("asc"); }
  }
  async function issueAll() {
    for (const row of issuable) {
      if (!(await act("issueContracts", row.booking.id))) break;
    }
  }
  useEffect(() => {
    if (!payments || !linkedBooking) return;
    setPaymentSelection(linkedBooking);
  }, [payments, linkedBooking]);

  function renderPaymentRecord(booking: View, rows: { booking: View; member: View["members"][number]; key: string }[]) {
    const statuses = rows.length ? rows.map(({ member }) => member) : booking.members;
    const progress = paymentProgress(booking, statuses, filter);
    const visibleKeys = new Set(rows.map(({ key }) => key));
    const displayedMembers = [
      ...statuses,
      ...booking.members.filter((member) => !statuses.some((item) => item.id === member.id)),
    ];
    return (
<section className="payment-record" aria-label={`Payout details for ${booking.act}`}>
                    <div className="payment-booking-content">
                      <p className="workflow-card-blocker" data-attention={progress.attention || undefined}>{progress.subtitle}</p>
                      <BookingPaymentSplit booking={booking} />
                      {displayedMembers.map((member) => {
                        const key = booking.id + ":" + member.id;
                        return <article className="payment-person" key={key}>
                          <div className="section-title">
                            {member.status === "Ready to pay" && visibleKeys.has(key) ? (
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
                              {displayWorkflowPaymentAmount(member)}
                            </strong>
                          </div>
                          <p className="payment-person-meta">
                            {member.status}
                            {member.paymentType ? " · " + member.paymentType : ""}
                            {booking.dueOn < today() &&
                              member.status !== "Paid" &&
                              !excludedFromPayment(member) &&
                              visibleKeys.has(key) &&
                              " · Overdue"}
                          </p>
                        </article>;
                      })}
                    </div>
                  </section>
    );
  }

  function nextAction(booking: View, focused = false) {
    const { action } = booking.workflow;
    if (action === "issue")
      return (
        <button type="button" className="action-primary" disabled={busy}
          onClick={() => void act("issueContracts", booking.id)}>
          {bookingActionLabels.issue}
        </button>
      );
    if (action === "confirm" || action === "pay" || action === "sign") {
      let label: string = bookingActionLabels[action];
      if (action === "confirm" && !focused) label = "Open in Calendar";
      if (action === "pay" && focused) label = "Open payment queue";
      if (action === "sign" && focused && booking.artistFirst && !booking.companyFirst) label = "Review and countersign";
      return <a className={"button " + (action === "confirm" && !focused ? "secondary" : "action-primary")}
        href={href(bookingDestination(booking.id, action))}>{label}</a>;
    }
    return null;
  }

  const singleBookingLink = Boolean(linkedBooking && !payments && !contracts && !desktop);

  function values(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    return Object.fromEntries(new FormData(event.currentTarget));
  }
  function renderBookingTools(booking: View, primaryTool?: BookingTool) {
    const canCorrect = !booking.cancelled && !booking.members.some((member) => member.paymentId);
    return (
      <div className="booking-act-tools" role="group" aria-label={"Booking tools for " + booking.act}>
        {(Object.keys(bookingToolLabels) as BookingTool[]).filter((key) => key !== primaryTool && (key !== "correction" || canCorrect) &&
          (key !== "changes" || (desktop && snapshot.database && !booking.retentionArchived))).map((key) => (
          <button key={key} type="button" className="booking-tool-button" aria-haspopup="dialog"
            id={key === "details" && focusBooking === booking.id ? "booking-details" : undefined}
            onBlur={(event) => clearPointerReturn(event.currentTarget)}
            onKeyDown={(event) => clearPointerReturn(event.currentTarget)}
            onClick={(event) => openBookingTool(booking.id, key, event.currentTarget)}>
            {key === "changes" && booking.cancelled ? "Change history" : bookingToolLabels[key]}
            {key === "email" && booking.mail.some(needsEmailAttention) && <>
              <span className="booking-mail-marker" aria-hidden="true" />
              <span className="sr-only"> (needs attention)</span>
            </>}
          </button>
        ))}
      </div>
    );
  }

  function bookingNext(booking: View, focused = false) {
    const { action, label, reason } = booking.workflow;
    const attendance = attendanceReview(booking);
    const reviewAttendance = attendance?.needsAttention && !booking.sourceError &&
      !["Cancelled", "Complete"].includes(label);
    const emailIssue = action === "details" && !booking.sourceError && !reviewAttendance &&
      !booking.members.some((member) => signingTask(booking, member) === "reissue") &&
      booking.mail.some((mail) =>
        ["invitation", "contract", "receipt"].includes(mail.kind) &&
        !(booking.registrationExpired && mail.registration) && needsEmailAttention(mail) &&
        reason === (mail.error || `Check ${mail.kind} delivery.`),
      );
    const hint = venueNextStep(booking);
    const text = reviewAttendance
      ? attendance.lineup ? "Attendance was recorded with an incomplete lineup." : "Review the reported attendance before closing this booking."
      : action === "details" ? mailIssueText(reason) ?? hint?.detail ?? null
      : action === "none" && hint && hint.title !== label ? `${hint.title}. ${hint.detail}`
      : hint?.detail ?? null;
    const tool: BookingTool | undefined = reviewAttendance || action === "details" ? (emailIssue ? "email" : "details") : undefined;
    const primary = tool ? (
      <button type="button" className="action-primary" aria-haspopup="dialog"
        onClick={(event) => openBookingTool(booking.id, tool, event.currentTarget, attendance?.firstExceptionId)}>
        {reviewAttendance ? "Review attendance" : emailIssue ? "Check email status" : bookingActionLabels.details}
      </button>
    ) : nextAction(booking, focused);
    return { text, primary, tool, exceptionId: reviewAttendance ? attendance?.firstExceptionId : undefined };
  }

  function renderAct(booking: View) {
    if (controlBookings) {
      return <article className="booking-act booking-act-card performance-record">
        <PerformanceOverview booking={booking} titleAs="h3" />
        <a className="button secondary" href={href(bookingDestination(booking.id))}>View booking</a>
      </article>;
    }
    const next = bookingNext(booking);
    return (
      <article className="booking-act booking-act-card performance-record">
        <PerformanceOverview booking={booking} titleAs="h3" />
        {next.primary && <div className="booking-queue-next">
          {next.text && <p>{next.text}</p>}
          {next.primary}
        </div>}
        {renderBookingTools(booking, next.tool)}
      </article>
    );
  }

  function renderFocusedBooking(booking: View, inline = false) {
    const next = bookingNext(booking, true);
    const paidPayments = new Map(snapshot.workspace.payments.filter((payment) =>
      payment.kind === "Payment" && !payment.voidReason && date.safeParse(payment.paidOn).success,
    ).map((payment) => [payment.id, payment.paidOn]));
    const paidDates = new Map(booking.members.flatMap((member) => {
      const paidOn = member.paymentId && paidPayments.get(member.paymentId);
      return paidOn && member.status === "Paid" ? [[member.id, paidOn] as const] : [];
    }));
    const signedContracts = new Set(snapshot.workspace.contracts.filter((contract) => contract.finalized).map((contract) => contract.id));
    return <BookingRecord key={booking.id} booking={booking} workflowText={next.text}
      primary={inline && next.tool ? null : next.primary} inline={inline}
      tools={inline ? renderInlineBookingTools(booking, next.exceptionId) : renderBookingTools(booking)}
      paidDates={paidDates} signedContracts={signedContracts} onViewContract={onViewContract} contractBusy={viewingContract}
      canReviewException={(member) => canResolveMember(booking, member)} primaryExceptionId={next.exceptionId}
      onReviewException={(member, trigger) => openBookingTool(booking.id, "details", trigger, member.id)} />;
  }

  function renderInlineBookingTools(booking: View, exceptionId?: string) {
    const canChange = snapshot.database && !booking.retentionArchived;
    const canCorrect = !booking.retentionArchived && !booking.cancelled &&
      !booking.members.some((member) => member.paymentId);
    return <div className="control-booking-sections">
      <section className="control-booking-section" aria-labelledby="selected-email-heading">
        <h3 id="selected-email-heading">Email status</h3>
        {renderBookingTool(booking, "email", undefined, true)}
      </section>
      {(canChange || canCorrect) &&
        <section className="control-booking-section" aria-labelledby="selected-changes-heading">
          <h3 id="selected-changes-heading">{booking.cancelled ? "Booking changes" : "Change or cancel booking"}</h3>
          {canChange && renderBookingTool(booking, "changes", undefined, true)}
          {canCorrect &&
            <details className="booking-tool-secondary quiet-disclosure">
              <summary>{bookingToolLabels.correction}</summary>
              {renderBookingTool(booking, "correction", undefined, true)}
            </details>}
        </section>}
      {renderBookingTool(booking, "details", exceptionId, true)}
    </div>;
  }

  function renderBookingTool(booking: View, tool: BookingTool, exceptionId?: string, inline = false) {
    const canCorrect = !booking.cancelled && !booking.members.some((member) => member.paymentId);
    const tasks = booking.members.filter((member) => canResolveMember(booking, member) || signingTask(booking, member));
    const action = nextAction(booking);
    const attendance = attendanceReview(booking);
    const canShareRegistration = !booking.registrationClosed && !booking.registrationExpired;
    const blocker = booking.workflow.action === "details" && !booking.sourceError && !tasks.length
      ? booking.registrationExpired && booking.mail.some((mail) => mail.registration && needsEmailAttention(mail))
        && !booking.mail.some((mail) => !mail.registration && needsEmailAttention(mail))
        ? "Registration closed after the show."
        : mailIssueText(booking.workflow.reason)
      : undefined;
    const needsRegistration = canShareRegistration && (!booking.performance || booking.members.length < booking.expectedMembers);
    const emailTasks = booking.mail.filter((mail) => !(booking.registrationExpired && mail.registration) &&
      (needsEmailAttention(mail) || mail.status === "pending"));
    const sentCount = booking.mail.filter((mail) => mail.status === "sent").length;
    const history = booking.mail.filter((mail) => !emailTasks.includes(mail));
    const invitation = bookingInvitationProgress(booking.mail, snapshot.database);
    const canManageInvitation = needsRegistration && !booking.performance;
    const canResend = canManageInvitation && !booking.mail.some((mail) =>
      mail.kind === "invitation" && ["pending", "uncertain", "failed"].includes(mail.status));
    const MoreTools = inline ? "section" : "details";
    const EmailHistory = inline ? "div" : "details";
    const content = <>
        {tool === "details" && <>
          {booking.sourceError && <p className="error">{booking.sourceError}</p>}
          {attendance && <section className="booking-attendance-report" aria-label="Attendance report">
            <h3>{attendance.title}</h3>
            {booking.confirmedBy && <p className="fine">Recorded by {booking.confirmedBy}</p>}
            {attendance.note && <p className="booking-attendance-note">{attendance.note}</p>}
            {attendance.lineup && <p className="fine">This report does not register unlisted musicians or create a payment.</p>}
            {attendance.resolved && <details className="quiet-disclosure">
              <summary>Resolved attendance exceptions</summary>
              <ul className="booking-attendance-resolved">
                {booking.members.filter((member) => member.exceptionResolution).map((member) => <li key={member.id}>
                  <strong>{member.name}</strong> · {member.exceptionResolution!.reason}
                </li>)}
              </ul>
            </details>}
          </section>}
          {!inline && action && <div className="booking-tool-next">{action}</div>}
          {!inline && !action && !booking.sourceError && !tasks.length && !attendance?.needsAttention && <p className="booking-tool-summary">
            {blocker || booking.workflow.label}
          </p>}
          {booking.registrationExpired && !booking.registrationClosed && blocker !== "Registration closed after the show." &&
            <p className="booking-tool-summary">Registration closed after the show.</p>}
          {!inline && needsRegistration && <button type="button" className="secondary" disabled={busy}
            onClick={() => void act(booking.performance ? "link" : "contactLink", booking.id)}>
            {booking.performance ? "Copy musician registration link" : "Copy private band contact link"}
          </button>}
          {tasks.length > 0 && <ul className="booking-member-list booking-task-list">
            {tasks.map((member) => <li className="booking-task" key={member.id}>
              <strong>{member.name}</strong>
              {signingTask(booking, member) === "reissue" && <p className="fine">
                {member.signatureStatus === "Expired" ? "Signing link expired" : "Signing link revoked"}
              </p>}
              {canResolveMember(booking, member) && (
                <details className="booking-form quiet-disclosure" open={exceptionId === member.id || undefined}>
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
              {signingTask(booking, member) === "reissue" && (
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
              {signingTask(booking, member) === "copy" && (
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

            </li>)}
          </ul>}
          {inline && canShareRegistration && !booking.cancelled && !booking.retentionArchived &&
            <section className="control-booking-section" aria-labelledby={"band-links-" + booking.id}>
              <h3 id={"band-links-" + booking.id}>Links for the band</h3>
              <ul className="booking-links">
                <li><span><strong>Band contact page</strong><small>Private page for {booking.contactName || "the band contact"}</small></span>
                  <button type="button" className="secondary" disabled={busy} onClick={() => void act("contactLink", booking.id)}>Copy</button></li>
                <li><span><strong>Musician sign-up link</strong><small>Anyone in the band can join with it</small></span>
                  <button type="button" className="secondary" disabled={busy} onClick={() => void act("link", booking.id)}>Copy</button></li>
              </ul>
            </section>}
          {(!inline || (!booking.cancelled && !booking.retentionArchived)) && <MoreTools className={inline ? "control-booking-section" : "booking-tool-secondary quiet-disclosure"}>
            {inline ? <h3>Booking tools</h3> : <summary>More booking tools</summary>}
            {!inline && canShareRegistration && <div className="section-title">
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
            </div>}
            {!inline && booking.performance && <details className="booking-form quiet-disclosure">
              <summary>Performance schedule</summary>
              <Schedule booking={booking} />
            </details>}
            {tariffWarning(booking.date, booking.fee) && (
              <p className="fine">
                {tariffWarning(booking.date, booking.fee)}
              </p>
            )}
            {!booking.cancelled && !booking.sourceError && (
              <VenueNotes
                key={booking.id + ":notes:" + (booking.venueNotes ?? "")}
                notes={booking.venueNotes}
                busy={busy}
                save={(venueNotes) => void act("venueNotes", booking.id, { venueNotes })}
              />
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
                <details className="booking-form quiet-disclosure">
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
            {!inline && <details className="booking-form quiet-disclosure">
              <summary>Booking progress</summary>
              <BookingChecklist booking={booking} />
            </details>}
            {!inline && <p>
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
            </p>}

            {!calendarAttendance(booking, today()).reason && booking.workflow.action !== "confirm" &&
              <a className="action-quiet" href={href(bookingDestination(booking.id, "confirm"))}>
                {booking.confirmedAt ? "Correct attendance in Calendar" : "Record changes in Calendar"}
              </a>}
          </MoreTools>}
        </>}
        {tool === "changes" && <BookingChangeForm key={booking.version} booking={booking} busy={busy} inline={inline}
          onChange={(action, data) => void act(action, booking.id, data)} />}
        {tool === "correction" && (
          canCorrect ? <form className="booking-form booking-correction-form"
            onSubmit={(event) => {
              const fields = values(event);
              void act("correctBooking", booking.id, {
                reason: fields.reason,
                memberId:
                  fields.memberId || undefined,
              });
            }}
          >
            <p className="fine">Reopens registration and requires a new company signature. Recorded attendance is kept.</p>
            {booking.members.length > 0 && <label>
              Remove musician
              <select name="memberId" defaultValue="">
                <option value="">
                  Keep all musicians
                </option>
                {booking.members.map((member) => (
                  <option
                    key={member.id}
                    value={member.id}
                  >
                    {member.name}{booking.members.filter((entry) => entry.name === member.name).length > 1 ? " · " + member.email : ""}
                  </option>
                ))}
              </select>
            </label>}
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
              className="action-primary"
              disabled={busy}
            >
              Reopen booking
            </button>

          </form> : <p>This booking can’t be reopened after cancellation or payment.</p>
        )}
        {tool === "email" && <>
          <p className="booking-tool-summary">{emailTasks.length ? `${emailTasks.length} ${emailTasks.length === 1 ? "delivery to check" : "deliveries to check"}`
            : sentCount ? `${sentCount} sent · Nothing needs action` : "No active email deliveries."}</p>
          {emailTasks.map((mail) => (
            <div className="invite-row" key={mail.id}>
              <BookingEmailCopy mail={mail} database={snapshot.database} />
              {mail.status === "failed" && mail.kind !== "verification" && (
                <button type="button" className="secondary" disabled={busy}
                  onClick={() => void act("retry", booking.id, { mailId: mail.id })}>Retry email</button>
              )}
              {mail.kind === "receipt" && ["failed", "uncertain"].includes(mail.status) && (
                <button type="button" className="secondary" disabled={busy}
                  onClick={() => void act("receiptLink", booking.id, { mailId: mail.id })}>Copy signed contract link</button>
              )}
            </div>
          ))}
          {canManageInvitation && invitation.action === "refresh" && (
            <button type="button" className="secondary" disabled={busy || Boolean(refreshingInvitation)}
              onClick={() => void refreshInvitation(booking.id)}>
              {refreshingInvitation === booking.id ? "Checking…" : "Refresh email status"}
            </button>
          )}
          {canResend && <button type="button" className="secondary" disabled={busy}
            onClick={() => void act("resendInvitation", booking.id)}>Resend booking invitation</button>}
          {history.length > 0 && <EmailHistory className={inline ? "control-booking-mail-history" : "booking-tool-secondary quiet-disclosure"}>
            {!inline && <summary>Email history · {history.length}</summary>}
            {history.slice().reverse().map((mail) => (
              <div className="invite-row" key={mail.id}><BookingEmailCopy mail={mail} database={snapshot.database} /></div>
            ))}
          </EmailHistory>}
        </>}
    </>;
    if (inline) return <div className="booking-tool-content">{content}</div>;
    return (
      <BookingToolDialog key={booking.id + ":" + tool} tool={tool} act={booking.act}
        busy={busy || refreshingInvitation === booking.id} onClose={closeBookingTool}>
        {error && <p className="error" role="alert">{error}</p>}
        {notice && <p className="banner" role="status">{notice}</p>}
        {content}
      </BookingToolDialog>
    );
  }

  return (
    <section
      ref={desk}
      className={
        payments || contracts
          ? "booking-workspace"
          : "booking-workspace bookings-screen"
      }
      data-desktop-bookings={controlBookings || undefined}
      data-record-link={singleBookingLink || undefined}
      data-workbench-dates={workbenchView === "dates" || undefined}
      aria-label={payments ? "Pending payments" : "Bookings"}
    >
      {singleBookingLink && (
        <a className="performance-back" href={href(workspacePath("Bookings"))}>
          <span aria-hidden="true">←</span> Bookings
        </a>
      )}
      {error && !activeBookingTool && (
        <p className="error" role="alert" data-booking-error tabIndex={-1}>
          {error}
        </p>
      )}
      {notice && !activeBookingTool && (
        <p className="banner" role="status">
          {notice}
        </p>
      )}
      {linkedBooking && !singleBookingLink && !controlBookings && (
        <p className="booking-focus-links">
          {payments && focusedDate && (
            <a href={href(bookingDestination(focusBooking))}>Back to this booking</a>
          )}
          <a href={href(workspacePath("Bookings"))}>
            {payments && focusedDate ? "All bookings" : "Back to all bookings"}
          </a>
        </p>
      )}
      {linkedBooking && !linkedRecord && (
        <p className="panel">This booking is unavailable.</p>
      )}
      {contracts && desktop ? (
        <div className="desk-ledger-grid contract-grid">
          <div>
            {issuable.length > 1 && (
              <div className="bulk-bar">
                <span>{issuable.length} bookings are ready for signing requests.</span>
                <button type="button" className="action-primary" disabled={busy} onClick={() => void issueAll()}>
                  Issue all {issuable.length}
                </button>
              </div>
            )}
            <div className="desk-ledger-table-wrap">
              <table className="desk-ledger-table contract-table">
                <caption className="sr-only">Contracts to review. Use arrow keys to move between rows and Escape to close the details.</caption>
                <thead>
                  <tr>
                    <th scope="col" aria-sort={contractSort === "act" ? (contractDir === "asc" ? "ascending" : "descending") : "none"}>
                      <button type="button" className="sort-button" onClick={() => sortContracts("act")}>Booking <span aria-hidden="true">{contractSort === "act" ? (contractDir === "asc" ? "▲" : "▼") : ""}</span></button></th>
                    <th scope="col" aria-sort={contractSort === "date" ? (contractDir === "asc" ? "ascending" : "descending") : "none"}>
                      <button type="button" className="sort-button" onClick={() => sortContracts("date")}>Show <span aria-hidden="true">{contractSort === "date" ? (contractDir === "asc" ? "▲" : "▼") : ""}</span></button></th>
                    <th scope="col">Status</th>
                    <th scope="col" className="num" aria-sort={contractSort === "signed" ? (contractDir === "asc" ? "ascending" : "descending") : "none"}>
                      <button type="button" className="sort-button" onClick={() => sortContracts("signed")}>Signed <span aria-hidden="true">{contractSort === "signed" ? (contractDir === "asc" ? "▲" : "▼") : ""}</span></button></th>
                    <th scope="col"><span className="sr-only">Action</span></th>
                  </tr>
                </thead>
                <tbody>
                  {sortedContracts.map(({ booking, canIssue, canSign, signed }, index) => {
                    const { attention } = contractProgress(booking);
                    return (
                      <tr key={booking.id} tabIndex={0} data-row-id={booking.id}
                        aria-selected={contractSelection === booking.id}
                        onClick={() => setContractSelection(contractSelection === booking.id ? "" : booking.id)}
                        onKeyDown={(event) => {
                          if ((event.key === "Enter" || event.key === " ") && event.target === event.currentTarget) {
                            event.preventDefault();
                            setContractSelection(booking.id);
                          } else if (event.key === "Escape") setContractSelection("");
                          else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                            event.preventDefault();
                            const next = sortedContracts[index + (event.key === "ArrowDown" ? 1 : -1)];
                            if (!next) return;
                            setContractSelection(next.booking.id);
                            requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-row-id="${CSS.escape(next.booking.id)}"]`)?.focus());
                          }
                        }}>
                        <th scope="row"><strong>{booking.act}</strong><small>{contractProgress(booking).subtitle}</small></th>
                        <td>{queueDateLabel(booking.date)}</td>
                        <td><span className="desk-status" data-tone={attention ? "today" : canSign ? "ok" : undefined}>{canSign ? "Ready to sign" : canIssue ? "Ready to issue" : booking.contractStatus}</span></td>
                        <td className="num">{booking.members.length ? signed + " / " + booking.members.length : "—"}</td>
                        <td className="row-action">
                          {canSign ? <a className="row-action-link" href={href(bookingDestination(booking.id, "sign"))} onClick={(event) => event.stopPropagation()}>{bookingActionLabels.sign}</a>
                            : canIssue ? <button type="button" className="row-action-link" disabled={busy}
                              onClick={(event) => { event.stopPropagation(); void act("issueContracts", booking.id); }}>Issue requests</button> : null}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                {sortedContracts.length > 0 && (
                  <tfoot><tr>
                    <th scope="row" colSpan={3}>{sortedContracts.length} {sortedContracts.length === 1 ? "contract" : "contracts"} to review</th>
                    <td className="num">{contractRows.reduce((n, r) => n + r.signed, 0)} / {contractRows.reduce((n, r) => n + r.booking.members.length, 0)}</td>
                    <td />
                  </tr></tfoot>
                )}
              </table>
              {!sortedContracts.length && <p className="compact-empty">No booking contracts to review.</p>}
            </div>
          </div>
          <aside className="desk-ledger-detail contract-inspector" aria-label="Contract details">
            {inspectedContract ? (
              <>
                <button type="button" className="action-quiet inspector-close" onClick={() => setContractSelection("")}>Close <kbd>Esc</kbd></button>
                {desktop && snapshot.database && !inspectedContract.booking.retentionArchived && <button type="button" className="action-quiet" aria-haspopup="dialog"
                      onClick={(event) => openBookingTool(inspectedContract.booking.id, "changes", event.currentTarget)}>Change history</button>}
                <ul className="contract-card-list">
                  <BookingContractProgress booking={inspectedContract.booking}>
                    {inspectedContract.canSign && <a className="button action-primary contract-card-button" href={href(bookingDestination(inspectedContract.booking.id, "sign"))}>{bookingActionLabels.sign}</a>}
                    {inspectedContract.canIssue && <button className={(inspectedContract.canSign ? "secondary" : "action-primary") + " contract-card-button"} type="button" disabled={busy}
                      onClick={() => void act("issueContracts", inspectedContract.booking.id)}>Issue signing requests</button>}
                    {!inspectedContract.canSign && !inspectedContract.canIssue && <a className="action-quiet contract-card-button" href={href(bookingDestination(inspectedContract.booking.id))}>Open booking</a>}
                  </BookingContractProgress>
                </ul>
              </>
            ) : (
              <p className="inspector-empty">Select a contract to see who has signed. <kbd>↑</kbd> <kbd>↓</kbd> moves between rows.</p>
            )}
          </aside>
        </div>
      ) : contracts ? (
        <ul className="contract-card-list" aria-label="Contracts to review">
          {bookings
            .filter(readyToReviewContract)
            .map((booking) => {
              const canIssue = !booking.sourceError && booking.artistFirst && !booking.companyFirst &&
                booking.performance && booking.members.length === booking.expectedMembers && booking.fee > 0 &&
                booking.contractsVersion !== booking.version;
              const canSign = !booking.sourceError && booking.workflow.action === "sign";
              return (
                <BookingContractProgress key={booking.id} booking={booking}>
                  {canSign && <a className="button action-primary contract-card-button" href={href(bookingDestination(booking.id, "sign"))}>
                    {bookingActionLabels.sign}
                  </a>}
                  {canIssue && <button className={(canSign ? "secondary" : "action-primary") + " contract-card-button"} type="button" disabled={busy}
                    onClick={() => void act("issueContracts", booking.id)}>Issue signing requests</button>}
                  {!canSign && !canIssue && <a className="action-quiet contract-card-button" href={href(bookingDestination(booking.id))}>
                    Open booking
                  </a>}
                </BookingContractProgress>
              );
            })}
          {!bookings.some(readyToReviewContract) &&
            <li className="compact-empty">No booking contracts to review.</li>}
        </ul>
      ) : !payments ? (
        <>
          {(!linkedBooking || controlBookings) && <>
            {!desktop && <h1 className="sr-only">Bookings</h1>}
            <div className="booking-controls">
              
              <div className="booking-strip" role="group" aria-label="Booking controls">
                {!desktop && <label className="booking-masthead-search">
                  <WorkspaceIcon name="search" />
                  <input type="search" aria-label="Find an active booking"
                    placeholder="Search" value={bookingQuery}
                    onChange={(event) => {
                      setBookingQuery(event.target.value);
                      if (workbenchView === "dates") {
                        chooseDate("");
                        setWorkbenchView("queue");
                      }
                    }}
                    onKeyDown={(event) => {
                      if (event.key === "Escape" && bookingQuery) {
                        event.preventDefault();
                        setBookingQuery("");
                      }
                    }} />
                </label>}
                <button type="button" className="action-primary booking-strip-new" aria-expanded={newBookingOpen}
                  aria-controls="new-booking-form" onClick={() => setNewBookingOpen(!newBookingOpen)}>
                  {desktop && newBookingOpen ? "Close form" : "New booking"}
                </button>
                <button
                  type="button"
                  className="action-quiet booking-options-toggle"
                  popoverTarget="booking-options"
                  aria-haspopup="true"
                  aria-label="Manage bookings"
                  title="Manage bookings"
                >
                  <span>Manage</span>
                </button>
                <div
                  id="booking-options"
                  className="booking-options"
                  popover="auto"
                >
                  {!desktop && <button type="button" popoverTarget="booking-options" popoverTargetAction="hide"
                    onClick={() => {
                      chooseDate("");
                      setBookingQuery("");
                      setWorkbenchView(workbenchView === "dates" ? "queue" : "dates");
                    }}>
                    {workbenchView === "dates" ? "Open work queue" : "Browse by date"}
                  </button>}
                  {!snapshot.database && <button
                    type="button"
                    popoverTarget="booking-options"
                    popoverTargetAction="hide"
                    onClick={() => void act("sync")}
                    disabled={busy}
                  >
                    Sync from Google Sheet
                  </button>}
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
              <div className="booking-create" id="new-booking-form" hidden={!newBookingOpen}
                onInput={(event) => {
                  if (!desktop) return;
                  try {
                    const form = (event.target as HTMLElement).closest("form");
                    if (!form) return;
                    const data = new FormData(form);
                    const draft: Record<string, string> = {};
                    for (const name of draftFields) draft[name] = String(data.get(name) ?? "");
                    window.sessionStorage.setItem(draftKey, JSON.stringify(draft));
                  } catch { /* storage unavailable */ }
                }}>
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
                        if (desktop) clearBookingDraft();
                        form.reset();
                        setNewBookingOpen(false);
                        focusDesk(desktop ? ".desk-ledger-select[aria-pressed=true], .booking-options-toggle" : ".booking-strip-new");
                        setFeeDraft({ date: "", fee: 0 });
                      }
                    });
                  }}
                >
                  <p className="show-create-heading">New booking{desktop && <button type="button" className="action-quiet"
                    onClick={() => setNewBookingOpen(false)}>Close</button>}</p>
                  <fieldset className="booking-create-section">
                    <legend>The show</legend>
                    <label>
                      Artist or band
                      <input name="act" required maxLength={300} />
                    </label>
                    <label>
                      Date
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
                    <div className="booking-create-pair">
                      <label>
                        Start
                        <input name="start" type="time" required />
                      </label>
                      <label>
                        End
                        <input name="end" type="time" required />
                      </label>
                    </div>
                    <p className="fine">The band sees these times. An end before the start means after midnight.</p>
                  </fieldset>
                  <fieldset className="booking-create-section">
                    <legend>Band contact</legend>
                    <label>
                      Name
                      <input name="contactName" required maxLength={300} autoComplete="off" />
                    </label>
                    <label>
                      Email
                      <input
                        name="contactEmail"
                        type="email"
                        required
                        maxLength={254}
                        autoComplete="off"
                      />
                    </label>
                    <label>
                      <span>Phone <span className="optional">optional</span></span>
                      <input name="contactPhone" type="tel" maxLength={50} autoComplete="off" />
                    </label>
                  </fieldset>
                  <fieldset className="booking-create-section">
                    <legend>Fee</legend>
                    <div className="booking-create-pair">
                      <label>
                        Per musician (DKK)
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
                          inputMode="decimal"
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
                          inputMode="decimal"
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
                  </fieldset>
                  <fieldset className="booking-create-section">
                    <legend>For the band</legend>
                    <label>
                      <span>Notes <span className="optional">optional, shown on their night sheet</span></span>
                      <textarea name="venueNotes" rows={3} maxLength={1000}
                        placeholder="Parking, load-in, backline, house rules" />
                    </label>
                    <label>
                      Booked by
                      <input name="booker" required maxLength={300} />
                    </label>
                  </fieldset>
                  <div className="booking-create-submit">
                    <button className="action-primary" disabled={busy}>{busy ? "Saving…" : "Save and email the band"}</button>
                    <p className="fine">The band contact gets a link to confirm the lineup.</p>
                  </div>
                </form>
              </div>
            </div>
          </>}
          {showQueue && (desktop ? (
            <DesktopBookings key={createdBookingId} selectedId={linkedBooking || createdBookingId}
              onSelect={(id) => onSelectBooking?.(id)} bookings={bookings} query={bookingQuery} clearQuery={() => setBookingQuery("")}
              renderBooking={(booking) => renderFocusedBooking(booking, true)} />
          ) : <BookingsWorkbench bookings={bookings} query={bookingQuery} renderAct={renderAct} />)}
          {datesVisible && (!focusBooking || controlBookings) && (
            <div className="booking-toolbar">
              <button type="button" className="action-quiet workbench-dates-back" onClick={() => {
                chooseDate("");
                setWorkbenchView("queue");
              }}>
                <span aria-hidden="true">←</span> Work queue
              </button>
              {!viewDate && (
                <div
                  className="booking-segments screen-switch"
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
          {datesVisible && !bookings.length && (
            <p className="panel">
              Add dates, act names, contact emails and musician counts to the
              Bookings tab in your Google Sheet, then update bookings.
              Invitations and reminders run automatically once booking
              automation is enabled.
            </p>
          )}
          {datesVisible &&
            bookings.length > 0 &&
            !viewDate &&
            !dayCards.length && (
              <p className="panel">
                {past ? "No past bookings." : "No upcoming bookings."}
              </p>
            )}
          {datesVisible && (!focusBooking || controlBookings) && !viewDate && (
            <div className="calendar-days booking-scheduled-days">
              {dayCards.map((day) => (
                <div key={day.date} className="calendar-day">
                  <button type="button" className="calendar-day-title" aria-expanded={false} data-booking-day={day.date}
                    onClick={() => {
                      chooseDate(day.date);
                      focusDesk("[data-booking-day][aria-expanded=true]");
                    }}>
                    <ScheduledDayContent day={day} today={venueToday} />
                  </button>
                </div>
              ))}
            </div>
          )}
          {singleBookingLink && linkedRecord && renderFocusedBooking(linkedRecord)}
          {(!focusBooking || controlBookings) && datesVisible && viewDate && (
            <>
              <section className="booking-day-card is-expanded">
                {selectedDay && <div className="calendar-day">
                  <button type="button" className="calendar-day-title" aria-expanded={true} data-booking-day={selectedDay.date}
                    onClick={() => {
                      chooseDate("");
                      focusDesk(`[data-booking-day="${selectedDay.date}"]`);
                    }}>
                    <ScheduledDayContent day={selectedDay} today={venueToday} />
                  </button>
                </div>}
                <div className="booking-day-body">
                  {dated.map((booking) => (
                    <BookingActDisclosure key={booking.id} booking={booking} meta={booking.workflow.label}>
                      {renderAct(booking)}
                    </BookingActDisclosure>
                  ))}
                </div>
              </section>
            </>
          )}
        </>
      ) : (
        <div className="payment-desk" data-desk-open={Boolean(paymentSelection || reviewOpen)}>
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
              <small>{readyFees.length} {readyFees.length === 1 ? "fee" : "fees"}</small>
            </button>
            <div className="payment-summary-stat">
              <span>Not ready yet</span>
              <strong>{money(pendingCost)}</strong>
              <small>Waiting for shows or signatures</small>
            </div>
            <p className="fine">Pay from your bank as usual, then record the payment here with the date it was paid.</p>
          </div>
          <div className="filter-pills payment-filter-strip" role="group" aria-label="Payment status">
            {([
              ["Pending", "Pending", "Pending"],
              ["Ready to pay", "Ready", "Ready to pay"],
              ["Needs attention", "Attention", "Needs attention"],
              ["Overdue", "Overdue", "Overdue"],
              ["Paid", "Paid", "Paid bookings"],
            ] as const).map(([value, label, name]) => (
              <button key={value} type="button" aria-pressed={filter === value} aria-label={name}
                data-payment-return={filter === value || undefined}
                onClick={() => changePaymentFilter(value)}>{label}</button>
            ))}
          </div>
          {desktop && (
            <div className="desk-ledger-grid payment-grid">
              <div className="desk-ledger-table-wrap">
                <table className="desk-ledger-table payment-table">
                  <caption className="sr-only">Payments, {filter}. Use arrow keys to move between rows and Escape to close the details.</caption>
                  <thead>
                    <tr>
                      <th scope="col" aria-sort={ariaSort("act")}><button type="button" className="sort-button" onClick={() => sortPayments("act")}>Booking <span aria-hidden="true">{sortMark("act")}</span></button></th>
                      <th scope="col" aria-sort={ariaSort("due")}><button type="button" className="sort-button" onClick={() => sortPayments("due")}>Due <span aria-hidden="true">{sortMark("due")}</span></button></th>
                      <th scope="col">Status</th>
                      <th scope="col" className="num" aria-sort={ariaSort("amount")}><button type="button" className="sort-button" onClick={() => sortPayments("amount")}>Amount <span aria-hidden="true">{sortMark("amount")}</span></button></th>
                      <th scope="col"><span className="sr-only">Action</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {sortedGroups.map(({ booking, rows }, index) => {
                      const members = rows.length ? rows.map(({ member }) => member) : booking.members;
                      const progress = paymentProgress(booking, members, filter);
                      const overdue = rows.some(({ member }) => member.status !== "Paid" && !excludedFromPayment(member)) && booking.dueOn < today();
                      const ready = rows.filter(({ member }) => member.status === "Ready to pay").length;
                      return (
                        <tr key={booking.id} tabIndex={0} data-payment-row={booking.id}
                          aria-selected={paymentSelection === booking.id}
                          data-selected={paymentSelection === booking.id || undefined}
                          onClick={(event) => { paymentReturn.current = event.currentTarget; setReviewingPayments(false); setPaymentSelection(paymentSelection === booking.id ? "" : booking.id); }}
                          onKeyDown={(event) => {
                            if ((event.key === "Enter" || event.key === " ") && event.target === event.currentTarget) {
                              event.preventDefault();
                              setReviewingPayments(false);
                              setPaymentSelection(booking.id);
                            } else paymentRowKeys(event, index);
                          }}>
                          <th scope="row"><strong>{booking.act}</strong><small>{progress.subtitle}</small></th>
                          <td>{queueDateLabel(booking.dueOn)}</td>
                          <td>
                            <span className="desk-status" data-tone={overdue ? "late" : progress.attention ? "today" : ready ? "ok" : undefined}>
                              {overdue ? "Overdue" : progress.attention ? "Needs attention" : ready ? ready + " ready" : filter === "Paid" ? "Paid" : "Pending"}
                            </span>
                          </td>
                          <td className="num">{rows.length ? money(groupAmount(rows)) : "—"}</td>
                          <td className="row-action">{ready > 0 && <button type="button" className="row-action-link" disabled={busy}
                            onClick={(event) => {
                              event.stopPropagation();
                              paymentReturn.current = event.currentTarget;
                              setSelected(rows.filter(({ member }) => member.status === "Ready to pay").map(({ key }) => key));
                              setPaymentSelection(booking.id);
                              setReviewingPayments(true);
                              focusDesk("[data-review-heading]");
                            }}>Record payment</button>}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                  {groups.length > 0 && (
                    <tfoot>
                      <tr>
                        <th scope="row" colSpan={3}>{groups.length} {groups.length === 1 ? "booking" : "bookings"} in this view</th>
                        <td className="num">{money(visibleTotal)}</td>
                        <td />
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
              <aside className="desk-ledger-detail payment-inspector" aria-label="Payout details">
                {inspected ? (
                  <>
                    <button type="button" className="action-quiet inspector-close" onClick={() => setPaymentSelection("")}>Close <kbd>Esc</kbd></button>
                    {desktop && snapshot.database && !inspected.booking.retentionArchived && <button type="button" className="action-quiet" aria-haspopup="dialog"
                      onClick={(event) => openBookingTool(inspected.booking.id, "changes", event.currentTarget)}>Change history</button>}
                    {renderPaymentRecord(inspected.booking, inspected.rows)}
                  </>
                ) : (
                  <p className="inspector-empty">Select a booking to see who is owed what. <kbd>↑</kbd> <kbd>↓</kbd> moves between rows.</p>
                )}
              </aside>
            </div>
          )}
          {!desktop && <ul className="payment-groups">
            {groups.map(({ booking, rows }) => {
              const expanded = paymentSelection === booking.id;
              const dated = /^\d{4}-\d{2}-\d{2}$/.test(booking.dueOn) &&
                Number.isFinite(Date.parse(booking.dueOn + "T00:00:00Z"));
              const statuses = rows.length ? rows.map(({ member }) => member) : booking.members;
              const progress = paymentProgress(booking, statuses, filter);
              const visibleKeys = new Set(rows.map(({ key }) => key));
              const displayedMembers = [
                ...statuses,
                ...booking.members.filter((member) => !statuses.some((item) => item.id === member.id)),
              ];
              return <li key={booking.id}>
                <details className="calendar-day payment-booking" data-dated={dated} open={expanded}>
                  <summary className="calendar-day-title payment-booking-summary" onClick={(event) => {
                    event.preventDefault();
                    paymentReturn.current = event.currentTarget;
                    setReviewingPayments(false);
                    setPaymentSelection(expanded ? "" : booking.id);
                  }}>
                    <DayCardContent date={booking.dueOn} title={booking.act} due
                      meta={progress.subtitle + (!dated ? " · Due date pending" : "")} />
                  </summary>
                  {expanded && renderPaymentRecord(booking, rows)}
                </details>
              </li>;
            })}
          </ul>}
          {!groups.length && !showUnregistered && (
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
            <details className="payment-missing quiet-disclosure">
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
          {reviewOpen && (
            <>
            <button type="button" className="link payment-review-back" onClick={() => {
              setReviewingPayments(false);
              focusDesk("[data-payment-review], [data-payment-return]", paymentReturn.current);
            }}>
              <span aria-hidden="true">←</span> Back to payments
            </button>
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
                Review {selected.length}{" "}
                {selected.length === 1 ? "payment" : "payments"}
              </h2>
              <p>Pay outside Stagebook, then record it below. Stagebook does not move money.</p>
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
              {bookings.filter((booking) => booking.members.some((member) => selected.includes(booking.id + ":" + member.id)))
                .map((booking) => <PaymentInstructions key={checkedAt + ":" + booking.id + ":" + booking.members
                  .filter((member) => selected.includes(booking.id + ":" + member.id)).map((member) => member.id).join(":")}
                  booking={booking} members={booking.members.filter((member) => selected.includes(booking.id + ":" + member.id))} />)}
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
                <button disabled={busy}>{busy ? "Recording…" : "Record selected payments"}</button>
                <button
                  type="button"
                  className="action-quiet"
                  onClick={() => {
                    setSelected([]);
                    setReviewingPayments(false);
                    if (paymentReturn.current?.isConnected) paymentReturn.current.focus({ preventScroll: true });
                    else focusDesk("[data-payment-return]");
                  }}
                >
                  Clear selection
                </button>
              </div>
            </form>
            </>
          )}
          {!reviewOpen && selected.length > 0 && (
            <div className="payment-desk-footer">
              <button type="button" className="payment-review-link action-primary" data-payment-review onClick={() => {
                setReviewingPayments(true);
                focusDesk("[data-review-heading]");
              }}>
                Review {selected.length} selected <WorkspaceIcon name="arrow" />
              </button>
            </div>
          )}
        </div>
      )}
      {activeBookingTool && toolBooking && renderBookingTool(toolBooking, activeBookingTool.tool, activeBookingTool.exceptionId)}
    </section>
  );
}
export function clearBookingDraft() {
  try { window.sessionStorage.removeItem(draftKey); } catch { /* storage unavailable */ }
}
const draftKey = "stagebook-new-booking-draft";
const draftFields = ["date", "act", "start", "end", "contactName", "booker", "fee"] as const;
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
  query,
  renderAct,
}: {
  bookings: View[];
  query: string;
  renderAct: (booking: View) => ReactNode;
}) {
  const [showAllWaiting, setShowAllWaiting] = useState(false);
  const items = bookingQueueItems(bookings);
  const search = query.trim().toLocaleLowerCase();
  const matches = search
    ? items.filter((item) => item.booking.act.toLocaleLowerCase().includes(search))
    : [];
  const groups = [
    { id: "blockers", label: "Needs attention", items: items.filter((item) => item.group === "blockers") },
    { id: "venue", label: "To review", items: items.filter((item) => item.group === "venue") },
    { id: "waiting", label: "Waiting", items: items.filter((item) => item.group === "waiting") },
  ].filter((group) => group.items.length > 0);

  return (
    <section className="booking-queue booking-work-list" aria-label="Work queue">
      {search ? (
        <div className="calendar-period">
          <header className="calendar-period-head"><h2 className="calendar-period-title">Search results · {matches.length}</h2></header>
          {matches.length
            ? <BookingQueueRows items={matches} renderAct={renderAct} />
            : <p className="booking-queue-empty" role="status">No active bookings match that name.</p>}
        </div>
      ) : groups.length ? (
        <>
          {groups.map((group) => {
            const waiting = group.id === "waiting";
            return (
              <section key={group.id} className="calendar-period" data-lane={group.id} aria-labelledby={"bookings-lane-" + group.id}>
                <header className="calendar-period-head">
                  <h2 className="calendar-period-title" id={"bookings-lane-" + group.id}>{group.label} · {group.items.length}</h2>
                  {waiting && group.items.length > 3 && (
                    <button type="button" className="calendar-past-toggle" aria-expanded={showAllWaiting}
                      aria-controls="waiting-bookings" onClick={() => setShowAllWaiting(!showAllWaiting)}>
                      {showAllWaiting ? "Show fewer" : "See all"} <span aria-hidden="true">→</span>
                    </button>
                  )}
                </header>
                <div id={waiting ? "waiting-bookings" : undefined}>
                  <BookingQueueRows items={waiting && !showAllWaiting ? group.items.slice(0, 3) : group.items}
                    renderAct={renderAct} />
                </div>
              </section>
            );
          })}
        </>
      ) : (
        <p className="booking-queue-empty">
          {bookings.length ? "No bookings need action right now." : "No bookings yet. Add one to get started."}
        </p>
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

function clearPointerReturn(element: HTMLElement) {
  delete element.dataset.pointerReturn;
}

function needsEmailAttention(mail: View["mail"][number]) {
  return ["failed", "uncertain"].includes(mail.status) || (mail.status === "pending" && Boolean(mail.error));
}

type BookingMember = View["members"][number];

function signingTask(booking: View, member: BookingMember) {
  if (booking.cancelled || booking.sourceError || member.paymentId ||
    (booking.companyFirst && !(booking.confirmedAt && member.attendance === "played" && !member.exceptionResolution)) ||
    !member.signingDeadline) return null;
  if (["Expired", "Revoked"].includes(member.signatureStatus)) return "reissue";
  return member.signingDeadline >= today() && member.contractId && !member.signed ? "copy" : null;
}

function BookingActDisclosure({ booking, date = booking.date, due, meta, children }: {
  booking: View;
  date?: string;
  due?: boolean;
  meta?: string;
  children: ReactNode;
}) {
  const day = new Date(date + "T00:00:00Z");
  const valid = Number.isFinite(day.getTime()) && day.toISOString().slice(0, 10) === date;
  return (
    <details className="calendar-day booking-act-disclosure" data-dated={valid}>
      <summary className="calendar-day-title" id={"booking-act-toggle-" + booking.id}
        onBlur={(event) => clearPointerReturn(event.currentTarget)}
        onKeyDown={(event) => clearPointerReturn(event.currentTarget)}>
        <DayCardContent date={date} title={booking.act} due={due} meta={meta || (valid ? undefined : "Date pending")} />
      </summary>
      <div className="booking-act-expanded">{children}</div>
    </details>
  );
}

function BookingQueueRows({ items, renderAct }: {
  items: ReturnType<typeof bookingQueueItems<View>>;
  renderAct: (booking: View) => ReactNode;
}) {
  return (
    <ul className="calendar-days booking-work-rows">
      {items.map(({ booking, title, detail, cta, group, attendance }) => {
        const note = attendance?.needsAttention && !booking.sourceError ? attendance.title : group === "blockers" ? bookingIssueLabel(booking.sourceError, detail)
          : group === "waiting" ? (title === "Check booking progress" ? booking.workflow.label : title) : null;
        const history = !attendance?.needsAttention && attendance?.note ? "Attendance note" : "";
        const meta = [note || cta, history].filter(Boolean).join(" · ");
        const payment = booking.workflow.action === "pay" && !attendance?.needsAttention;
        return (
          <li key={booking.id}>
            <BookingActDisclosure booking={booking} date={payment ? booking.dueOn : booking.date} due={payment}
              meta={meta || undefined}>
              {renderAct(booking)}
            </BookingActDisclosure>
          </li>
        );
      })}
    </ul>
  );
}

function VenueNotes({
  notes,
  busy,
  save,
}: {
  notes?: string;
  busy: boolean;
  save: (venueNotes: string) => void;
}) {
  return (
    <details className="quiet-disclosure">
      <summary>{notes ? "Edit notes for the band" : "Add notes for the band"}</summary>
      <form
        className="booking-form"
        onSubmit={(event) => {
          event.preventDefault();
          save(String(new FormData(event.currentTarget).get("venueNotes") ?? ""));
        }}
      >
        <label>
          Notes for the band (shown on their night sheet)
          <textarea name="venueNotes" rows={3} maxLength={1000} defaultValue={notes} />
        </label>
        <button disabled={busy}>Save notes</button>
      </form>
    </details>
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
  return (
    <details className="quiet-disclosure">
      <summary>Adjust technical notes</summary>
      <form
        className="booking-form"
        onSubmit={(event) => {
          event.preventDefault();
          save(Object.fromEntries(new FormData(event.currentTarget)));
        }}
      >
        <label>
          Notes for technicians (optional)
          <textarea
            name="technicalNotes"
            rows={2}
            maxLength={1000}
            defaultValue={performance.technicalNotes}
          />
        </label>
        <button disabled={busy}>Save technical notes</button>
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
      {p.technicalNotes && <p>Notes · {p.technicalNotes}</p>}
      {p.requests && <p>Requests · {p.requests}</p>}
    </div>
  ) : (
    <p className="fine">
      Waiting for the band contact to complete the schedule.
    </p>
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
  mail, database,
}: {
  mail: Pick<BookingMail, "kind" | "status" | "error" | "to">;
  database?: boolean;
}) {
  const { title, label, detail } = bookingMailStatus(mail, database);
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

function PaymentInstructions({ booking, members }: {
  booking: View;
  members: View["members"];
}) {
  const [open, setOpen] = useState(false);
  return (
    <details className="quiet-disclosure payment-instructions" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>Payment instructions · {booking.act}</summary>
      {open && <PaymentAccountList booking={booking} members={members} />}
    </details>
  );
}

function PaymentAccountList({ booking, members }: {
  booking: View;
  members: View["members"];
}) {
  const [accounts, setAccounts] = useState<Account[]>();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const memberIds = members.map(({ id }) => id).join(":");
  useEffect(() => {
    const selectedIds = new Set(memberIds.split(":"));
    let current = true;
    request(undefined, "?accounts=" + encodeURIComponent(booking.id)).then((result) => {
      if (current) setAccounts(result.accounts.filter((account: Account) => selectedIds.has(account.memberId)));
    }).catch((e: Error) => {
      if (current) setError(e.message);
    });
    return () => { current = false; };
  }, [booking.id, memberIds, attempt]);

  return <div className="payment-instructions-body">
    {error ? <>
      <p className="error" role="alert">{error}</p>
      <button type="button" className="secondary" onClick={() => { setError(""); setAttempt((value) => value + 1); }}>Try again</button>
    </> : !accounts ? <p role="status">Loading payment instructions…</p> : members.map((member) => {
      const account = accounts.find((value) => value.memberId === member.id);
      return <div className="booking-account" key={member.id}>
        {account ? <PaymentDetails method={member.paymentType} account={account} bookingId={booking.id} />
          : <p>{member.name} · Payment instructions unavailable.</p>}
      </div>;
    })}
  </div>;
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

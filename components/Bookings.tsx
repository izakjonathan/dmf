"use client";
import { deviceName } from "@/lib/device-name";
import { readyToReviewContract, signatureCount } from "@/lib/contract-payment-view";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { signingDeadline } from "@/lib/bookings";
import { bookingToolLabels, BookingToolDialog, type BookingTool } from "./BookingToolDialog";
import { BookingChangeForm } from "./BookingChangeForm";
import { BookingDashboard, type DashboardMenuItem, type DashboardPanel } from "./BookingDashboard";
import { BandPictureEditor } from "./BandPictureEditor";
import { bandPicture } from "@/lib/band-gradient";
import { SignUpCode } from "./SignUpCode";
import { CalmBookingBoard, CalmDialog, CalmNewBooking, useBookingPanel } from "./CalmBookings";
import { CalmContracts } from "./CalmContracts";
import { CalmPayments, CalmToday } from "./CalmPages";
import { parseKroner } from "@/lib/amount";
import { calendarAttendance, calendarClock } from "@/lib/calendar-view";
import { bookingActionLabels, bookingDestination, mailIssueText, bookingInvitationProgress, venueNextStep, workflowLabel } from "@/lib/workflow-copy";
import { hasCpr, money, needsCpr, tariffWarning, today } from "@/lib/model";
import type { WorkspaceView } from "@/lib/workspace-view";
import { readTableState, sortRows, writeTableState, type SortDir } from "@/lib/table-state";
import { attendanceReview, canResolveMember } from "@/lib/booking-workbench";
import "./booking-queue.css";
import { SendContracts } from "./SendContracts";
import { BookingChecklist, BookingEmailCopy, PaymentInstructions, Schedule, TechnicalSchedule, VenueNotes, type View, needsEmailAttention, request, signingTask } from "./BookingParts";

export default function Bookings({
  payments = false,
  contracts = false,
  focusBooking: linkedBooking = "",
  snapshot,
  accept,
  refresh,
  onViewContract,
  viewingContract = false,
  initialCreate = false,
  onSelectBooking,
  onCloseBooking,
  calmPage = "bookings",
  onNavigate,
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
  onSelectBooking?: (id: string) => void;
  onCloseBooking?: () => void;
  /** In the new layout: Today's dashboard or the Bookings board. */
  calmPage?: "today" | "bookings";
  /** Moves to another page of the new layout. */
  onNavigate?: (page: "Payments" | "Calendar" | "Running order") => void;
}) {
  const { bookings } = snapshot;
  const [newBookingOpen, setNewBookingOpen] = useState(initialCreate);
  const [localBooking, setLocalBooking] = useState("");
  const wide = useBookingPanel();
  const [employee, setEmployee] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [bookingTool, setBookingTool] = useState<{ id: string; tool: BookingTool } | null>(null);
  const toolReturn = useRef<HTMLElement | null>(null);
  const desk = useRef<HTMLElement>(null);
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
  const saving = useRef(false);
  const bookingRequest = useRef("");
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
  async function load() {
    if (saving.current) return;
    setError("");
    try {
      await refresh(true);
    } catch (e) {
      setError((e as Error).message);
    }
  }
  useEffect(() => { setEmployee(deviceName()); }, []);

  function openBookingTool(id: string, tool: BookingTool, trigger: HTMLElement) {
    toolReturn.current = trigger;
    setError("");
    setNotice("");
    setBookingTool({ id, tool });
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
        onSelectBooking?.(bookingRequest.current);
        bookingRequest.current = "";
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
                  confirmTentative: "Booking confirmed. The band contact is emailed their link.",
                  sendContracts: "Contracts sent. Check email status for delivery.",
                  approve:
                    "Venue signature saved. Check email status for each signing request.",
                  resendInvitation:
                    "Current invitation queued for the next email run.",
                  reissue:
                    "New signing link created. Check email status for delivery.",
                  resolveException: "Saved. No fee is waiting for this musician.",
                  paid: "Processed payments recorded.",
                  retry:
                    "Email retry completed. Check email status for delivery.",
                }[action] || "Saved."),
        );
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }
  const toolBooking = bookingTool && bookings.find((booking) => booking.id === bookingTool.id);
  const activeBookingTool = toolBooking ? bookingTool : null;

  useEffect(() => {
    if (!contracts) return;
    const saved = readTableState(window.location.search, "c", { filters: [], sorts: ["date", "act", "signed"] });
    if (saved.sort) setContractSort(saved.sort);
    if (saved.dir) setContractDir(saved.dir);
    if (saved.selected) setContractSelection(saved.selected);
    contractUrlReady.current = true;
  }, [contracts]);
  useEffect(() => {
    if (!contracts || !contractUrlReady.current) return;
    const search = writeTableState(window.location.search, "c", {
      sort: contractSort === "date" ? "" : contractSort,
      dir: contractDir === "asc" ? "" : contractDir,
      selected: contractSelection,
    });
    if (search !== window.location.search)
      window.history.replaceState(window.history.state, "", window.location.pathname + search + window.location.hash);
  }, [contracts, contractSort, contractDir, contractSelection]);
  const contractRows = contracts ? bookings.filter(readyToReviewContract).map((booking) => {
    const canIssue = Boolean(!booking.sourceError && booking.artistFirst && !booking.companyFirst &&
      booking.performance && booking.members.length === booking.expectedMembers && booking.fee > 0 &&
      booking.contractsVersion !== booking.version);
    const canSign = !booking.sourceError && booking.workflow.action === "sign";
    return { booking, canIssue, canSign, signed: signatureCount(booking).signed };
  }) : [];
  const sortedContracts = sortRows(contractRows, contractSort, contractDir, {
    date: (r) => r.booking.date,
    act: (r) => r.booking.act,
    signed: (r) => signatureCount(r.booking).needed ? r.signed / signatureCount(r.booking).needed : -1,
  });
  const issuable = contractRows.filter((r) => r.canIssue);
  function sortContracts(key: string) {
    if (contractSort === key) setContractDir(contractDir === "asc" ? "desc" : "asc");
    else { setContractSort(key); setContractDir("asc"); }
  }
  async function issueAll() {
    for (const row of issuable) {
      if (!(await act("issueContracts", row.booking.id))) break;
    }
  }

  /** Pick who gets a contract, and send. */
  function sendList(booking: View) {
    const people = booking.members.filter((member) => member.signatureStatus === "Ready to send");
    return <SendContracts key={booking.id + ":" + people.map((member) => member.id).join()} people={people} busy={busy}
      onSend={(memberIds) => void act("sendContracts", booking.id, { memberIds })} />;
  }

  function nextAction(booking: View, focused = false) {
    const { action } = booking.workflow;
    if (action === "send") return focused ? sendList(booking)
      : <a className="button action-primary" href={bookingDestination(booking.id)}>{bookingActionLabels.send}</a>;
    if (action === "book")
      return (
        <button type="button" className="action-primary" disabled={busy}
          onClick={() => void act("confirmTentative", booking.id)}>
          {bookingActionLabels[action]}
        </button>
      );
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
      if (action === "sign" && focused && booking.artistFirst && !booking.companyFirst) label = "Review and countersign";
      return <a className={"button " + (action === "confirm" && !focused ? "secondary" : "action-primary")}
        href={bookingDestination(booking.id, action)}>{label}</a>;
    }
    return null;
  }

  function values(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    return Object.fromEntries(new FormData(event.currentTarget));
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
      ? attendance.lineup ? "Not everyone who played has registered." : "Open the booking to say whether a fee is due."
      : action === "details" ? mailIssueText(reason) ?? hint?.detail ?? null
      : action === "none" && hint && hint.title !== label ? `${hint.title}. ${hint.detail}`
      : hint?.detail ?? null;
    const tool: BookingTool | undefined = reviewAttendance || action === "details" ? (emailIssue ? "email" : "details") : undefined;
    const primary = tool ? (
      <button type="button" className="action-primary" aria-haspopup="dialog"
        onClick={(event) => openBookingTool(booking.id, tool, event.currentTarget)}>
        {reviewAttendance ? "Review attendance" : emailIssue ? "Check email status" : bookingActionLabels.details}
      </button>
    ) : nextAction(booking, focused);
    return { text, primary, tool };
  }

  /** The booking as a small dashboard (control center): next step, the four steps, musicians, notes and the rest. */
  function renderBookingDashboard(booking: View) {
    const next = bookingNext(booking, true);
    const attendance = attendanceReview(booking);
    const live = !booking.cancelled && !booking.sourceError && !booking.retentionArchived;
    const canChange = snapshot.database && !booking.retentionArchived;
    const canCorrect = !booking.retentionArchived && !booking.cancelled && !booking.members.some((member) => member.paymentId);
    const canShare = live && !booking.registrationClosed && !booking.registrationExpired;
    const hasTasks = booking.members.some((member) => canResolveMember(booking, member) || signingTask(booking, member));
    const tariff = tariffWarning(booking.date, booking.fee);
    const reviewing = Boolean(attendance?.needsAttention && next.tool === "details");
    // While waiting, the heading says for what, so the line under it doesn't have to repeat it.
    const waiting = !reviewing && !booking.cancelled && booking.workflow.action === "none" ? venueNextStep(booking) : null;
    const canCorrectAttendance = !calendarAttendance(booking, calendarClock()).reason && booking.workflow.action !== "confirm";
    const correctAttendance = <a className="button action-primary" href={bookingDestination(booking.id, "confirm")}>Correct attendance</a>;
    const unsigned = renderUnsigned(booking);
    const mustFix = booking.members.some((member) => canResolveMember(booking, member) || signingTask(booking, member) === "reissue");
    // While the band has something to add, the link to send them again is right here.
    const joining = canShare && booking.workflow.action === "none" && (!booking.performance || booking.members.length < booking.expectedMembers);
    const sendAgain = joining && <button type="button" className="desk-soft" disabled={busy}
      onClick={() => void act(booking.performance ? "link" : "contactLink", booking.id)}>
      {booking.performance ? "Copy sign-up link" : "Copy the band contact’s link"}</button>;
    const attention = booking.sourceError || attendance || hasTasks || tariff || unsigned ? <>
      {booking.sourceError && <p className="error">{booking.sourceError}</p>}
      {renderAttendanceReport(booking, reviewing)}
      {renderTaskList(booking)}
      {unsigned}
      {tariff && <p className="fine">{tariff}</p>}
    </> : undefined;
    const musicians = new Map(snapshot.workspace.musicians.map((musician) => [musician.id, musician]));
    const finalized = new Set(snapshot.workspace.contracts.filter((contract) => contract.finalized).map((contract) => contract.id));
    const signedMembers = booking.members.filter((member) => member.signed && member.contractId && finalized.has(member.contractId));
    const contact = <dl className="dash-contact">
      <div><dt>Band contact</dt><dd>{booking.contactName || "Not given"}</dd></div>
      {booking.contactEmail && <div><dt>Email</dt><dd><a href={`mailto:${booking.contactEmail}`}>{booking.contactEmail}</a></dd></div>}
      {booking.contactPhone && <div><dt>Phone</dt><dd><a href={`tel:${booking.contactPhone.replace(/[^+\d]/g, "")}`}>{booking.contactPhone}</a></dd></div>}
    </dl>;
    const panels: DashboardPanel[] = [
      { id: "links", label: canShare ? "Band contact and links" : "Band contact", value: booking.contactName || undefined, content: <>{contact}{canShare && renderBandLinks(booking)}</> },
      { id: "email", label: "Emails", value: booking.mail.length ? String(booking.mail.length) : "None",
        attention: booking.mail.some(needsEmailAttention), content: renderBookingTool(booking, "email", true) },
    ];
    if (signedMembers.length && onViewContract) panels.push({ id: "contracts", label: "Signed contracts", value: String(signedMembers.length), content: <ul className="booking-links">
      {signedMembers.map((member) => <li key={member.id}><span><strong>{member.name}</strong></span>
        <button type="button" className="secondary" aria-haspopup="dialog" disabled={viewingContract}
          onClick={() => onViewContract(member.contractId!)}>View</button></li>)}
    </ul> });
    if (live && booking.date <= today() && booking.artistFirst)
      panels.push({ id: "tickets", label: "Tickets", value: booking.operations?.ticketsSold !== undefined ? `${booking.operations.ticketsSold} sold` : "Not entered",
        content: renderTicketSales(booking) });
    if (booking.promotion && (booking.promotion.bio || booking.promotion.photoUrl || booking.promotion.website))
      panels.push({ id: "promotion", label: "Promotion", content: renderPromotion(booking) });
    if (live) panels.push({ id: "picture", label: "Band picture", hidden: true, content: <BandPictureEditor picture={bandPicture(booking)}
      note={booking.photo ? "Uploaded by the band or the venue. Shown on this booking, on the band’s page and in emails." : "The band can add its own picture on its page, or you can add one here. Until then the booking shows its gradient."}
      onSave={async (change) => {
        const result = await request({ action: "picture", id: booking.id, data: change });
        if (result.workspace && result.bookings) accept(result);
      }} /> });
    if (canChange) panels.push({ id: "changes", label: booking.cancelled ? "Change history" : "Change or cancel", hidden: true,
      content: renderBookingTool(booking, "changes", true) });
    const menu: DashboardMenuItem[] = [];
    if (canChange) menu.push({ label: booking.cancelled ? "Change history" : "Change or cancel", panel: "changes" });
    if (live) menu.push({ label: "Band picture", panel: "picture" });
    if (canCorrect) {
      panels.push({ id: "correction", label: bookingToolLabels.correction, hidden: true, content: renderBookingTool(booking, "correction", true) });
      menu.push({ label: bookingToolLabels.correction, panel: "correction" });
    }
    if (booking.performance && live && booking.contractsVersion !== booking.version && booking.approvedVersion !== booking.version) {
      panels.push({ id: "schedule", label: "Performance schedule", hidden: true, content: <TechnicalSchedule
        key={booking.id + ":" + booking.version} performance={booking.performance} busy={busy}
        save={(fields) => void act("technicalSchedule", booking.id, fields)} /> });
      menu.push({ label: "Edit performance schedule", panel: "schedule" });
    }
    if (canCorrectAttendance && !(reviewing && !hasTasks))
      menu.push({ label: booking.confirmedAt ? "Correct attendance in Calendar" : "Record changes in Calendar",
        href: bookingDestination(booking.id, "confirm") });
    return <BookingDashboard key={booking.id} booking={booking} today={today()}
      next={{ label: reviewing ? attendance?.title : booking.workflow.action === "pay" ? "Ready to pay" : booking.workflow.action === "confirm" ? "Who played?" : waiting?.title, text: waiting ? waiting.detail : reviewing && attendance?.note ? null : next.text, panel: next.tool === "email" ? "email" : undefined,
        primary: sendAgain || (next.tool !== "details" ? next.primary : reviewing && booking.workflow.action === "pay" ? nextAction(booking, true) : reviewing && !hasTasks && canCorrectAttendance ? correctAttendance : null) }}
      attention={attention} problem={Boolean(booking.sourceError || attendance?.needsAttention || mustFix)}
      cprMissing={(member) => { const musician = musicians.get(member.musicianId); return Boolean(musician && needsCpr(musician) && !hasCpr(musician)); }}
      canEditNotes={live}
      notesEditor={<form className="booking-form" onSubmit={(event) => {
        event.preventDefault();
        void act("venueNotes", booking.id, { venueNotes: String(new FormData(event.currentTarget).get("venueNotes") ?? "") });
      }}>
        <label>Notes for the band (shown on their night sheet)
          <textarea name="venueNotes" rows={4} maxLength={1000} defaultValue={booking.venueNotes} /></label>
        <button disabled={busy}>Save notes</button>
      </form>}
      panels={panels} menu={menu} />;
  }

  function renderAttendanceReport(booking: View, titled = false) {
    const attendance = attendanceReview(booking);
    return <>
          {attendance && <section className="booking-attendance-report" aria-label="Attendance report">
            {!titled && <h3>{attendance.title}</h3>}
            {attendance.note ? <p>{booking.confirmedBy || "The venue"} wrote “{attendance.note}”.</p>
              : booking.confirmedBy && <p>Recorded by {booking.confirmedBy}.</p>}
            {attendance.lineup && <p>A note does not register or pay anyone.</p>}
            {attendance.resolved && <details className="quiet-disclosure">
              <summary>Who did not play</summary>
              <ul className="booking-attendance-resolved">
                {booking.members.filter((member) => member.exceptionResolution).map((member) => <li key={member.id}>
                  <strong>{member.name}</strong> · {member.exceptionResolution!.reason}
                </li>)}
              </ul>
            </details>}
          </section>}
    </>;
  }

  /** Someone did not play as agreed. Staff already wrote why, so the venue only answers whether a fee is still due. */
  function renderNoShow(booking: View, member: View["members"][number]) {
    const absent = member.attendance === "absent";
    return <form className="booking-form" onSubmit={(event) => {
      const fields = values(event);
      const note = String(fields.reason ?? "").trim() || booking.attendanceNote?.trim();
      void act("resolveException", booking.id, { memberId: member.id, by: fields.by, accepted: true,
        reason: absent ? ["Did not play, no fee", note].filter(Boolean).join(": ").slice(0, 1000) : note });
    }}>
      <p>{absent ? "Did not play. Is it right that no fee is due?" : "There was a problem with the performance. What did you agree about the fee?"}</p>
      {!absent && <label>What you agreed
        <input name="reason" required minLength={5} maxLength={1000} /></label>}
      <label>Your name
        <input name="by" required minLength={2} maxLength={300} defaultValue={employee} /></label>
      <button className="desk-soft" disabled={busy}>{absent ? "Yes, no fee is due" : "The fee is settled"}</button>
    </form>;
  }

  /** Everyone the venue is waiting for a signature from, with a link to send them again. */
  function renderUnsigned(booking: View) {
    if (booking.workflow.label !== "Waiting for signatures") return null;
    const people = booking.members.filter((member) => !member.signed && member.contractId && member.signatureStatus !== "Ready to send" &&
      !member.exceptionResolution && member.attendance !== "absent" && !signingTask(booking, member));
    return people.length > 0 && <ul className="dash-chase">
      {people.map((member) => <li key={member.id}><strong>{member.name}</strong>
        <button type="button" className="link" disabled={busy} aria-label={`Copy signing link for ${member.name}`}
          onClick={() => void act("signingLink", booking.id, { memberId: member.id })}>Copy signing link</button></li>)}
    </ul>;
  }

  function renderTaskList(booking: View) {
    const tasks = booking.members.filter((member) => canResolveMember(booking, member) || signingTask(booking, member));
    return <>
          {tasks.length > 0 && <ul className="booking-member-list booking-task-list">
            {tasks.map((member) => <li className="booking-task" key={member.id}>
              <strong>{member.name}</strong>
              {signingTask(booking, member) === "reissue" && <p className="fine">
                {member.signatureStatus === "Expired" ? "Signing link expired" : "Signing link revoked"}
              </p>}
              {canResolveMember(booking, member) && renderNoShow(booking, member)}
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
              {signingTask(booking, member) === "copy" && <p className="fine">Has not signed, so this fee cannot be paid yet.</p>}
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
    </>;
  }

  function renderBandLinks(booking: View) {
    const canShareRegistration = !booking.registrationClosed && !booking.registrationExpired;
    const inline = true;
    return <>
          {inline && canShareRegistration && !booking.cancelled && !booking.retentionArchived &&
            <section className="control-booking-section" aria-labelledby={"band-links-" + booking.id}>
              <h3 id={"band-links-" + booking.id}>Links for the band</h3>
              <ul className="booking-links">
                <li><span><strong>Band contact page</strong><small>Private page for {booking.contactName || "the band contact"}</small></span>
                  <button type="button" className="secondary" disabled={busy} onClick={() => void act("contactLink", booking.id)}>Copy</button></li>
                <li><span><strong>Musician sign-up link</strong><small>Anyone in the band can join with it</small></span>
                  <button type="button" className="secondary" disabled={busy} onClick={() => void act("link", booking.id)}>Copy</button></li>
              </ul>
              {booking.link && <SignUpCode path={booking.link} />}
            </section>}
    </>;
  }

  function renderTicketSales(booking: View) {
    return <>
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
    </>;
  }

  function renderPromotion(booking: View) {
    return <>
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
    </>;
  }

  function renderBookingTool(booking: View, tool: BookingTool, inline = false) {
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
    const invitation = bookingInvitationProgress(booking.mail);
    const canManageInvitation = needsRegistration && !booking.performance;
    const canResend = canManageInvitation && !booking.mail.some((mail) =>
      mail.kind === "invitation" && ["pending", "uncertain", "failed"].includes(mail.status));
    const MoreTools = inline ? "section" : "details";
    const EmailHistory = inline ? "div" : "details";
    const content = <>
        {tool === "details" && <>
          {booking.sourceError && <p className="error">{booking.sourceError}</p>}
          {renderAttendanceReport(booking)}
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
          {renderTaskList(booking)}
          {inline && renderBandLinks(booking)}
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
            {renderTicketSales(booking)}
            {renderPromotion(booking)}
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

            {!calendarAttendance(booking, calendarClock()).reason && booking.workflow.action !== "confirm" &&
              <a className="action-quiet" href={bookingDestination(booking.id, "confirm")}>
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
            <p className="fine">Reopens registration and requires a new venue signature. Recorded attendance is kept.</p>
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
              <BookingEmailCopy mail={mail} />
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
              <div className="invite-row" key={mail.id}><BookingEmailCopy mail={mail} /></div>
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

  if (payments) {
    return (
      <section ref={desk} className="calm-bookings">
        {error && <p className="error" role="alert">{error}</p>}
        {notice && <p className="banner" role="status">{notice}</p>}
        <CalmPayments bookings={bookings} payments={snapshot.workspace.payments} busy={busy}
          onRecord={async (members, fields) => Boolean(await act("paid", undefined, { ...fields, members }))}
          instructions={(booking, members, onMissing) => <PaymentInstructions booking={booking} members={members} onMissing={onMissing} />}
          dialog={(content, close) => <CalmDialog label="Record payment" busy={busy} onClose={() => { setError(""); close(); }}>
            {error && <p className="error" role="alert">{error}</p>}{content}</CalmDialog>} />
      </section>
    );
  }

  if (contracts) {
    return (
      <section ref={desk} className="calm-bookings">
        {error && !activeBookingTool && <p className="error" role="alert">{error}</p>}
        {notice && !activeBookingTool && <p className="banner" role="status">{notice}</p>}
        <CalmContracts rows={sortedContracts} selectedId={contractSelection} sort={contractSort} descending={contractDir === "desc"}
          onSort={sortContracts} onSelect={setContractSelection}
          issueAll={issuable.length > 1 && <div className="contract-bulk">
            <p>{issuable.length} bookings are ready for signing requests.</p>
            <button type="button" className="desk-soft" disabled={busy} onClick={() => void issueAll()}>Issue all {issuable.length}</button>
          </div>}
          renderSend={(booking) => booking.workflow.action === "send" ? sendList(booking) : null}
          renderActions={({ booking, canSign, canIssue }) => <>
            {snapshot.database && !booking.retentionArchived && <button type="button" className="desk-soft" aria-haspopup="dialog"
              onClick={(event) => openBookingTool(booking.id, "changes", event.currentTarget)}>Change history</button>}
            {canSign && <a className="button action-primary" href={bookingDestination(booking.id, "sign")}>{bookingActionLabels.sign}</a>}
            {canIssue && <button type="button" className={canSign ? "desk-soft" : "action-primary"} disabled={busy}
              onClick={() => void act("issueContracts", booking.id)}>Issue signing requests</button>}
            {!canSign && !canIssue && <a className={booking.workflow.action === "send" ? "desk-soft" : "button action-primary"} href={bookingDestination(booking.id)}>Open booking</a>}
          </>} />
        {activeBookingTool && toolBooking && renderBookingTool(toolBooking, activeBookingTool.tool)}
      </section>
    );
  }

  const open = bookings.find((booking) => booking.id === (localBooking || linkedBooking));
  const openCalm = (id: string) => {
    setError(""); setNotice("");
    // On Today the booking opens over Today; elsewhere it gets its own address.
    if (calmPage === "today") setLocalBooking(id); else onSelectBooking?.(id);
  };
  // With room for it, the Bookings page keeps the selected booking open beside the list.
  const beside = wide && calmPage === "bookings" && bookings.length > 0;
  const newCalm = () => { setError(""); setNotice(""); setNewBookingOpen(true); };
  const messages = <>
    {error && <p className="error" role="alert">{error}</p>}
    {notice && <p className="banner" role="status">{notice}</p>}
  </>;
  return (
    <section ref={desk} className="calm-bookings">
      {!open && !beside && !newBookingOpen && messages}
      {calmPage === "today" ? <CalmToday snapshot={snapshot} onOpen={openCalm} onNew={newCalm}
        onPayments={() => onNavigate?.("Payments")} onRunningOrder={() => onNavigate?.("Running order")} onCalendar={() => onNavigate?.("Calendar")}
        renderAction={(booking) => {
          if (booking.workflow.action === "send")
            return <button type="button" className="action-primary" onClick={() => openCalm(booking.id)}>{bookingActionLabels.send}</button>;
          const next = bookingNext(booking, true); return next.tool ? null : next.primary ?? null; }}
        describe={(booking) => bookingNext(booking, true).text || workflowLabel(booking.workflow)} />
        : <CalmBookingBoard bookings={bookings} selectedId={linkedBooking} onNew={newCalm} onOpen={openCalm}
          panel={beside ? (booking) => <>{!newBookingOpen && messages}{renderBookingDashboard(booking)}</> : undefined} />}
      {open && !beside && !newBookingOpen && <CalmDialog key={open.id} label={open.act} wide onPicture onClose={() => {
        setError(""); setNotice("");
        if (localBooking) setLocalBooking(""); else onCloseBooking?.();
      }}>
        {messages}
        {renderBookingDashboard(open)}
      </CalmDialog>}
      {newBookingOpen && <CalmDialog label="New booking" bare busy={busy} onClose={() => { setError(""); setNewBookingOpen(false); }}>
        <CalmNewBooking bookings={bookings} busy={busy} error={error} onSave={async (answers, tentative, id) => {
          bookingRequest.current ||= id;
          const saved = await act("createBooking", undefined, {
            act: answers.act, date: answers.date, start: answers.start, end: answers.end,
            contactName: answers.contactName, contactEmail: answers.contactEmail,
            contactPhone: answers.contactPhone.trim() || undefined,
            venueNotes: answers.venueNotes.trim() || undefined, booker: answers.booker,
            tentative, requestId: bookingRequest.current,
            fee: parseKroner(answers.fee),
            ticketPrice: parseKroner(answers.ticketPrice || "0"),
          });
          if (saved) setNewBookingOpen(false);
          return Boolean(saved);
        }} />
      </CalmDialog>}
    </section>
  );
}
export function clearBookingDraft() {
  try { window.sessionStorage.removeItem(draftKey); } catch { /* storage unavailable */ }
}
const draftKey = "stagebook-new-booking-draft";

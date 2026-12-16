"use client";
import { SchemeSwitch } from "./SchemeSwitch";
import { bookingDestination } from "@/lib/workflow-copy";
import { readTableState, sortRows, writeTableState, type SortDir } from "@/lib/table-state";
import CommandPalette from "./CommandPalette";
import { navCounts } from "@/lib/control-nav";
import type { CommandItem } from "@/lib/command-search";
import TaxFields from "./TaxFields";
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useRef,
  type FormEvent,
  type ReactNode,
} from "react";
import {
  bandKey,
  isoWeek,
  money,
  net,
  tariff,
  today,
  type ClientWorkspace,
  type Musician,
  type Payment,
  type SignedContract,
  type Venue,
  hasCpr,
  needsCpr,
} from "@/lib/model";

import Bookings, { clearBookingDraft } from "./Bookings";
import ControlCenter from "./ControlCenter";
import DesktopOverview from "./DesktopOverview";
import { paymentTotalsCsv } from "@/lib/control-center";
import BookingCalendar from "./BookingCalendar";
import { workspaceLocation, workspacePath, type WorkspacePage as Page } from "@/lib/workspace-location";
import { deskUrl, useWorkspace } from "./useWorkspace";
import { useWorkspaceHref } from "./WorkspaceSurface";
import { Brand, WorkspaceIcon } from "./WorkspaceChrome";
import BookingReview from "./BookingReview";
import { ContractCard } from "./ContractCard";
import { DayCardContent } from "./DayCard";
import TaxReporting from "./TaxReporting";
import WorkbookReports from "./WorkbookReports";
import CopenhagenReports from "./CopenhagenReports";
import { ViewportTheme } from "./ViewportTheme";
import { ThemeStudio } from "./ThemeStudio";
import { BankFields } from "./BankFields";
import { RevealSensitive, type SensitiveDetails } from "./RevealSensitive";
import { ContractReceipt, PaymentContractFields } from "./Contract";

const emailChecks: Record<string, string> = {
  "database-configured": "The database email sender is configured. Check a booking’s delivery status to confirm sending.",
  "database-unavailable": "The database email sender has not been configured.",
  quota: "No email quota remains today. The queue will retry.",
  connected:
    "The deployed script reached Google MailApp. You can retry a signing email.",
  permission:
    "The deployed script needs email permission. Run authorizeContractEmail as the web app owner.",
  "adapter-rejected-mail":
    "The deployed script rejected the email check. Compare the deployment ID below with the web app you updated.",
  test: "Email delivery is simulated in this test workspace.",
  unavailable:
    "The email check could not reach Google MailApp. Check Apps Script executions.",
};

const deliveryMessages: Record<string, string> = {
  MAIL_PERMISSION:
    "Google denied email permission. Run authorizeContractEmail as the web app owner, then retry.",
  MAIL_QUOTA:
    "The Google account has reached its daily email limit. Copy the signing link to share it now.",
  MAIL_ADDRESS:
    "Google rejected the recipient address. Copy the signing link and verify the recipient before sharing.",
  MAIL_ATTACHMENT:
    "The DMF template could not be attached. Check that the current Vercel build is live, then retry.",
  MAIL_TEST_RECIPIENT: "The staging mail policy blocked this message. Check the recipient and link origin.",
  MAIL_INACTIVE: "This signing request is no longer active.",
  MAIL_UNCERTAIN:
    "Google didn’t confirm whether this email was sent. Copy the signing link to share it manually.",
};

type Modal =
  | { kind: "payment" }
  | { kind: "contract"; contract: SignedContract }
  | {
      kind: "musician";
      profile: Omit<Musician, "cpr" | "account" | "registration">;
      masked?: SensitiveDetails;
    }
  | { kind: "void"; payment: Payment };
const pages: Page[] = ["Calendar", "Bookings", "Payments", "Contracts"];
const adminPages: Page[] = ["Overview", "Musicians", "Reports", "Tax reporting", "Venue"];
const pageIcons = {
  Calendar: "calendar",
  Bookings: "overview",
  Payments: "wallet",
  Contracts: "file",
  Overview: "overview",
  Musicians: "people",
  Reports: "chart",
  "Tax reporting": "file",
  Venue: "settings",
} as const;
const controlIcons = { ...pageIcons, Bookings: "list", "Tax reporting": "receipt" } as const;
const controlHeadings: Record<Page, [string, string]> = {
  Overview: ["Overview", "What needs the venue’s attention, and how money and shows are moving."],
  Bookings: ["Bookings", "Every booking from request to payment, with the next step for each."],
  Calendar: ["Calendar", "Running order for each show date, in Copenhagen time."],
  Contracts: ["Contracts", "Review, sign and follow up on musician agreements."],
  Payments: ["Payments", "Fees due, ready to pay and already paid."],
  Reports: ["Reports", "Payment totals and grant reporting by period, musician or band."],
  "Tax reporting": ["Tax reporting", "Review paid honoraria and prepare the eIndkomst upload file."],
  Musicians: ["Musicians", "Registered musicians and their payment details."],
  Venue: ["Venue", "Organizer details used on contracts and payments."],
};
const contractViews = [
  ["review", "Review", "Review contracts"],
  ["copies", "Copies", "Contract copies"],
  ["signing", "Signing", "Signing requests"],
  ["links", "Links", "Registration links"],
] as const;
type ContractView = (typeof contractViews)[number][0];

function fields(event: FormEvent<HTMLFormElement>) {
  event.preventDefault();
  return Object.fromEntries(new FormData(event.currentTarget));
}
async function request(url: string, body?: object) {
  const response = await fetch(
    url,
    body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : undefined,
  );
  const result = await response.json();
  if (!response.ok) throw Error(result.error || "Try again.");
  return result;
}
const initials = (name: string) => name.trim().split(/\s+/).filter(Boolean).map(part => part[0]).filter((_, index, all) => index === 0 || index === all.length - 1).join("").toUpperCase();

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label>
      {label}
      {children}
    </label>
  );
}
export default function Dashboard({ control }: {
  control?: boolean;
} = {}) {
  const href = useWorkspaceHref();
  const defaultPage = control ? "Overview" : "Calendar";
  const [reviewId, setReviewId] = useState("");
  const [focusBooking, setFocusBooking] = useState("");
  const [page, setPage] = useState<Page>(defaultPage);
  // On a phone tables become stacked cards; each cell names its column through data-label.
  useEffect(() => {
    if (!control) return;
    document.querySelectorAll<HTMLTableElement>("table.desk-ledger-table").forEach((table) => {
      const heads = Array.from(table.tHead?.rows[0]?.cells ?? [], (cell) => (cell.textContent ?? "").replace(/[▲▼↑↓]/g, "").trim());
      table.tBodies[0]?.querySelectorAll<HTMLTableRowElement>("tr").forEach((row) =>
        Array.from(row.cells).forEach((cell, index) => {
          if (heads[index] && cell.dataset.label !== heads[index]) cell.dataset.label = heads[index];
        }));
    });
  });
  // On a phone the page list is a scrolling row; keep the current page in view.
  useEffect(() => {
    if (!control) return;
    document.querySelector<HTMLElement>('.control-desk-nav [aria-current="page"]')
      ?.scrollIntoView({ inline: "center", block: "nearest" });
  }, [control, page]);
  const [deskView, setDeskView] = useState(0);
  const [deskEntry, setDeskEntry] = useState<{ query?: string; create?: boolean }>({});
  const deskSearch = useRef<HTMLInputElement>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [phoneSearch, setPhoneSearch] = useState(false);
  const [paymentView, setPaymentView] = useState<"queue" | "history">("queue");
  const [contractView, setContractView] = useState<ContractView>("review");
  const [mode, setMode] = useState<
    "loading" | "offline" | "connect" | "setup" | "login"
  >("loading");
  const [sheetUpdating, setSheetUpdating] = useState(false);
  const [studioOpen, setStudioOpen] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [modal, setModal] = useState<Modal | null>(null);
  const [search, setSearch] = useState("");
  const [showDeletedMusicians, setShowDeletedMusicians] = useState(false);
  const [musicianSort, setMusicianSort] = useState("name");
  const [musicianDir, setMusicianDir] = useState<SortDir>("asc");
  const musicianUrlReady = useRef(false);
  useEffect(() => {
    if (!control || page !== "Musicians") return;
    const saved = readTableState(window.location.search, "m", { filters: ["deleted"], sorts: ["name", "band", "paid"] });
    if (saved.filter) setShowDeletedMusicians(true);
    if (saved.sort) setMusicianSort(saved.sort);
    if (saved.dir) setMusicianDir(saved.dir);
    musicianUrlReady.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [control, page === "Musicians"]);
  useEffect(() => {
    if (!control || page !== "Musicians" || !musicianUrlReady.current) return;
    const search = writeTableState(window.location.search, "m", {
      filter: showDeletedMusicians ? "deleted" : "",
      sort: musicianSort === "name" ? "" : musicianSort,
      dir: musicianDir === "asc" ? "" : musicianDir,
    });
    if (search !== window.location.search)
      window.history.replaceState(window.history.state, "", window.location.pathname + search + window.location.hash);
  }, [control, page, showDeletedMusicians, musicianSort, musicianDir]);
  const [signingUrl, setSigningUrl] = useState("");
  const [emailCheck, setEmailCheck] = useState<{
    mail: string;
    deployment?: string;
    version?: string;
    scheduled?: boolean;
    onEdit?: boolean;
    quota?: number | null;
  }>();
  const [emailChecking, setEmailChecking] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const navigation = useRef<HTMLDivElement>(null);
  const enterGate = useCallback((gate: "connect" | "setup" | "login") => {
    if (control) clearBookingDraft();
    setModal(null);
    setStudioOpen(false);
    setSigningUrl("");
    setEmailCheck(undefined);
    setNotice("");
    setSearch("");
    setError("");
    setMode(gate);
  }, [control]);
  const { snapshot, accept, refresh, clear } = useWorkspace(enterGate);
  const data = snapshot?.workspace;
  const [refreshError, setRefreshError] = useState("");
  const refreshQuietly = useCallback((force = false) => {
    void refresh(force)
      .then(() => setRefreshError(""))
      .catch(() => setRefreshError("Could not refresh Stagebook. Showing the last loaded data."));
  }, [refresh]);

  async function updateGoogleSheet() {
    setSheetUpdating(true);
    setError("");
    try {
      await refresh(true);
      setRefreshError("");
      setNotice(snapshot?.database ? "Stagebook refreshed." : "Refreshed from Google Sheets.");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSheetUpdating(false);
    }
  }

  const start = useCallback(async () => {
    setError("");
    setRefreshError("");
    setMode("loading");
    try {
      await refresh(true);
    } catch (e) {
      setMode("offline");
      setError((e as Error).message);
    }
  }, [refresh]);

  const signedIn = Boolean(data);
  useEffect(() => {
    if (!signedIn) return;
    const refocus = () => {
      if (!document.hidden) refreshQuietly();
    };
    window.addEventListener("focus", refocus);
    document.addEventListener("visibilitychange", refocus);
    return () => {
      window.removeEventListener("focus", refocus);
      document.removeEventListener("visibilitychange", refocus);
    };
  }, [signedIn, refreshQuietly]);
  useEffect(() => {
    const readLocation = () => {
      const current = workspaceLocation(location.search, location.hash, defaultPage);
      setPage(current.page);
      setDeskEntry({});
      setReviewId(current.review);
      setFocusBooking(current.booking);
      if (current.page === "Payments") setPaymentView("queue");
      if (current.page === "Contracts") setContractView("review");
    };
    readLocation();
    window.addEventListener("popstate", readLocation);
    void start();
    return () => window.removeEventListener("popstate", readLocation);
  }, [start, defaultPage]);
  useEffect(() => {
    if (!notice) return;
    const timeout = setTimeout(() => setNotice(""), 4500);
    return () => clearTimeout(timeout);
  }, [notice]);
  useEffect(() => {
    if (modal && dialog.current && !dialog.current.open) {
      dialog.current.showModal();
      dialog.current.querySelector<HTMLElement>("#workspace-dialog-title")?.focus({ preventScroll: true });
    }
  }, [modal]);
  useEffect(() => {
    if (!control) return;
    const searchShortcut = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPaletteOpen((open) => !open);
      } else if (event.key === "/" && !event.metaKey && !event.ctrlKey && !event.altKey &&
        !(event.target instanceof HTMLElement && event.target.closest("input, textarea, select, [contenteditable]"))) {
        event.preventDefault();
        deskSearch.current?.focus();
      }
    };
    window.addEventListener("keydown", searchShortcut);
    return () => window.removeEventListener("keydown", searchShortcut);
  }, [control]);

  function go(next: Page) {
    if (control) setDeskEntry({});
    if (next !== page || reviewId || focusBooking) {
      window.history.pushState(null, "", href(workspacePath(next)));
      setReviewId("");
      setFocusBooking("");
    }
    if (navigation.current?.matches(":popover-open")) navigation.current.hidePopover();
    setPage(next);
    if (next !== page) refreshQuietly();
    else if (
      (next === "Bookings" || next === "Payments") &&
      document.querySelector(".bookings-screen:is([data-desk-open='true'],[data-workbench-dates]), .payment-desk[data-desk-open='true']")
    ) setDeskView((view) => view + 1);
    if (next === "Payments") setPaymentView("queue");
    if (next === "Contracts") setContractView("review");
    window.scrollTo(0, 0);
    document.getElementById("workspace-content")?.focus({ preventScroll: true });
    setSearch("");
    setError("");
  }
  async function mutate(action: string, values: object) {
    setBusy(true);
    setError("");
    try {
      const result = await request(deskUrl, { action, data: values });
      accept(result);
      dialog.current?.close();
      setModal(null);
      if (result.delivery) {
        const { sent, failed, issues, message } = result.delivery;
        if (failed) {
          go("Contracts");
          const detail = (issues as string[] | undefined)
            ?.map((code) => deliveryMessages[code])
            .filter(Boolean)
            .join(" ");
          const prefix = action === "payment" ? "Payment saved. " : "";
          setError(
            prefix +
              (sent ? `${sent} signing email(s) sent. ` : "") +
              (message ||
                detail ||
                "Google did not confirm the email. Copy the signing link to share it manually."),
          );
        } else setNotice(`${sent} signing email(s) sent.`);
      } else setNotice(snapshot?.database ? "Saved to Stagebook." : "Saved to Google Sheets.");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function editMusician(id: string) {
    setBusy(true);
    setError("");
    try {
      const result = await request(
        "/api/workspace?musician=" + encodeURIComponent(id),
      );
      if (!result.profile) throw Error("Musician not found.");
      setModal({
        kind: "musician",
        profile: result.profile,
        masked: result.masked,
      });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function viewContract(id: string) {
    setBusy(true);
    setError("");
    try {
      const result = await request(
        "/api/workspace?contract=" + encodeURIComponent(id),
      );
      setModal({ kind: "contract", contract: result.contract });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function checkEmailConnection() {
    setEmailChecking(true);
    setEmailCheck(undefined);
    try {
      setEmailCheck(await request("/api/workspace?emailCheck=1"));
    } catch {
      setEmailCheck({ mail: "unavailable" });
    } finally {
      setEmailChecking(false);
    }
  }
  async function copySigningLink(id: string) {
    setBusy(true);
    setError("");
    try {
      const result = await request(
        "/api/workspace?signing=" + encodeURIComponent(id),
      );
      const url = location.origin + result.link;
      try {
        await navigator.clipboard.writeText(url);
        setSigningUrl("");
        setNotice("Signing link copied.");
      } catch {
        setSigningUrl(url);
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function closeModal() {
    if (!busy) {
      setError("");
      dialog.current?.close();
      setModal(null);
    }
  }
  async function signIn(event: FormEvent<HTMLFormElement>) {
    const data = fields(event);
    setBusy(true);
    setError("");
    try {
      await request("/api/session", { action: mode, ...data });
      await start();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const sortedPayments = useMemo(() =>
    [...(data?.payments ?? [])].reverse().sort(
      (a, b) => b.paidOn.localeCompare(a.paidOn) || b.recordedAt.localeCompare(a.recordedAt),
    ), [data?.payments]);

  if (!snapshot || !data)
    return (
      <main className={control ? "gate sign-in compact-sign-in control-gate" : "gate sign-in compact-sign-in"}>
        <ViewportTheme />
        {control && <aside className="control-gate-intro" aria-hidden="true">
          <strong className="control-gate-mark">stagebook<span>.</span></strong>
          <p className="control-gate-lede">Bookings, contracts and musician payments for your venue, in one place.</p>
          <ul>
            <li>Track every booking from request to payment</li>
            <li>Send and sign DMF contracts</li>
            <li>Prepare payment and grant reports</li>
          </ul>
        </aside>}
        <div className="gate-inner">
          {control ? <a className="brand" href={href("/")}>Stagebook Control</a> : <Brand />}
          <h1 className="auth-title">{mode === "login" ? (control ? "Sign in to Stagebook Control" : "Sign in") : control && mode === "setup" ? "Set up Stagebook Control" : "Venue workspace"}</h1>
          {mode === "login" && <p className="auth-intro">Sign in to manage bookings, contracts and musician payments.</p>}
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          {mode === "loading" ? (
            <div className="workspace-loading" role="status" aria-live="polite">{control ? <div className="desk-skeleton" aria-hidden="true"><i /><i /><i /><i /></div> : null}<span>Opening workspace…</span></div>
          ) : mode === "offline" ? (
            <button type="button" onClick={() => void start()}>Try again</button>
          ) : mode === "connect" ? (
            <section className="panel guide">
              <h2>Connect your Google Sheet</h2>
              <ol>
                <li>
                  Create a private Google Sheet. Open{" "}
                  <strong>Extensions → Apps Script</strong> and paste the{" "}
                  <a href="/Code.gs" download>
                    integration code
                  </a>
                  .
                </li>
                <li>
                  In Apps Script, add <strong>Google Sheets API</strong> under
                  Services. Run <strong>initialize</strong> and authorize the
                  script. In{" "}
                  <strong>Project Settings → Script properties</strong>, copy
                  the value of <code>API_SECRET</code>.
                </li>
                <li>
                  Deploy a web app that runs as you and accepts requests from{" "}
                  <strong>Anyone</strong>. The script checks the signature on
                  every request.
                </li>
                <li>
                  Set <code>GOOGLE_SCRIPT_URL</code> to the web app’s{" "}
                  <code>/exec</code> URL and <code>GOOGLE_SCRIPT_SECRET</code>{" "}
                  to its secret in the{" "}
                  <a
                    href="https://vercel.com/izakh-s-projects/dmf/settings/environment-variables"
                    target="_blank"
                    rel="noreferrer"
                  >
                    Vercel project
                  </a>
                  . Add <code>GOOGLE_SPREADSHEET_ID</code> for the workbook
                  link. Redeploy.
                </li>
              </ol>
              <button onClick={() => void start()}>Check connection</button>
            </section>
          ) : (
            <form className="panel auth" onSubmit={signIn}>
              {mode === "setup" && <h2>Create your administrator login</h2>}
              <Field label="Email">
                <input
                  name="email"
                  type="email"
                  required
                  autoComplete="email"
                />
              </Field>
              <Field label="Password">
                <input
                  name="password"
                  type="password"
                  required
                  minLength={12}
                  autoComplete={
                    mode === "setup" ? "new-password" : "current-password"
                  }
                />
              </Field>
              {mode === "setup" && (
                <Field label="Administrator setup key">
                  <input
                    name="setup"
                    type="password"
                    required
                    autoComplete="off"
                  />
                  <small>Use the SETUP_TOKEN value in Vercel.</small>
                </Field>
              )}
              <button disabled={busy}>
                {busy
                  ? "Please wait…"
                  : mode === "setup"
                    ? "Create login"
                    : "Sign in"}
              </button>
            </form>
          )}
        </div>
      </main>
    );
  const matching = page === "Musicians"
    ? (showDeletedMusicians ? data.deletedMusicians : data.musicians).filter((m) =>
        [m.name, m.band, m.email].join(" ").toLowerCase().includes(search.toLowerCase()),
      )
    : [];
  const history = page === "Payments" && paymentView === "history"
    ? sortedPayments.filter((payment) =>
        [payment.voucher, payment.name, payment.band, payment.paidOn, payment.reference, payment.kind]
          .join(" ").toLowerCase().includes(search.trim().toLowerCase()),
      )
    : [];
  const paidByMusician = new Map<string, number>();
  if (page === "Musicians") {
    for (const payment of data.payments) {
      paidByMusician.set(payment.musicianId, (paidByMusician.get(payment.musicianId) ?? 0) + net(payment));
    }
  }
  const bookingProps = { snapshot, accept, refresh };
  const registrationBookings = page === "Contracts" && contractView === "links" ?
    snapshot.bookings.filter((booking) => !booking.cancelled && !booking.retentionArchived && !booking.sourceError) : [];
  const openRegistration = registrationBookings.filter((booking) => !booking.registrationClosed && !booking.registrationExpired);
  const closedRegistration = registrationBookings.filter((booking) => booking.registrationClosed || booking.registrationExpired);
  const registrationCard = (booking: (typeof registrationBookings)[number]) => (
    <ContractCard key={booking.id} title={booking.act} date={booking.date}
      status={booking.registrationExpired ? "Expired" : booking.registrationClosed ? "Closed" : "Open"}
      detail={booking.performance ? `${booking.members.length} of ${booking.expectedMembers} registered` : "Lineup pending"}>
      {!booking.registrationClosed && !booking.registrationExpired &&
        <a className="button secondary contract-card-button" href={href(`/?booking=${encodeURIComponent(booking.id)}#booking-details`)}>
          Booking details
        </a>}
    </ContractCard>
  );
  const paid = (prefix: string) =>
    data.payments
      .filter((p) => p.paidOn.startsWith(prefix))
      .reduce((sum, p) => sum + net(p), 0);
  const signOut = (
    <button
      className="workspace-nav-button"
      disabled={busy}
      onClick={async () => {
        if (navigation.current?.matches(":popover-open")) navigation.current.hidePopover();
        setBusy(true);
        setError("");
        try {
          await request("/api/session", { action: "logout" });
          clear();
          enterGate("login");
          setRefreshError("");
        } catch (e) {
          setError((e as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <WorkspaceIcon name="logout" /> <span>Sign out</span>
    </button>
  );
  function openBookingDesk(entry: { query?: string; create?: boolean }) {
    go("Bookings");
    setDeskEntry(entry);
    setDeskView(current => current + 1);
  }
  const counts = control ? navCounts(snapshot.bookings, today()) : {};
  const navGroup = (current: Page): Page =>
    current === "Contracts" ? "Bookings" : current === "Reports" || current === "Tax reporting" ? "Payments" : current;
  const navButton = (item: Page) => {
    const badge = counts[item as keyof typeof counts];
    return (
      <button
        type="button"
        className="workspace-nav-button"
        aria-current={page === item || (control && navGroup(page) === item) ? "page" : undefined}
        key={item}
        onClick={() => go(item)}
      >
        <WorkspaceIcon name={control ? controlIcons[item] : pageIcons[item]} />
        <span>{item}</span>
        {badge && <em className="nav-badge" data-tone={badge.tone}
          aria-label={`${badge.count} ${badge.tone === "late" ? "including overdue" : "need attention"}`}>{badge.count}</em>}
      </button>
    );
  };
  function openBooking(id: string) {
    window.history.pushState(null, "", href(bookingDestination(id)));
    window.dispatchEvent(new PopStateEvent("popstate"));
    window.scrollTo(0, 0);
  }
  function selectControlBooking(id: string) {
    if (focusBooking === id && !location.hash) return;
    window.history.pushState(null, "", href(bookingDestination(id)));
    setFocusBooking(id);
  }
  const paletteItems: CommandItem[] = control ? [
    { id: "action:new-booking", group: "Actions", label: "New booking", hint: "Create a booking" },
    ...(Object.keys(controlHeadings) as Page[]).map((name): CommandItem =>
      ({ id: "page:" + name, group: "Pages", label: name, hint: controlHeadings[name][1] })),
    { id: "page:directory", group: "Pages", label: "Artist directory", hint: "Musicians and bands" },
    ...snapshot.bookings.filter((b) => !b.cancelled && !b.retentionArchived).map((b): CommandItem => ({
      id: "booking:" + b.id, group: "Bookings", label: b.act,
      hint: [/^\d{4}-\d{2}-\d{2}$/.test(b.date) ? new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(b.date + "T12:00:00Z")) : "", b.workflow.label].filter(Boolean).join(" · "), keywords: b.contactName ?? "",
    })),
    ...data.musicians.map((m): CommandItem => ({ id: "musician:" + m.id, group: "Musicians", label: m.name, hint: m.band || "Independent" })),
  ] : [];
  function runCommand(id: string) {
    const [kind, ...rest] = id.split(":");
    const value = rest.join(":");
    if (kind === "action" && value === "new-booking") openBookingDesk({ create: true });
    else if (kind === "page" && value === "directory") window.location.assign("/control?directory=1");
    else if (kind === "page") go(value as Page);
    else if (kind === "booking") openBooking(value);
    else if (kind === "musician") { go("Musicians"); void editMusician(value); }
  }
  return (
    <div className={control ? "shell workspace-shell control-desk" : "shell workspace-shell"}>
      <ViewportTheme />
      <a className="workspace-skip" href="#workspace-content">Skip to content</a>
      {control ? (
        <aside className="control-desk-sidebar">
          <div className="control-desk-brand"><strong>stagebook<span>.</span></strong><small>Control Center</small></div>
          <div className="control-desk-venue"><strong>{data.venue?.name || "Your venue"}</strong><small>Venue workspace</small></div>
          <div className="control-desk-nav">
          <nav aria-label="Operations">
            <span className="control-desk-group">Operations</span>
            {(["Overview", "Bookings", "Calendar"] as Page[]).map(navButton)}
          </nav>
          <nav aria-label="Reporting">
            <span className="control-desk-group">Finance</span>
            {(["Payments"] as Page[]).map(navButton)}
          </nav>
          <nav aria-label="Administration">
            <span className="control-desk-group">Administration</span>
            {(["Musicians", "Venue"] as Page[]).map(navButton)}
            <a className="workspace-nav-button" href="/control?directory=1"><WorkspaceIcon name="people" /> <span>Artist directory</span></a>
          </nav>
          </div>
          <footer>
            <SchemeSwitch />
            {snapshot.demo && <span className="control-desk-env">Test workspace</span>}
            {!snapshot.demo && signOut}
          </footer>
        </aside>
      ) : (
        <>
          <nav className="workspace-nav workspace-dock" aria-label="Workspace">
            {pages.map(navButton)}
            <button type="button" className="workspace-nav-button workspace-more-toggle"
              popoverTarget="workspace-more" aria-haspopup="true"
              data-active={adminPages.includes(page) || undefined}>
              <WorkspaceIcon name="more" /> <span>More</span>
            </button>
          </nav>
          <div id="workspace-more" className="workspace-more" popover="auto" ref={navigation}>
            <p className="workspace-venue">{data.venue?.name || "Your venue"}</p>
            <nav aria-label="Administration">
              {adminPages.map(navButton)}
              <button type="button" className="workspace-nav-button"
                onClick={() => {
                  navigation.current?.hidePopover();
                  setStudioOpen(true);
                }}>
                <WorkspaceIcon name="palette" /> <span>UI Studio</span>
              </button>
              {!snapshot.demo && signOut}
            </nav>
          </div>
        </>
      )}
      {control && <nav className="control-tabbar" aria-label="Main">
        {(["Overview", "Bookings", "Calendar", "Payments"] as Page[]).map((item) => {
          const badge = counts[item as keyof typeof counts];
          return <button type="button" key={item} aria-current={navGroup(page) === item ? "page" : undefined} onClick={() => go(item)}>
            <WorkspaceIcon name={controlIcons[item]} />
            <span>{item === "Overview" ? "Today" : item}</span>
            {badge && <em className="nav-badge" data-tone={badge.tone}
              aria-label={`${badge.count} ${badge.tone === "late" ? "including overdue" : "need attention"}`}>{badge.count}</em>}
          </button>;
        })}
        <button type="button" popoverTarget="control-more" aria-haspopup="true"
          aria-current={page === "Musicians" || page === "Venue" ? "page" : undefined}>
          <WorkspaceIcon name="more" /><span>More</span>
        </button>
      </nav>}
      {control && <div id="control-more" className="control-more" popover="auto">
        <p>{data.venue?.name || "Your venue"}</p>
        <nav aria-label="More">
          {(["Musicians", "Venue"] as Page[]).map((item) => <button type="button" key={item} className="workspace-nav-button"
            aria-current={page === item ? "page" : undefined}
            onClick={() => { document.getElementById("control-more")?.hidePopover(); go(item); }}>
            <WorkspaceIcon name={controlIcons[item]} /><span>{item}</span>
          </button>)}
          <a className="workspace-nav-button" href="/control?directory=1"><WorkspaceIcon name="people" /><span>Artist directory</span></a>
          {!snapshot.demo && signOut}
        </nav>
        <div className="control-more-scheme"><span>Appearance</span><SchemeSwitch /></div>
      </div>}
      {control && <CommandPalette open={paletteOpen} items={paletteItems} onRun={runCommand} onClose={() => setPaletteOpen(false)} />}
      <main id="workspace-content" className="main" tabIndex={-1}>
        {control && (
          <header className="control-desk-appbar">
            <span className="control-desk-crumb">Control Center <i aria-hidden="true">/</i> <strong>{page}</strong></span>
            <p className="control-phone-title" aria-hidden="true">{page === "Overview" ? "Today" : navGroup(page)}</p>
            <button type="button" className="control-phone-search" aria-label={phoneSearch ? "Close search" : "Search bookings"}
              aria-expanded={phoneSearch} onClick={() => {
                setPhoneSearch(!phoneSearch);
                if (!phoneSearch) requestAnimationFrame(() => deskSearch.current?.focus());
              }}><WorkspaceIcon name={phoneSearch ? "close" : "search"} /></button>
            <form role="search" data-open={phoneSearch || undefined} onSubmit={(event) => {
              event.preventDefault();
              const query = deskSearch.current?.value.trim();
              if (query) openBookingDesk({ query });
            }}>
              <input ref={deskSearch} aria-label="Search bookings" placeholder="Search bookings" type="search" />
              <button type="submit" className="action-quiet" aria-label="Submit booking search"><WorkspaceIcon name="search" /></button>
            </form>
            <button type="button" className="control-sync" onClick={() => refreshQuietly(true)} disabled={busy}
              title="Check for changes now">
              <i aria-hidden="true" />Synced {new Date(snapshot.checkedAt).toLocaleTimeString("en-DK", { hour: "2-digit", minute: "2-digit" })}
            </button>
            <button type="button" className="control-jump" onClick={() => setPaletteOpen(true)} aria-keyshortcuts="Control+K Meta+K">
              Jump to… <kbd>Ctrl K</kbd>
            </button>
            <button type="button" className="action-primary control-new" aria-label="New booking" onClick={() => openBookingDesk({ create: true })}>
              <span className="control-new-plus" aria-hidden="true">+</span><span className="control-new-label"> New booking</span></button>
          </header>
        )}
        {control ? <div className="control-desk-pagehead" id="control-desk-pagehead">
          <h1>{controlHeadings[page][0]}</h1><p>{controlHeadings[page][1]}</p>
        </div> : page !== "Calendar" && page !== "Bookings" && <h1 className="sr-only">{page}</h1>}
        <section className="content">
          {snapshot.demo && <p className="workspace-refresh-note" role="status">{snapshot.publicTest ? "Public test workspace · use synthetic details only. Email delivery is simulated." : "Test workspace · changes reset on restart. Email delivery is simulated."}</p>}
          {error && !modal && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          {refreshError && (
            <div className="workspace-refresh-note" role="status">
              {refreshError}
              {page !== "Calendar" && <button type="button" className="action-quiet" onClick={() => void updateGoogleSheet()} disabled={sheetUpdating}>
                {sheetUpdating ? "Refreshing…" : "Try again"}
              </button>}
            </div>
          )}
          {control && (!focusBooking || page === "Bookings") && !reviewId && (navGroup(page) === "Bookings" || navGroup(page) === "Payments") && (
            <div className="control-subtabs" role="group" aria-label="Views">
              {(navGroup(page) === "Bookings" ? ["Bookings", "Contracts"] : ["Payments", "Reports", "Tax reporting"] as Page[]).map((tab) => {
                const badge = counts[tab as keyof typeof counts];
                return <button key={tab} type="button" aria-pressed={page === tab} onClick={() => go(tab as Page)}>
                  {tab}{badge && <em className="nav-badge" data-tone={badge.tone}>{badge.count}</em>}
                </button>;
              })}
            </div>
          )}
          {page === "Calendar" && <BookingCalendar {...bookingProps} focusBooking={focusBooking} desktop={control} />}
          {page === "Bookings" && <Bookings key={deskView} {...bookingProps} focusBooking={focusBooking} desktop={control}
            initialQuery={control ? deskEntry.query : undefined} initialCreate={control ? deskEntry.create : undefined}
            onSelectBooking={control ? selectControlBooking : undefined}
            onViewContract={viewContract} viewingContract={busy} />}
          {page === "Contracts" && reviewId && <BookingReview id={reviewId} onSigned={() => refreshQuietly(true)} />}
          {control && page === "Overview" && <DesktopOverview snapshot={snapshot} navigate={go} accept={accept} />}
          {!control && page === "Overview" && (
            <>
              <ControlCenter snapshot={snapshot} paid={paid(today().slice(0, 7))} onNavigate={go} />
              <section className="panel">
                <div className="section-title">
                  <h2>Recent payments</h2>
                  <button className="link" onClick={() => go("Payments")}>
                    View all payments
                  </button>
                </div>
                <Payments rows={sortedPayments.slice(0, 5)} />
              </section>
            </>
          )}
          {page === "Musicians" && (
            <>
              <div className="directory-tools">
              <input
                type="search"
                className="search"
                placeholder="Search musician or band"
                aria-label="Search musicians"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <label className="check">
                <input
                  type="checkbox"
                  checked={showDeletedMusicians}
                  onChange={(event) =>
                    setShowDeletedMusicians(event.target.checked)
                  }
                />
                Show deleted musicians
              </label>
              </div>
              {control ? (() => {
                const rows = sortRows(matching, musicianSort, musicianDir, {
                  name: (m) => m.name,
                  band: (m) => m.band || "",
                  paid: (m) => paidByMusician.get(m.id) ?? 0,
                });
                const total = rows.reduce((sum, m) => sum + (paidByMusician.get(m.id) ?? 0), 0);
                const sortBy = (key: string) => {
                  if (musicianSort === key) setMusicianDir(musicianDir === "asc" ? "desc" : "asc");
                  else { setMusicianSort(key); setMusicianDir(key === "paid" ? "desc" : "asc"); }
                };
                const mark = (key: string) => musicianSort === key ? (musicianDir === "asc" ? "▲" : "▼") : "";
                const aria = (key: string) => musicianSort === key ? (musicianDir === "asc" ? "ascending" as const : "descending" as const) : "none" as const;
                return rows.length > 0 && (
                  <div className="desk-ledger-table-wrap">
                    <table className="desk-ledger-table musician-table">
                      <caption className="sr-only">Musicians. Select a row to open the profile.</caption>
                      <thead>
                        <tr>
                          <th scope="col" aria-sort={aria("name")}><button type="button" className="sort-button" onClick={() => sortBy("name")}>Musician <span aria-hidden="true">{mark("name")}</span></button></th>
                          <th scope="col" aria-sort={aria("band")}><button type="button" className="sort-button" onClick={() => sortBy("band")}>Band <span aria-hidden="true">{mark("band")}</span></button></th>
                          <th scope="col">Email</th>
                          <th scope="col" className="num" aria-sort={aria("paid")}><button type="button" className="sort-button" onClick={() => sortBy("paid")}>Paid out <span aria-hidden="true">{mark("paid")}</span></button></th>
                          <th scope="col"><span className="sr-only">Action</span></th>
                        </tr>
                      </thead>
                      <tbody>
                        {rows.map((m) => (
                          <tr key={m.id} tabIndex={0} data-row-id={m.id} aria-disabled={busy || undefined}
                            onClick={() => { if (!busy) void editMusician(m.id); }}
                            onKeyDown={(event) => {
                              if ((event.key === "Enter" || event.key === " ") && !busy) { event.preventDefault(); void editMusician(m.id); }
                              if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                                event.preventDefault();
                                const sibling = event.key === "ArrowDown" ? event.currentTarget.nextElementSibling : event.currentTarget.previousElementSibling;
                                (sibling as HTMLElement | null)?.focus();
                              }
                            }}>
                            <th scope="row"><span className="musician-who">
                              <span className="musician-avatar" aria-hidden="true">{initials(m.name)}</span>
                              <span className="musician-text"><strong>{m.name}</strong>
                                <small className="musician-sub">{m.band || "Independent"}</small>
                                {!m.deletedAt && needsCpr(m) && !hasCpr(m) && <small className="musician-flag">CPR number missing</small>}
                              </span></span></th>
                            <td>{m.band || "Independent"}</td>
                            <td>{m.email || "—"}</td>
                            <td className="num">{money(paidByMusician.get(m.id) ?? 0)}</td>
                            <td className="row-action">{m.deletedAt ? "Restore" : "Edit"}</td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr>
                          <th scope="row" colSpan={3}>{rows.length} {rows.length === 1 ? "musician" : "musicians"}</th>
                          <td className="num">{money(total)}</td>
                          <td />
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                );
              })() :               <ul className="musician-list">
                {matching.map((m) => (
                  <li key={m.id}>
                    <button
                      className="musician-row"
                      disabled={busy}
                      onClick={() => void editMusician(m.id)}
                    >
                      <span className="musician-name">
                        <strong>{m.name}</strong>
                        <small>{m.band || "Independent musician"}</small>
                      </span>
                      <span className="musician-edit">
                        {money(paidByMusician.get(m.id) ?? 0)}
                        <small>{m.deletedAt ? "Restore" : "Edit"}</small>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>}
              {!matching.length && (
                <div className="compact-empty">
                  {showDeletedMusicians
                    ? "No deleted musicians match your search."
                    : "No matching musicians. Invite musicians using a booking link."}
                </div>
              )}
            </>
          )}
          {page === "Payments" && (
            <section className="payments-page" aria-label="Payments">
              {!focusBooking && (
                <div className="screen-switch payment-screen-switch" role="group" aria-label="Payment sections">
                  <button type="button" aria-pressed={paymentView === "queue"} onClick={() => setPaymentView("queue")}>To pay</button>
                  <button type="button" aria-pressed={paymentView === "history"} onClick={() => setPaymentView("history")}>Payment history</button>
                </div>
              )}
              {focusBooking || paymentView === "queue" ? (
                <Bookings
                  key={deskView}
                  {...bookingProps}
                  payments
                  desktop={control}
                  focusBooking={focusBooking}
                />
              ) : (
                <section
                  className="payment-history"
                  aria-label="Payment history"
                >
                  <div className="payment-history-tools">
                    <input
                      type="search"
                      className="search"
                      placeholder="Search payments"
                      aria-label="Search payments"
                      value={search}
                      onChange={(event) => setSearch(event.target.value)}
                    />
                    <button
                      className="secondary"
                      disabled={busy}
                      onClick={() => setModal({ kind: "payment" })}
                    >
                      Record other payment
                    </button>
                  </div>
                  {history.length || !search.trim() ? (
                    <Payments
                      rows={history}
                      refundLedger={snapshot.database ? data.payments : undefined}
                      onLinkRefund={snapshot.database ? (id, originalPaymentId) => void mutate("linkRefund", { id, originalPaymentId }) : undefined}
                      busy={busy}
                      onVoid={(payment) => setModal({ kind: "void", payment })}
                    />
                  ) : (
                    <p className="compact-empty">No payments match your search.</p>
                  )}
                </section>
              )}
            </section>
          )}
          {page === "Reports" && <>
            <Reports workspace={data} onTaxReporting={() => go("Tax reporting")} />
            {control && snapshot.database && <CopenhagenReports years={snapshot.bookings.map(booking => booking.date.slice(0, 4))} />}
            {control && <WorkbookReports />}
            {control && !snapshot.database && <section className="desk-portal-card desk-authority-reports" aria-labelledby="desk-authority-title">
              <header><div><h2 id="desk-authority-title">Copenhagen honorarium support</h2></div></header>
              <a href="https://www.kk.dk/brug-byen/kultur-og-projektstoette/musik/soeg-tilskud-til-musikeres-loen-honorarstoette" target="_blank" rel="noreferrer">Copenhagen half-year and final-settlement workbooks ↗</a>
            </section>}
          </>}
          {page === "Tax reporting" && <TaxReporting payments={data.payments} control={Boolean(control)} database={snapshot.database} />}
          {page === "Venue" && (
            <VenueForm
              venue={data.venue}
              busy={busy}
              save={(v) => void mutate("venue", v)}
            />
          )}
          {page === "Contracts" && !reviewId && (
            <section className="contracts-screen" aria-label="Contracts">
              <div className="filter-pills contract-screen-switch" role="group" aria-label="Contract sections">
                {contractViews.map(([view, label, name]) => (
                  <button key={view} type="button" aria-pressed={contractView === view} aria-label={name}
                    onClick={() => setContractView(view)}>{label}</button>
                ))}
              </div>

              {contractView === "review" && <Bookings {...bookingProps} contracts desktop={control} />}

              {contractView === "copies" && <section aria-label="Contract copies">
                {data.contracts.length ? (
                  <ul className="contract-card-list">
                    {data.contracts.map((contract) => (
                      <ContractCard key={contract.id} title={contract.performer} date={contract.date}
                        status={contract.finalized ? "Both signed" : "Musician signed"}>
                        <button className="secondary contract-card-button" type="button" disabled={busy}
                          onClick={() => void viewContract(contract.id)}>View contract</button>
                      </ContractCard>
                    ))}
                  </ul>
                ) : <p className="compact-empty">No contracts signed yet.</p>}
              </section>}

              {contractView === "signing" && <section aria-label="Signing requests">
                {data.invites.some((invite) => invite.paymentId || invite.bookingId) ? (
                  <ul className="contract-card-list">
                    {data.invites.filter((invite) => invite.paymentId || invite.bookingId).map((invite) => {
                      const active = !invite.revoked && !invite.signedAt && invite.expiresAt.slice(0, 10) >= today();
                      const status = invite.signedAt ? "Signed" : invite.revoked ? "Revoked" : !active ? "Expired"
                        : invite.emailSentAt ? (snapshot.database ? "Email sent" : "Sent by Google") : "Email unconfirmed";
                      return <ContractCard key={invite.id} title={invite.performerEmail || "Signing request"}
                        date={invite.performanceDate} status={status} attention={active && !invite.emailSentAt}>
                        {active && <details className="contract-card-options quiet-disclosure">
                          <summary>Actions</summary>
                          <div>
                            {!invite.emailSentAt && <button type="button" className="action-quiet" disabled={busy}
                              onClick={() => void mutate("sendContract", { id: invite.id })}>Retry email</button>}
                            <button type="button" className="action-quiet" disabled={busy}
                              onClick={() => void copySigningLink(invite.id)}>Copy signing link</button>
                            <button type="button" className="action-danger-quiet" disabled={busy}
                              onClick={() => void mutate("revoke", { id: invite.id })}>Revoke</button>
                          </div>
                        </details>}
                      </ContractCard>;
                    })}
                  </ul>
                ) : <p className="compact-empty">No signing requests yet.</p>}
              <details className="workspace-utilities contract-sync-tools quiet-disclosure">
                <summary>Delivery and sync tools</summary>
                <button
                  className="action-quiet"
                  disabled={emailChecking}
                  onClick={() => void checkEmailConnection()}
                >
                  {emailChecking ? "Checking email…" : "Check email setup"}
                </button>
                {emailCheck && (
                  <p role="status" className="fine">
                    {emailChecks[emailCheck.mail] || emailChecks.unavailable}
                    {emailCheck.version && (
                      <>
                        {" "}
                        Adapter {emailCheck.version}. Scheduled sync{" "}
                        {emailCheck.scheduled ? "on" : "off"}. Sheet-edit trigger{" "}
                        {emailCheck.onEdit ? "on" : "off"}.
                        {emailCheck.quota != null &&
                          ` Remaining email recipients today: ${emailCheck.quota}.`}
                      </>
                    )}
                    {emailCheck.deployment && (
                      <>
                        {" "}
                        Deployment ID ends in <code>{emailCheck.deployment}</code>
                        .
                      </>
                    )}
                  </p>
                )}

                <button
                  className="action-quiet"
                  disabled={sheetUpdating}
                  onClick={() => void updateGoogleSheet()}
                >
                  {sheetUpdating ? "Refreshing…" : snapshot.database ? "Refresh Stagebook" : "Refresh from Google Sheet"}
                </button>
              </details>

                {signingUrl && (
                <label className="contract-link-fallback">
                  Copy signing link manually
                  <input
                    value={signingUrl}
                    readOnly
                    onFocus={(event) => event.currentTarget.select()}
                  />
                </label>
              )}
              </section>}

              {contractView === "links" && <section aria-label="Registration links" className="registration-links-panel">
                <h2 className="calendar-period-title">Booking registration</h2>
                {openRegistration.length ? <ul className="contract-card-list">{openRegistration.map(registrationCard)}</ul>
                  : <p className="compact-empty">No open booking registration links.</p>}
                {closedRegistration.length > 0 && <details className="contract-sync-tools quiet-disclosure">
                  <summary>Closed booking links · {closedRegistration.length}</summary>
                  <ul className="contract-card-list">{closedRegistration.map(registrationCard)}</ul>
                </details>}
                <h2 className="calendar-period-title">Individual links</h2>
                {data.invites.some((invite) => !invite.paymentId && !invite.bookingId) ? (
                  <ul className="contract-card-list">
                    {data.invites.filter((invite) => !invite.paymentId && !invite.bookingId).map((invite) => {
                      const expired = invite.expiresAt.slice(0, 10) < today();
                      const status = invite.signedAt ? "Completed" : invite.revoked ? "Revoked" : expired ? "Expired" : "Active";
                      return <ContractCard key={invite.id}
                        title={invite.performerEmail || (invite.musicianId ? "Personal update" : "Artist registration")}
                        date={invite.performanceDate} status={status}
                        detail={status === "Active" ? "Expires " + invite.expiresAt.slice(0, 10) : undefined}>
                        {status === "Active" && <button className="action-danger-quiet" type="button" disabled={busy}
                          onClick={() => void mutate("revoke", { id: invite.id })}>Revoke</button>}
                      </ContractCard>;
                    })}
                  </ul>
                ) : <p className="compact-empty">No individual registration or update links.</p>}
              </section>}
            </section>
          )}
        </section>
      </main>
      {notice && (
        <div className="toast" role="status">
          {notice}
        </div>
      )}
      {studioOpen && <ThemeStudio onClose={() => {
        setStudioOpen(false);
        requestAnimationFrame(() => document.querySelector<HTMLElement>(".workspace-more-toggle")?.focus({ preventScroll: true }));
      }} />}
      {modal && (
        <dialog
          ref={dialog}
          className="dialog workspace-task-dialog"
          aria-labelledby="workspace-dialog-title"
          onCancel={(event) => {
            event.preventDefault();
            closeModal();
          }}
          onClick={(event) => {
            if (event.target === event.currentTarget) closeModal();
          }}
        >
          <div className="dialog-inner">
            {modal.kind !== "contract" && <header className="workspace-dialog-heading">
              <h2 id="workspace-dialog-title" tabIndex={-1}>
                {modal.kind === "payment" ? "Add payment" : modal.kind === "void" ? "Void payment"
                  : modal.profile.deletedAt ? "Deleted musician" : "Edit musician"}
              </h2>
            </header>}
            <button
              type="button"
              className="close action-icon"
              aria-label="Close"
              disabled={busy}
              onClick={closeModal}
            >
              <WorkspaceIcon name="close" />
            </button>
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            {modal.kind === "contract" && (
              <ContractReceipt contract={modal.contract} inDialog />
            )}
            {modal.kind === "payment" && (
              <PaymentForm
                workspace={data}
                database={Boolean(snapshot.database)}
                busy={busy}
                save={(p) => void mutate("payment", p)}
              />
            )}
            {modal.kind === "musician" && (
              <>
                <MusicianEditor
                  profile={modal.profile}
                  masked={modal.masked}
                  busy={busy}
                  remove={() =>
                    void mutate("deleteMusician", {
                      id: modal.profile.id,
                      updatedAt: modal.profile.updatedAt,
                    })
                  }
                  restore={() =>
                    void mutate("restoreMusician", {
                      id: modal.profile.id,
                      updatedAt: modal.profile.updatedAt,
                    })
                  }
                  save={(profile) =>
                    void mutate("musician", {
                      id: modal.profile.id,
                      updatedAt: modal.profile.updatedAt,
                      profile,
                    })
                  }
                />
                {!modal.profile.deletedAt &&
                  data.musicians.some(
                    (m) =>
                      m.id !== modal.profile.id &&
                      m.email.toLowerCase() ===
                        modal.profile.email.toLowerCase(),
                  ) && (
                    <details className="booking-form quiet-disclosure">
                      <summary>Merge duplicate musician profile</summary>
                      <form
                        onSubmit={(event) => {
                          const input = fields(event);
                          void mutate("mergeMusicians", {
                            from: modal.profile.id,
                            into: input.into,
                            email: input.email,
                            updatedAt: modal.profile.updatedAt,
                          });
                        }}
                      >
                        <p className="fine">
                          Confirm both profiles belong to the same person.
                          Payments will report under the profile you keep.
                          Signed agreements stay in the archive.
                        </p>
                        <label>
                          Profile to keep
                          <select name="into" required defaultValue="">
                            <option value="" disabled>
                              Choose a profile
                            </option>
                            {data.musicians
                              .filter(
                                (m) =>
                                  m.id !== modal.profile.id &&
                                  m.email.toLowerCase() ===
                                    modal.profile.email.toLowerCase(),
                              )
                              .map((m) => (
                                <option value={m.id} key={m.id}>
                                  {m.name} · {m.band || "No band"} ·{" "}
                                  {m.createdAt.slice(0, 10)}
                                </option>
                              ))}
                          </select>
                        </label>
                        <label>
                          Confirm the shared email
                          <input type="email" name="email" required />
                        </label>
                        <button className="secondary" disabled={busy}>
                          Merge profile into selected profile
                        </button>
                      </form>
                    </details>
                  )}
              </>
            )}
            {modal.kind === "void" && (
              <form
                onSubmit={(e) =>
                  void mutate("void", {
                    id: modal.payment.id,
                    reason: fields(e).reason,
                  })
                }
              >
                                <p>
                  {modal.payment.name} · {money(modal.payment.amount)}
                </p>
                <Field label="Reason">
                  <textarea name="reason" required minLength={5} />
                </Field>
                <button className="action-danger" disabled={busy}>Void payment</button>
              </form>
            )}
          </div>
        </dialog>
      )}
    </div>
  );
}
const paymentDate = new Intl.DateTimeFormat("en-DK", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

function Payments({
  rows,
  onVoid,
  refundLedger,
  onLinkRefund,
  busy,
}: {
  rows: Payment[];
  onVoid?: (payment: Payment) => void;
  refundLedger?: Payment[];
  onLinkRefund?: (id: string, originalPaymentId: string) => void;
  busy?: boolean;
}) {
  if (!rows.length) return <p className="compact-empty">No payments recorded.</p>;
  if (onVoid) return (
    <ul className="payment-groups payment-history-cards">
      {rows.map((payment) => (
        <li key={payment.id}>
          <details className="calendar-day payment-booking">
            <summary className="calendar-day-title payment-booking-summary">
              <DayCardContent date={payment.paidOn} title={payment.name}
                meta={payment.voidReason ? "Voided" : payment.kind === "Refund" ? "Refund" : payment.band || "Payment"}
                aside={<strong className={payment.voidReason ? "payment-booking-amount void-amount" : "payment-booking-amount"}>
                  {money(payment.voidReason ? payment.amount : net(payment))}
                </strong>} />
            </summary>
            <div className="payment-record payment-history-record">
              {payment.voucher && <p><strong>Voucher:</strong> {payment.voucher}</p>}
              {payment.band && <p><strong>Band:</strong> {payment.band}</p>}
              {payment.reference && <p><strong>Reference:</strong> {payment.reference}</p>}
              {refundLedger && onLinkRefund && !payment.voidReason && payment.kind === "Refund" &&
                (payment.originalPaymentId
                  ? <p>Original payment linked</p>
                  : <form onSubmit={event => {
                      const data = fields(event);
                      if (typeof data.originalPaymentId === "string") onLinkRefund(payment.id, data.originalPaymentId);
                    }}>
                      <RefundPaymentSelect payments={refundLedger} musicianId={payment.musicianId} asOf={payment.paidOn} />
                      <button type="submit" className="secondary" disabled={busy}>Link refund</button>
                    </form>)}
              {payment.voidReason ? <p><strong>Void reason:</strong> {payment.voidReason}</p>
                : <button type="button" className="action-danger-quiet" onClick={() => onVoid(payment)}
                    aria-label={"Void payment for " + payment.name}>Void payment</button>}
            </div>
          </details>
        </li>
      ))}
    </ul>
  );
  return (
    <ul className="payment-list">
      {rows.map((payment) => (
        <li className="payment-row" key={payment.id}>
          <div>
            <strong>{payment.name}</strong>
            {payment.band && <small>{payment.band}</small>}
            {payment.voidReason && (
              <small>Voided</small>
            )}
            {!payment.voidReason && payment.kind === "Refund" && (
              <small>Refund</small>
            )}
          </div>
          <div className="payment-value">
            <strong className={payment.voidReason ? "void-amount" : undefined}>
              {money(payment.voidReason ? payment.amount : net(payment))}
            </strong>
            <time dateTime={payment.paidOn}>
              {paymentDate.format(new Date(payment.paidOn + "T12:00:00Z"))}
            </time>
          </div>
        </li>
      ))}
    </ul>
  );
}

function RefundPaymentSelect({ payments, musicianId, asOf, selected, onChange }: {
  payments: readonly Payment[];
  musicianId: string;
  asOf?: string;
  selected?: string;
  onChange?: (id: string) => void;
}) {
  const available = payments.filter(payment => payment.kind === "Payment" && !payment.voidReason &&
    payment.musicianId === musicianId && (!asOf || payment.paidOn <= asOf))
    .sort((a, b) => b.paidOn.localeCompare(a.paidOn));
  return <Field label="Original payment">
    <select name="originalPaymentId" required value={selected} defaultValue={selected === undefined ? "" : undefined}
      onChange={onChange ? event => onChange(event.target.value) : undefined}>
      <option value="">{available.length ? "Select a payment" : "No original payments available"}</option>
      {available.map(payment => <option key={payment.id} value={payment.id}>
        {payment.paidOn} · {payment.band || "Payment"} · {money(payment.amount)}
      </option>)}
    </select>
  </Field>;
}

function PaymentForm({
  workspace,
  database,
  busy,
  save,
}: {
  workspace: ClientWorkspace;
  database: boolean;
  busy: boolean;
  save: (p: object) => void;
}) {
  const bands = new Map<
    string,
    { name: string; members: ClientWorkspace["musicians"] }
  >();
  for (const musician of workspace.musicians) {
    const key = bandKey(musician.band);
    if (!key) continue;
    const group = bands.get(key);
    if (group) group.members.push(musician);
    else bands.set(key, { name: musician.band.trim(), members: [musician] });
  }
  const [selected, setSelected] = useState(workspace.musicians[0]?.id || "");
  const [band, setBand] = useState(workspace.musicians[0]?.band || "");
  const [date, setDate] = useState(today);
  const [amount, setAmount] = useState(() => String(tariff(today()) / 100));
  const [id] = useState(() => crypto.randomUUID());
  const [entryKind, setEntryKind] = useState("Payment");
  const [sendContract, setSendContract] = useState(true);
  const [originalPaymentId, setOriginalPaymentId] = useState("");
  const group = selected.startsWith("band:")
    ? bands.get(selected.slice(5))
    : undefined;
  const linkedRefund = database && !group && entryKind === "Refund";
  const original = linkedRefund ? workspace.payments.find(p => p.id === originalPaymentId) : undefined;
  const amountInOre = Math.round(Number(amount) * 100);
  const withContract =
    sendContract && (Boolean(group) || entryKind === "Payment");
  const recipients =
    group?.members ?? workspace.musicians.filter(({ id }) => id === selected);
  return (
    <>
            {!workspace.musicians.length ? (
        <p>A musician must complete the registration form first.</p>
      ) : (
        <form
          onSubmit={(event) => {
            const data = fields(event);
            const { returnBy, organizerSigner, accepted, ...payment } = data;
            const values = {
              ...payment,
              id,
              amount: amountInOre,
              contract: withContract
                ? {
                    returnBy,
                    organizerSigner,
                    accepted,
                  }
                : undefined,
            };
            save(
              group
                ? {
                    ...values,
                    target: "band",
                    band: group.name,
                    memberIds: group.members.map(({ id }) => id),
                    kind: "Payment",
                  }
                : { ...values, musicianId: selected },
            );
          }}
        >
          <Field label="Payee">
            <select
              value={selected}
              onChange={(event) => {
                const next = event.target.value;
                setSelected(next);
                setOriginalPaymentId("");
                setBand(
                  workspace.musicians.find(({ id }) => id === next)?.band || "",
                );
              }}
            >
              <optgroup label="Musicians">
                {workspace.musicians.map((musician) => (
                  <option value={musician.id} key={musician.id}>
                    {musician.name}
                  </option>
                ))}
              </optgroup>
              {bands.size > 0 && (
                <optgroup label="Bands">
                  {Array.from(bands, ([key, band]) => (
                    <option value={"band:" + key} key={key}>
                      {band.name} ({band.members.length})
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </Field>
          {linkedRefund && <RefundPaymentSelect payments={workspace.payments} musicianId={selected}
            selected={originalPaymentId} onChange={setOriginalPaymentId} />}
          <div className="grid">
            <Field label={group ? "Amount per member (DKK)" : "Amount (DKK)"}>
              <input
                required
                type="number"
                min="0.01"
                max="1000000"
                step="0.01"
                name="amount"
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
              />
            </Field>
            <Field label="Payment type">
              <select name="paymentType" required defaultValue="Bank transfer">
                <option>Cash</option>
                <option>Bank transfer</option>
                <option>Mobilepay</option>
              </select>
            </Field>
            <Field label="Date paid">
              <input
                name="paidOn"
                type="date"
                required
                defaultValue={today()}
              />
            </Field>
            {!group && (
              <Field label="Band">
                <input
                  name="band"
                  value={original?.band ?? band}
                  readOnly={linkedRefund}
                  onChange={(event) => setBand(event.target.value)}
                />
              </Field>
            )}
            <Field label="Performance date">
              <input
                name="performedOn"
                type="date"
                required
                value={original?.performedOn ?? date}
                readOnly={linkedRefund}
                onChange={(event) => {
                  const next = event.target.value;
                  if (amountInOre === tariff(date))
                    setAmount(String(tariff(next) / 100));
                  setDate(next);
                }}
              />
            </Field>
            <Field label="Payment reference">
              <input
                name="reference"
                defaultValue={workspace.venue.reference}
              />
            </Field>
            {!group && (
              <Field label="Entry type">
                <select
                  name="kind"
                  value={entryKind}
                  onChange={(event) => setEntryKind(event.target.value)}
                >
                  <option>Payment</option>
                  <option>Refund</option>
                </select>
              </Field>
            )}
          </div>
          <Field label="Notes (optional)">
            <textarea name="notes" rows={2} />
          </Field>
          {entryKind === "Payment" && tariff(date) > 0 && (
            <p className="fine">
              DMF reference · {money(tariff(date))} per musician
            </p>
          )}
          {group && (
            <div className="band-total">
              <p>{group.members.map(({ name }) => name).join(", ")}</p>
              <strong>
                {group.members.length} × {money(amountInOre)} ={" "}
                {money(group.members.length * amountInOre)}
              </strong>
            </div>
          )}
          {(group || entryKind === "Payment") && (
            <label className="check">
              <input
                type="checkbox"
                checked={sendContract}
                onChange={(event) => setSendContract(event.target.checked)}
              />{" "}
              Email a DMF contract for signing
            </label>
          )}
          {withContract && (
            <>
              <p className="fine">
                Send to {recipients.map(({ email }) => email).join(", ")}. The
                contract uses the performance date and fee entered above.
              </p>
              <PaymentContractFields />
            </>
          )}
          <button disabled={busy || (linkedRefund && !original)}>
            {busy
              ? "Saving…"
              : withContract
                ? "Save and send contract"
                : group
                  ? "Save band payment"
                  : "Save payment"}
          </button>
        </form>
      )}
    </>
  );
}

function MusicianEditor({
  profile,
  masked,
  busy,
  save,
  remove,
  restore,
}: {
  profile: Omit<Musician, "cpr" | "account" | "registration">;
  masked?: SensitiveDetails;
  busy: boolean;
  save: (profile: object) => void;
  remove: () => void;
  restore: () => void;
}) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState(
    profile.preferredPaymentType || "Bank transfer",
  );
  if (profile.deletedAt)
    return (
      <>
                <p>{profile.name}</p>
        <p className="fine">
          Restore this musician to make them available in the active musician
          list.
        </p>
        <button disabled={busy} onClick={restore}>
          {busy ? "Restoring…" : "Restore musician"}
        </button>
      </>
    );
  return (
    <form
      onSubmit={(event) =>
        save({ cpr: "", cvr: profile.cvr, ...fields(event) })
      }
    >
            <div className="grid">
        <Field label="Legal name">
          <input
            name="name"
            defaultValue={profile.name}
            required
            minLength={2}
          />
        </Field>
        <Field label="Email">
          <input
            type="email"
            name="email"
            defaultValue={profile.email}
            required
          />
        </Field>
        <Field label="Phone">
          <input type="tel" name="phone" defaultValue={profile.phone} />
        </Field>
        <Field label="Band">
          <input name="band" defaultValue={profile.band} />
        </Field>
        <Field label="Full address">
          <input
            name="address"
            defaultValue={profile.address}
            required
            minLength={5}
          />
        </Field>
        <TaxFields profile={profile} maskedCpr={masked?.cpr} venueSide />
      </div>
      <Field label="Preferred payment method">
        <select
          name="preferredPaymentType"
          value={paymentMethod}
          onChange={(event) =>
            setPaymentMethod(event.target.value as typeof paymentMethod)
          }
        >
          <option>Bank transfer</option>
          <option>Cash</option>
          <option>Mobilepay</option>
        </select>
      </Field>
      {paymentMethod === "Mobilepay" && (
        <Field label="MobilePay number">
          <input
            name="mobilePayNumber"
            type="tel"
            autoComplete="off"
            placeholder={masked?.mobilePayNumber}
            required={!masked?.mobilePayNumber}
          />
        </Field>
      )}
      {paymentMethod === "Bank transfer" && <BankFields masked={masked} />}
      {masked && Object.values(masked).some(Boolean) && (
        <RevealSensitive
          target={{ musicianId: profile.id }}
          keys={["cpr", "registration", "account", "iban", "mobilePayNumber"]}
        />
      )}
      <button disabled={busy}>{busy ? "Saving…" : "Save musician"}</button>
      <div className="booking-form">
        {confirmDelete ? (
          <>
            <p>Delete {profile.name} from the active musician list?</p>
            <p className="fine">
              Bookings, contracts and payment history are retained. You can
              restore the musician under Show deleted musicians.
            </p>
            <div className="row">
              <button type="button" className="action-danger" disabled={busy} onClick={remove}>
                Confirm delete
              </button>
              <button
                type="button"
                className="secondary"
                disabled={busy}
                onClick={() => setConfirmDelete(false)}
              >
                Cancel
              </button>
            </div>
          </>
        ) : (
          <button
            type="button"
            className="action-danger-quiet"
            disabled={busy}
            onClick={() => setConfirmDelete(true)}
          >
            Delete musician
          </button>
        )}
      </div>
    </form>
  );
}

function VenueForm({
  venue,
  busy,
  save,
}: {
  venue: Venue;
  busy: boolean;
  save: (v: Venue) => void;
}) {
  return (
    <form
      className="panel venue-form"
      onSubmit={(e) => {
        const values = fields(e);
        save({ ...values, collectCpr: venue.collectCpr } as Venue);
      }}
    >
      <h2>Organizer details</h2>
      <div className="grid">
        {(
          [
            ["name", "Venue name"],
            ["legalName", "Legal organizer name"],
            ["address", "Full address"],
            ["cvr", "CVR"],
            ["email", "Email"],
            ["phone", "Phone"],
            ["reference", "Default payment reference"],
          ] as const
        ).map(([key, label]) => (
          <Field key={key} label={label}>
            <input
              name={key}
              defaultValue={venue[key]}
              required={!["phone", "reference"].includes(key)}
              type={key === "email" ? "email" : "text"}
              pattern={key === "cvr" ? "[0-9]{8}" : undefined}
            />
          </Field>
        ))}
      </div>
      <h2>Tax reporting</h2>
      <div className="grid">
        <Field label="SE number (optional)">
          <input
            name="seNumber"
            defaultValue={venue.seNumber}
            inputMode="numeric"
            pattern="[0-9]{8}"
          />
          <small className="field-hint">
            Used as the payer on the monthly eIndkomst file. Leave empty to use the CVR.
          </small>
        </Field>
      </div>
      <button disabled={busy}>{busy ? "Saving…" : "Save venue details"}</button>
    </form>
  );
}
function Reports({ workspace, onTaxReporting }: { workspace: ClientWorkspace; onTaxReporting: () => void }) {
  const href = useWorkspaceHref();
  const [period, setPeriod] = useState<"month" | "week" | "year">("month");
  const [musician, setMusician] = useState("");
  const [band, setBand] = useState("");
  const selected = workspace.payments.filter(
    (p) =>
      !p.voidReason &&
      (!musician || p.musicianId === musician) &&
      (!band || p.band === band),
  );
  const totals = new Map<string, number>();
  for (const p of selected) {
    const group =
      period === "week"
        ? isoWeek(p.paidOn)
        : p.paidOn.slice(0, period === "month" ? 7 : 4);
    totals.set(group, (totals.get(group) || 0) + net(p));
  }
  return (
    <section aria-label="Payment totals">
      <div className="report-tools">
      <div className="filters">
        <Field label="Group by">
          <select aria-label="Group by" value={period} onChange={(e) => setPeriod(e.target.value as typeof period)}>
            <option value="week">Week</option>
            <option value="month">Month</option>
            <option value="year">Year</option>
          </select>
        </Field>
        <Field label="Musician">
          <select
            value={musician}
            onChange={(e) => setMusician(e.target.value)}
          >
            <option value="">All musicians</option>
            {[...workspace.musicians, ...workspace.deletedMusicians].map(
              (m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                  {m.deletedAt ? " (deleted)" : ""}
                </option>
              ),
            )}
          </select>
        </Field>
        <Field label="Band">
          <select value={band} onChange={(e) => setBand(e.target.value)}>
            <option value="">All bands</option>
            {[...new Set(workspace.payments.map((p) => p.band).filter(Boolean))]
              .sort()
              .map((b) => (
                <option key={b}>{b}</option>
              ))}
          </select>
        </Field>
      </div>
        <button type="button" className="button secondary" disabled={!totals.size} onClick={() => {
          const url = URL.createObjectURL(new Blob([paymentTotalsCsv(period, totals)], { type: "text/csv;charset=utf-8" }));
          const a = document.createElement("a");
          a.href = url; a.download = "stagebook-payment-totals-" + period + ".csv"; a.click();
          setTimeout(() => URL.revokeObjectURL(url), 30000);
        }}>Download totals CSV</button>
        <a className="button secondary" href={href(workspacePath("Tax reporting"))} onClick={(event) => {
          if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
          event.preventDefault();
          onTaxReporting();
        }}>Tax reporting</a>
      </div>
      <div className="report-total">
        <span>Net paid</span><strong>{money(selected.reduce((sum, p) => sum + net(p), 0))}</strong>
      </div>
      <section className="report-rows" aria-labelledby="report-periods">
      <h2 id="report-periods">By {period}</h2>
      {totals.size ? (
        <table>
          <thead>
            <tr>
              <th>Period</th>
              <th>Net paid</th>
            </tr>
          </thead>
          <tbody>
            {[...totals]
              .sort(([a], [b]) => b.localeCompare(a))
              .map(([label, value]) => (
                <tr key={label}>
                  <td>{label}</td>
                  <td>{money(value)}</td>
                </tr>
              ))}
          </tbody>
        </table>
      ) : (
        <p>No payments match these filters.</p>
      )}
      </section>
    </section>
  );
}

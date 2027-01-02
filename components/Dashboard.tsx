"use client";

import { PhoneSizeRow } from "./PhoneSizeRow";
import dynamic from "next/dynamic";
import { GlassRow, useGlassChoice } from "./GlassSwitch";
import { SchemeSwitch } from "./SchemeSwitch";
import { bookingDestination } from "@/lib/workflow-copy";
import { readTableState, sortRows, writeTableState, type SortDir } from "@/lib/table-state";
import { copenhagenDateTime } from "@/lib/civil-date";
import { readyActs, navCounts, type NavBadge } from "@/lib/control-nav";
import type { CommandItem } from "@/lib/command-search";
import { Fragment, useCallback, useEffect, useMemo, useState, useRef, type FormEvent, useLayoutEffect } from "react";
import { longDate, money, net, today, hasCpr, needsCpr } from "@/lib/basics";
import type { Musician, Payment, SignedContract } from "@/lib/model";
import Bookings from "./Bookings";
import { CalmDialog } from "./CalmBookings";
import { clearBookingDraft, startBookingOn } from "@/lib/booking-draft";
import { GuideWelcome } from "./GuideWelcome";
import { Field, fields } from "./form-parts";
import { fetchTheRest, later } from "./later";
import { Amount } from "./CalmMotion";
import { CalmMonth, payHeading } from "./CalmPages";
import { contractsHeading } from "./CalmContracts";
import BookingCalendar from "./BookingCalendar";
import { workspaceLocation, workspacePath, type WorkspacePage as Page } from "@/lib/workspace-location";
import { useDock } from "./useDock";
import Toast from "./Toast";
import { useWide } from "./useWide";
import { openInNewVersion } from "@/lib/app-version";
import { deskUrl } from "@/lib/desk-request";
import { showBackgrounds } from "@/lib/background-choice";
import { forgetResults } from "@/lib/kept-results";
import { forgetAccounts, keptAccounts, lookUpAccounts } from "@/lib/pay-accounts";
import { askAccounts } from "./PayAct";
import { useWorkspace } from "./useWorkspace";
import { SearchField, WorkspaceIcon } from "./WorkspaceChrome";
import { ContractCopies, ContractRow } from "./ContractRows";
import { ViewportTheme } from "./ViewportTheme";
import { type SensitiveDetails } from "./RevealSensitive";
import { request } from "@/lib/request";
import { SignInStage } from "./SignInStage";
import { StagebookLogo } from "./StagebookLogo";
import { fullTour, guides } from "@/lib/guides";
import { dayMonth, isDay, monthOnly, noon } from "@/lib/day-format";

// Only Today, Bookings and the calendar are in the first download. The rest follows as soon as the first page is up.
const AccountSecurity = later(() => import("./AccountSecurity").then((part) => part.AccountSecurity));
const Backgrounds = later(() => import("./Backgrounds").then((part) => part.Backgrounds));
// Large, so it is only fetched when Liquid is chosen in More.
const CardLiquid = dynamic(() => import("./CardLiquid").then((part) => part.CardLiquid, () => () => null), { ssr: false });
const CalmMusicians = later(() => import("./CalmMusicians").then((part) => part.CalmMusicians));
const MusicianProfile = later(() => import("./MusicianProfile").then((part) => part.MusicianProfile));
const CommandPalette = later(() => import("./CommandPalette").then((part) => part.default));
const NewBooking = later(() => import("./NewBooking").then((part) => part.NewBooking));
const BookingReview = later(() => import("./BookingReview").then((part) => part.default));
const TaxReporting = later(() => import("./TaxReporting").then((part) => part.default));
const ContractReceipt = later(() => import("./Contract").then((part) => part.ContractReceipt));
const Payments = later(() => import("./ControlForms").then((part) => part.Payments));
const PaymentForm = later(() => import("./ControlForms").then((part) => part.PaymentForm));
const MusicianEditor = later(() => import("./ControlForms").then((part) => part.MusicianEditor));
const VenueForm = later(() => import("./ControlForms").then((part) => part.VenueForm));
const ReportsPage = later(() => import("./ReportsPage").then((part) => part.ReportsPage));
const Insights = later(() => import("./Insights").then((part) => part.default));
const Guides = later(() => import("./Guide").then((part) => part.Guides));

// A page opened by its address or loaded again fetches its own part at once, beside its data.
const partOf: Partial<Record<Page, { get: () => unknown }>> = {
  Dashboard: Insights, Reports: ReportsPage, "Tax reporting": TaxReporting, Musicians: CalmMusicians, Venue: VenueForm,
};
if (typeof window !== "undefined") {
  const { page, review } = workspaceLocation(location.search, location.hash);
  void (review ? BookingReview : partOf[page])?.get();
}

const emailChecks: Record<string, string> = {
  configured: "The email sender is set up. Check a booking’s delivery status to see what was sent.",
  missing: "The email sender is not set up.",
  test: "Email delivery is simulated in this test workspace.",
};

const deliveryMessages: Record<string, string> = {
  MAIL_PERMISSION:
    "The mail provider refused the sender. Check the mail settings, then retry.",
  MAIL_QUOTA:
    "The daily email limit is reached. Copy the signing link to share it now.",
  MAIL_ADDRESS:
    "The recipient’s address was rejected. Check the address before you share the signing link.",
  MAIL_ATTACHMENT:
    "The contract PDF could not be attached. Check that the current Vercel build is live, then retry.",
  MAIL_TEST_RECIPIENT: "The staging mail policy blocked this message. Check the recipient and link origin.",
  MAIL_INACTIVE: "This signing request is no longer active.",
  MAIL_UNCERTAIN:
    "It isn’t certain that this email was sent. Copy the signing link to share it yourself.",
};

type Modal =
  | { kind: "payment" }
  | { kind: "contract"; contract: SignedContract }
  | {
      kind: "musician";
      profile: Omit<Musician, "cpr" | "account" | "registration">;
      masked?: SensitiveDetails;
      /** The form is open, not the profile. */
      edit?: boolean;
    }
  | { kind: "void"; payment: Payment }
  | { kind: "account" }
  | { kind: "background" };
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
  Dashboard: "chart",
} as const;
const controlIcons = { ...pageIcons, Bookings: "list", "Tax reporting": "receipt" } as const;
const tabs: readonly Page[] = ["Overview", "Bookings", "Calendar", "Payments"];
const morePages: readonly Page[] = ["Contracts", "Musicians", "Venue"];
/** The dashboard has its own place in the top bar. The phone's tab bar is full, so there it is the first thing under More. */
const topTabs: readonly Page[] = [...tabs, "Dashboard"];
const phoneMore: readonly Page[] = ["Dashboard", ...morePages];
const controlHeadings: Record<Page, string> = {
  Dashboard: "Dashboard",
  Overview: "Overview",
  Bookings: "Bookings",
  Calendar: "Calendar",
  Contracts: "Contracts",
  Payments: "Payments",
  Reports: "Reports",
  "Tax reporting": "Tax reporting",
  Musicians: "Musicians",
  Venue: "Venue",
};
/** What each page is for, beside its name in the search window. */
const pageHints: Record<Page, string> = {
  Dashboard: "Sales, costs and free nights",
  Overview: "What needs you now",
  Bookings: "Every booking and its next step",
  Calendar: "Shows by month",
  Contracts: "Review, sign and send",
  Payments: "Fees to pay and paid",
  Reports: "Nights and totals",
  "Tax reporting": "Records for SKAT and your accountant",
  Musicians: "Details and what they were paid",
  Venue: "Details shown on contracts",
};
const contractViews = [
  ["review", "Review", "Review contracts"],
  ["copies", "Copies", "Contract copies"],
  ["signing", "Signing", "Signing requests"],
  ["links", "Links", "Registration links"],
] as const;
type ContractView = (typeof contractViews)[number][0];


/** The order pages sit in, left to right, so moving between them slides the right way. */
const pageOrder: Page[] = ["Overview", "Bookings", "Contracts", "Calendar", "Payments", "Reports", "Tax reporting", "Dashboard", "Musicians", "Venue"];

/** How many things on a page wait for the venue. */
const Badge = ({ badge }: { badge?: NavBadge }) => badge && <em className="nav-badge" data-tone={badge.tone}
  aria-label={`${badge.count} ${badge.tone === "late" ? "including overdue" : "need attention"}`}>{badge.count}</em>;

/**
 * The whole workspace, at one address for every screen. The first page is Today. On a phone it is the night itself, to confirm who played,
 * and Today on a computer. The running order and the result of a night are for a computer only.
 */
/** The Dashboard and the four Payments pages stand on one still picture, with glass cards (app/taste.css). */
const onPicture = new Set<string>(["Dashboard", "Payments", "Reports", "Tax reporting"]);

export default function Dashboard() {
  const wide = useWide();
  const glass = useGlassChoice();
  const openNew = useRef<() => void>(() => {});
  const [reviewId, setReviewId] = useState("");
  const [focusBooking, setFocusBooking] = useState("");
  const [page, setPage] = useState<Page>("Overview");
  const [newBooking, setNewBooking] = useState(false);
  /** Where New booking's own step in the browser's history is: there, or on its way out after the window was closed. */
  const newStep = useRef<"" | "open" | "leaving">("");
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [guide, setGuide] = useState("");
  const [nightsMonth, setNightsMonth] = useState("");
  const [paymentView, setPaymentView] = useState<"queue" | "history">("queue");
  const [runningOrder, setRunningOrder] = useState(false);
  const [contractView, setContractView] = useState<ContractView>("review");
  const [mode, setMode] = useState<
    "loading" | "offline" | "setup" | "login"
  >("loading");
  const [updating, setUpdating] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [modal, setModal] = useState<Modal | null>(null);
  const [search, setSearch] = useState("");
  const [showDeletedMusicians, setShowDeletedMusicians] = useState(false);
  const [copiesQuery, setCopiesQuery] = useState("");
  const [musicianSort, setMusicianSort] = useState("name");
  const [musicianDir, setMusicianDir] = useState<SortDir>("asc");
  const musicianUrlReady = useRef(false);
  useEffect(() => {
    if (page !== "Musicians") return;
    const saved = readTableState(window.location.search, "m", { filters: ["deleted"], sorts: ["name", "band", "paid"] });
    if (saved.filter) setShowDeletedMusicians(true);
    if (saved.sort) setMusicianSort(saved.sort);
    if (saved.dir) setMusicianDir(saved.dir);
    musicianUrlReady.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page === "Musicians"]);
  useEffect(() => {
    if (page !== "Musicians" || !musicianUrlReady.current) return;
    const search = writeTableState(window.location.search, "m", {
      filter: showDeletedMusicians ? "deleted" : "",
      sort: musicianSort === "name" ? "" : musicianSort,
      dir: musicianDir === "asc" ? "" : musicianDir,
    });
    if (search !== window.location.search)
      window.history.replaceState(window.history.state, "", window.location.pathname + search + window.location.hash);
  }, [page, showDeletedMusicians, musicianSort, musicianDir]);
  const [signingUrl, setSigningUrl] = useState("");
  const [emailCheck, setEmailCheck] = useState<{ mail: string }>();
  const [emailChecking, setEmailChecking] = useState(false);
  const calmNav = useRef<HTMLElement>(null);
  const calmTabs = useRef<HTMLElement>(null);
  const [pageDirection, setPageDirection] = useState<"forward" | "back">();
  // The four tabs of Payments share one page: the title and the tabs stay, and only what is under them moves.
  const [tabDirection, setTabDirection] = useState<"forward" | "back">();
  const navigation = useRef<HTMLDivElement>(null);
  const enterGate = useCallback((gate: "setup" | "login") => {
    clearBookingDraft();
    forgetResults();
    forgetAccounts();
    setModal(null);
    setSigningUrl("");
    setEmailCheck(undefined);
    setNotice("");
    setSearch("");
    setError("");
    setMode(gate);
  }, []);
  const { snapshot, accept, refresh, clear } = useWorkspace(enterGate);
  const data = snapshot?.workspace;
  const [refreshError, setRefreshError] = useState("");
  const refreshQuietly = useCallback((force = false) => {
    void refresh(force)
      .then(() => setRefreshError(""))
      .catch(() => setRefreshError("Could not refresh Stagebook. Showing the last loaded data."));
  }, [refresh]);

  async function updateWorkspace() {
    setUpdating(true);
    setError("");
    try {
      await refresh(true);
      setRefreshError("");
      setNotice("Stagebook refreshed.");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setUpdating(false);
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
  // The numbers in the menu only change with the bookings and the clock, not with every key that is typed.
  const { date: clockDay, time: clockTime } = copenhagenDateTime(), allBookings = snapshot?.bookings;
  const navigationCounts = useMemo(() => navCounts(allBookings ?? [], clockDay, { date: clockDay, time: clockTime }), [allBookings, clockDay, clockTime]);
  const tabTitle = !signedIn ? "Sign in" : reviewId ? "Sign contract" : page === "Overview" ? "Today" : page;
  useEffect(() => {
    // Next puts its own title back when it finishes starting, which can be after the data is here.
    const wanted = tabTitle + " · Stagebook", keep = () => { if (document.title !== wanted) document.title = wanted; };
    keep();
    const watch = new MutationObserver(keep);
    watch.observe(document.head, { childList: true, subtree: true, characterData: true });
    return () => watch.disconnect();
  }, [tabTitle]);
  useLayoutEffect(() => {
    if (!signedIn) return;
    const bars = [calmNav.current].filter((bar) => bar !== null);
    let frame = 0;
    // Measure after the browser has laid out the incoming page.
    const place = () => {
      const positions = bars.map((bar) => {
        const active = bar.querySelector<HTMLElement>(':scope > button[aria-current="page"]');
        return active?.offsetWidth
          ? [active.offsetLeft, active.offsetTop, active.offsetWidth, active.offsetHeight]
          : null;
      });
      bars.forEach((bar, index) => {
        const position = positions[index];
        bar.dataset.pill = position ? "on" : "off";
        if (!position) return;
        const [x, y, width, height] = position;
        bar.style.setProperty("--pill-x", x + "px");
        bar.style.setProperty("--pill-y", y + "px");
        bar.style.setProperty("--pill-w", width + "px");
        bar.style.setProperty("--pill-h", height + "px");
      });
      if (bars.some((bar) => bar.dataset.pill === "on" && !bar.dataset.ready)) {
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(() => {
          for (const bar of bars) {
            if (bar.dataset.pill === "on") bar.dataset.ready = "1";
          }
        });
      }
    };
    const observer = new ResizeObserver(place);
    for (const bar of bars) {
      observer.observe(bar);
      for (const button of bar.querySelectorAll("button")) observer.observe(button);
    }
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [page, signedIn]);
  useDock(calmTabs, page, signedIn);
  useEffect(() => { if (signedIn) return fetchTheRest(); }, [signedIn]);
  useEffect(() => { if (data) showBackgrounds(data.backgrounds); }, [data]);
  // Who has bank details is asked as soon as the workspace is there, a few acts at a time, so Payments is complete when it is opened.
  const acts = useRef<ReturnType<typeof readyActs>>([]);
  acts.current = snapshot ? readyActs(snapshot.bookings) : [];
  useEffect(() => {
    if (!signedIn) return;
    let gone = false;
    const left = acts.current.filter((act) => !keptAccounts(act));
    const next = async () => {
      for (let act = left.shift(); act && !gone; act = left.shift()) await lookUpAccounts(act, askAccounts).catch(() => undefined);
    };
    for (let line = 0; line < 4; line++) void next();
    return () => { gone = true; };
  }, [signedIn]);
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
      const current = workspaceLocation(location.search, location.hash);
      setPage(current.page);
      setPageDirection(undefined);
      setTabDirection(undefined);
      setReviewId(current.review);
      setFocusBooking(current.booking);
      setRunningOrder(current.page === "Calendar" && new URLSearchParams(location.search).get("order") === "1");
      if (current.page === "Payments") setPaymentView(new URLSearchParams(location.search).get("tab") === "history" ? "history" : "queue");
      if (current.page === "Contracts") setContractView("review");
    };
    readLocation();
    const moved = () => {
      const step = newStep.current;
      newStep.current = "";
      if (step === "leaving") return;
      // Back closes New booking with its movement, and the page under it is not touched.
      if (step === "open") { document.querySelector("dialog[data-bare][open]")?.dispatchEvent(new Event("cancel", { cancelable: true })); return; }
      readLocation();
    };
    window.addEventListener("popstate", moved);
    void start();
    return () => window.removeEventListener("popstate", moved);
  }, [start]);
  useEffect(() => {
    if (!notice) return;
    const timeout = setTimeout(() => setNotice(""), 4500);
    return () => clearTimeout(timeout);
  }, [notice]);
  useEffect(() => {
    if (!signedIn) return;
    const searchShortcut = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || event.repeat) return;
      const activeDialog = document.querySelector("dialog[open]:modal");
      if (activeDialog && !activeDialog.classList.contains("command-palette")) return;
      if ((event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === "k") {
        event.preventDefault();
        if (activeDialog instanceof HTMLDialogElement) activeDialog.close();
        setPaletteOpen(!activeDialog);
      } else if (event.code === "KeyN" && event.altKey && !event.metaKey && !event.ctrlKey && !event.shiftKey &&
        !activeDialog &&
        !(event.target instanceof HTMLElement && event.target.closest("input, textarea, select, [contenteditable]"))) {
        event.preventDefault();
        openNew.current();
      }
    };
    window.addEventListener("keydown", searchShortcut);
    return () => window.removeEventListener("keydown", searchShortcut);
  }, [signedIn]);

  function go(next: Page, view: typeof paymentView = "queue", stay = false) {
    const path = workspacePath(next) + (next === "Payments" && view === "history" ? "&tab=history" : "");
    // Changing page is the quiet moment to move to a newer version. Not while something is being saved, and not (`stay`) when this page has more to show after the change.
    if (!stay && !busy && (next !== page || (next === "Payments" && view !== paymentView)) && openInNewVersion(path)) return;
    const tabs = ["Payments", "Payment history", "Reports", "Tax reporting"];
    const tabOf = (at: Page, its: typeof paymentView) => tabs.indexOf(at === "Payments" && its === "history" ? "Payment history" : at);
    const from = focusBooking ? -1 : tabOf(page, paymentView), to = tabOf(next, view), betweenTabs = from >= 0 && to >= 0;
    setRunningOrder(false);
    if (navigation.current?.matches(":popover-open")) navigation.current.hidePopover();
    if (next !== page || reviewId || focusBooking || (next === "Calendar" && runningOrder) || (betweenTabs && from !== to)) {
      window.history.pushState(null, "", path);
      setReviewId("");
      setFocusBooking("");
    }
    if (betweenTabs) {
      if (from !== to) setTabDirection(to < from ? "back" : "forward");
    } else setTabDirection(undefined);
    if (next !== page && !betweenTabs) {
      setPageDirection(pageOrder.indexOf(next) < pageOrder.indexOf(page) ? "back" : "forward");
    }
    setPage(next);
    if (next !== "Reports") setNightsMonth("");
    if (next !== page) refreshQuietly();
    if (next === "Payments") setPaymentView(view);
    if (next === "Contracts") setContractView("review");
    window.scrollTo(0, 0);
    // A pressed tab is still there afterwards, so the keyboard stays on it.
    if (!betweenTabs) document.getElementById("workspace-content")?.focus({ preventScroll: true });
    setSearch("");
    setError("");
  }
  async function mutate(action: string, values: object) {
    setBusy(true);
    setError("");
    try {
      const result = await request(deskUrl, { action, data: values });
      accept(result);
      setModal(null);
      if (result.delivery) {
        const { sent, failed, issues, message } = result.delivery;
        if (failed) {
          go("Contracts", "queue", true);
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
                "The email could not be confirmed. Copy the signing link to share it yourself."),
          );
        } else setNotice(`${sent} signing email(s) sent.`);
      } else setNotice("Saved to Stagebook.");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function openMusician(id: string, edit = false) {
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
        edit: edit || Boolean(result.profile.deletedAt),
      });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function viewContract(id: string) {
    // The finished contract is the PDF. Opened straight from the press, or the browser blocks the new tab.
    if (snapshot?.workspace.contracts.find((contract) => contract.id === id)?.pdf) {
      const url = "/api/contracts/" + encodeURIComponent(id) + "/pdf";
      if (!window.open(url, "_blank")) location.assign(url);
      return;
    }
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
    if (busy) return;
    setError("");
    setModal(null);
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

  if (!snapshot || !data) {
    const form = mode === "login" || mode === "setup";
    const mark = <strong className="control-gate-mark" aria-hidden="true"><StagebookLogo /></strong>;
    const inside = <>
      {form && mark}
          <h1 id="gate-title" className="auth-title">{mode === "login" ? "Sign in" : mode === "setup" ? "Set up Stagebook" : "Venue workspace"}</h1>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          {mode === "loading" ? (
            <div className="workspace-loading" role="status" aria-live="polite"><div className="desk-skeleton" aria-hidden="true"><i /><i /><i /><i /></div><span>Opening workspace…</span></div>
          ) : mode === "offline" ? (
            <button type="button" onClick={() => void start()}>Try again</button>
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
    </>;
    return (
      <main className="gate sign-in compact-sign-in control-gate" data-form={form || undefined}>
        <ViewportTheme />
        {form ? <SignInStage>{inside}</SignInStage> : <>
          <aside className="control-gate-intro">{mark}</aside>
          <div className="gate-inner">{inside}</div>
        </>}
      </main>
    );
  }
  const matching = page === "Musicians"
    ? (showDeletedMusicians ? data.deletedMusicians : data.musicians).filter((m) =>
        [m.name, m.band, m.email].join(" ").toLowerCase().includes(search.toLowerCase()),
      )
    : [];
  // Payments and Contracts say what to do. Their other views and the other pages say what they are.
  const heading = page === "Contracts" ? contractView === "review" ? contractsHeading(snapshot.bookings) : contractViews.find(([view]) => view === contractView)![2]
    : page !== "Payments" || focusBooking ? controlHeadings[page]
    : paymentView === "history" ? "Payment history" : payHeading(snapshot.bookings);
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
  const registrationRow = (booking: (typeof registrationBookings)[number]) => {
    const open = !booking.registrationClosed && !booking.registrationExpired;
    return <ContractRow key={booking.id} title={booking.act} date={booking.date} booking={booking}
      status={booking.registrationExpired ? "Expired" : booking.registrationClosed ? "Closed" : "Open"} kind={open ? "wait" : booking.registrationExpired ? "problem" : "done"}
      detail={booking.performance ? `${booking.members.length} of ${booking.expectedMembers} registered` : "Lineup pending"}
      href={open ? `/?booking=${encodeURIComponent(booking.id)}#booking-details` : undefined} />;
  };
  const paid = (prefix: string) =>
    data.payments
      .filter((p) => p.paidOn.startsWith(prefix))
      .reduce((sum, p) => sum + net(p), 0);
  const account = (
    <button type="button" className="workspace-nav-button" onClick={() => {
      document.getElementById("control-more")?.hidePopover();
      if (navigation.current?.matches(":popover-open")) navigation.current.hidePopover();
      setError("");
      setModal({ kind: "account" });
    }}>
      <WorkspaceIcon name="lock" /><span>Password and backup</span>
    </button>
  );
  const background = (
    <button type="button" className="workspace-nav-button" onClick={() => {
      document.getElementById("control-more")?.hidePopover();
      if (navigation.current?.matches(":popover-open")) navigation.current.hidePopover();
      setError("");
      setModal({ kind: "background" });
    }}>
      <WorkspaceIcon name="palette" /><span>Background</span>
    </button>
  );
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
  /** New booking opens over the page, which stays where it is. It gets its own step in the browser's history, so Back closes it. */
  function openNewBooking() {
    if (newBooking) return;
    window.history.pushState(null, "", location.href);
    newStep.current = "open";
    setNewBooking(true);
  }
  function closeNewBooking() {
    setNewBooking(false);
    if (newStep.current === "open") { newStep.current = "leaving"; window.history.back(); }
  }
  openNew.current = openNewBooking;

  function showRunningOrder() {
    window.history.pushState(null, "", workspacePath("Calendar") + "&order=1");
    window.dispatchEvent(new PopStateEvent("popstate"));
    window.scrollTo(0, 0);
    document.getElementById("workspace-content")?.focus({ preventScroll: true });
  }
  function closeControlBooking() {
    window.history.pushState(null, "", workspacePath("Bookings"));
    setFocusBooking("");
  }
  // Who played tonight is recorded on the first page, on a phone and on a computer, so that page carries the number.
  const { Calendar: tonightCount, ...otherCounts } = navigationCounts;
  const counts: Partial<Record<Page, NavBadge>> = { ...otherCounts, Overview: tonightCount };
  // On a phone a link to a show's attendance opens it on its first page.
  const tonight = !wide && (page === "Overview" || (page === "Calendar" && (Boolean(focusBooking) || runningOrder)));
  const navGroup = (current: Page): Page =>
    current === "Contracts" ? "Bookings" : current === "Calendar" && tonight ? "Overview" : current === "Reports" || current === "Tax reporting" ? "Payments" : current;
  const pageName = (item: Page) => item === "Overview" ? "Today" : item;
  function openBooking(id: string) {
    window.history.pushState(null, "", bookingDestination(id));
    window.dispatchEvent(new PopStateEvent("popstate"));
    window.scrollTo(0, 0);
  }
  function selectControlBooking(id: string) {
    if (focusBooking === id && !location.hash) return;
    window.history.pushState(null, "", bookingDestination(id));
    setFocusBooking(id);
  }
  const paletteItems: CommandItem[] = paletteOpen ? [
    { id: "action:new-booking", group: "Actions", label: "New booking", hint: "Create a booking" },
    ...[fullTour(wide), ...guides(wide)].map(({ id, title }): CommandItem => ({ id: "guide:" + id, group: "Show me how", label: title, keywords: "help guide how to" })),
    ...(Object.keys(controlHeadings) as Page[]).map((name): CommandItem =>
      ({ id: "page:" + name, group: "Pages", label: pageName(name), hint: pageHints[name] })),
    ...snapshot.bookings.filter((b) => !b.cancelled && !b.retentionArchived).map((b): CommandItem => ({
      id: "booking:" + b.id, group: "Bookings", label: b.act,
      hint: [isDay(b.date) ? dayMonth.format(noon(b.date)) : "", b.workflow.label].filter(Boolean).join(" · "), keywords: b.contactName ?? "",
    })),
    ...data.musicians.map((m): CommandItem => ({ id: "musician:" + m.id, group: "Musicians", label: m.name, hint: m.band || "Independent" })),
  ] : [];
  function runCommand(id: string) {
    const [kind, ...rest] = id.split(":");
    const value = rest.join(":");
    if (kind === "action" && value === "new-booking") openNewBooking();
    else if (kind === "guide") setGuide(value);
    else if (kind === "page") go(value as Page);
    else if (kind === "booking") openBooking(value);
    else if (kind === "musician") { go("Musicians", "queue", true); void openMusician(value); }
  }
  return (
    <div className={"shell workspace-shell control-desk calm-desk taste" + (wide ? "" : " pocket-desk") + (onPicture.has(page) ? " on-picture" : " on-glass")}>
      <ViewportTheme />
      {glass === "liquid" && <CardLiquid />}
      <a className="workspace-skip" href="#workspace-content">Skip to content</a>
          <div className="status-strip" aria-hidden="true" />
          <header className="calm-bar">
            <strong className="calm-brand"><StagebookLogo /></strong>
            <nav className="calm-nav" aria-label="Main" ref={calmNav}>
              {topTabs.map((item) => {
                const badge = counts[item];
                return <button type="button" key={item} data-page={item} aria-current={navGroup(page) === item ? "page" : undefined} onClick={() => go(item)}>
                  {pageName(item)}
                  <Badge badge={badge} />
                </button>;
              })}
              <button type="button" popoverTarget="calm-more"
                aria-current={morePages.includes(page) && !tabs.includes(navGroup(page)) ? "page" : undefined}>
                More</button>
              <span className="calm-nav-pill" aria-hidden="true" />
            </nav>
            <div className="calm-bar-actions">
              <button type="button" className="calm-icon" aria-label="Search" aria-keyshortcuts="Control+K Meta+K" aria-haspopup="dialog"
                title="Search (Ctrl or ⌘ K)" onClick={() => setPaletteOpen(true)}>
                <WorkspaceIcon name="search" /><span className="calm-search-label" aria-hidden="true">Search</span></button>
              <button type="button" className="calm-primary calm-new" aria-label="New booking" aria-haspopup="dialog"
                onClick={() => openNewBooking()} aria-keyshortcuts="Alt+N">
                <span className="calm-new-label">New booking</span><span className="calm-new-plus" aria-hidden="true">+</span></button>
            </div>
          </header>
          <section id="calm-more" className="calm-more" popover="auto" aria-label="Workspace options">
            <p>{data.venue?.name || "Your venue"}</p>
            <nav aria-label="More">
              {morePages.map((item) => <button type="button" key={item}
                aria-current={page === item ? "page" : undefined}
                onClick={() => { document.getElementById("calm-more")?.hidePopover(); go(item); }}>{item}</button>)}
              <button type="button" onClick={() => { document.getElementById("calm-more")?.hidePopover(); setGuide("list"); }}>Show me how</button>
            </nav>
            <div className="calm-more-row"><span>Appearance</span><SchemeSwitch /></div>
            <GlassRow />
            {background}
            {account}
            {!snapshot.demo && signOut}
          </section>
      <nav className="control-tabbar" aria-label="Main" ref={calmTabs}>
        <span className="calm-tab-pill" aria-hidden="true" />
        {tabs.map((item) => {
          const badge = counts[item];
          return <button type="button" key={item} data-page={item} aria-current={navGroup(page) === item ? "page" : undefined} onClick={() => go(item)}>
            <WorkspaceIcon name={controlIcons[item]} />
            <span>{pageName(item)}</span>
            <Badge badge={badge} />
          </button>;
        })}
        <button type="button" popoverTarget="control-more"
          aria-current={phoneMore.includes(page) && !tabs.includes(navGroup(page)) ? "page" : undefined}>
          <WorkspaceIcon name="more" /><span>More</span>
        </button>
      </nav>
      <section id="control-more" className="control-more" popover="auto" aria-label="Workspace options">
        <p>{data.venue?.name || "Your venue"}</p>
        <nav aria-label="More">
          {phoneMore.map((item) => <button type="button" key={item} className="workspace-nav-button"
            aria-current={page === item ? "page" : undefined}
            onClick={() => { document.getElementById("control-more")?.hidePopover(); go(item); }}>
            <WorkspaceIcon name={controlIcons[item]} /><span>{item}</span>
          </button>)}
          <button type="button" className="workspace-nav-button" onClick={() => { document.getElementById("control-more")?.hidePopover(); setGuide("list"); }}>
            <WorkspaceIcon name="help" /><span>Show me how</span></button>
          {background}
          {account}
          {!snapshot.demo && signOut}
        </nav>
        <div className="control-more-scheme"><span>Appearance</span><SchemeSwitch /></div>
        <PhoneSizeRow />
        <GlassRow />
      </section>
      <Guides open={guide} wide={wide} onOpen={setGuide} onClose={() => setGuide("")} onNew={() => openNewBooking()}
        onGo={(target) => target === "Running order" ? showRunningOrder() : go(target, "queue", true)} />
      <CommandPalette open={paletteOpen} items={paletteItems} onRun={runCommand} onClose={() => setPaletteOpen(false)} />
      <main id="workspace-content" className="main" tabIndex={-1}>
        <Fragment key={navGroup(page) === "Payments" ? "Payments" : page}>
        {/* Above the page title on every page, so the heading always starts the page the same way. */}
        {snapshot.demo && <p className="workspace-refresh-note calm-demo-note" role="status">{snapshot.publicTest ? "Public test workspace · use synthetic details only. Email delivery is simulated." : "Test workspace · changes reset on restart. Email delivery is simulated."}</p>}
        {["Bookings", "Overview", "Calendar", "Dashboard"].includes(page) || (page === "Contracts" && reviewId) ? null : <div className="control-desk-pagehead" id="control-desk-pagehead" data-calm-page-motion={pageDirection}>
          <h1>{heading}</h1>
        </div>}
        <section className="content" data-calm-page-motion={pageDirection} data-tab-motion={tabDirection}>
          {error && !modal && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          {refreshError && (
            <div className="workspace-refresh-note" role="status">
              {refreshError}
              <button type="button" className="action-quiet" onClick={() => void updateWorkspace()} disabled={updating}>
                {updating ? "Refreshing…" : "Try again"}
              </button>
            </div>
          )}
          {!focusBooking && !reviewId && navGroup(page) === "Payments" && (
            <div className="desk-segments page-tabs" role="group" aria-label="Views">
              {/* Payments' own two views sit in this row too, so the page has one row of tabs, not two. */}
              {[{ tab: "Payments" as Page, label: "To pay", view: "queue" as const },
                  { tab: "Payments" as Page, label: "Payment history", short: "History", view: "history" as const },
                  { tab: "Reports" as Page, label: "Reports" }, { tab: "Tax reporting" as Page, label: "Tax reporting", short: "Tax" },
              ].map(({ tab, label, short, view }: { tab: Page; label: string; short?: string; view?: "queue" | "history" }) => {
                const badge = view === "history" ? undefined : counts[tab];
                // On a phone the four names only fit in one row when two of them are short.
                return <button key={label} type="button" aria-label={short && !wide ? label : undefined} aria-pressed={page === tab && (!view || paymentView === view)}
                  onClick={() => go(tab, view)}>
                  {short && !wide ? short : label}{badge && <em className="nav-badge" data-tone={badge.tone}>{badge.count}</em>}
                </button>;
              })}
            </div>
          )}
          {page === "Overview" && !guide && <GuideWelcome onStart={() => setGuide("around")} onList={() => setGuide("list")} />}
          {tonight || (page === "Calendar" && (focusBooking || runningOrder))
            ? <BookingCalendar {...bookingProps} focusBooking={focusBooking} desktop={wide} onBack={() => go("Calendar")} />
            : page === "Calendar" && <CalmMonth bookings={snapshot.bookings} onOpen={openBooking} onRunningOrder={wide ? showRunningOrder : undefined} />}
          {page === "Bookings" && <Bookings {...bookingProps} focusBooking={focusBooking} newBookingOpen={newBooking} onNew={openNewBooking}
            onSelectBooking={selectControlBooking}
            onCloseBooking={closeControlBooking}
            onViewContract={viewContract} viewingContract={busy} />}
          {page === "Contracts" && reviewId && <BookingReview id={reviewId} onSigned={() => refreshQuietly(true)} />}
          {page === "Overview" && wide && <Bookings {...bookingProps} calmPage="today"
            onNavigate={(target) => {
              if (target === "Running order") showRunningOrder();
              else go(target);
            }}
            onViewContract={viewContract} viewingContract={busy} />}
          {page === "Dashboard" && <Insights bookings={snapshot.bookings} revision={data.revision} wide={wide} onOpen={openBooking}
            onNew={(date) => { if (date) startBookingOn(date); openNewBooking(); }}
            onFill={({ month = "", booking }) => {
              if (wide || !booking) { setNightsMonth(month); go("Reports", "queue", true); return; }
              window.history.pushState(null, "", "/?calendar=" + encodeURIComponent(booking));
              window.dispatchEvent(new PopStateEvent("popstate"));
            }} />}
          {page === "Musicians" && (
            <>
              <div className="board-bar">
                <div className="desk-segments" role="group" aria-label="Show musicians">
                  {([["Active", false, data.musicians], ["Deleted", true, data.deletedMusicians]] as const).map(([label, deleted, people]) =>
                    <button key={label} type="button" aria-pressed={showDeletedMusicians === deleted} onClick={() => setShowDeletedMusicians(deleted)}>
                      {label}<span>{people.length}</span></button>)}
                </div>
                <SearchField label="Search musicians" placeholder="Musician or band" value={search} onChange={setSearch} />
              </div>
              {matching.length > 0 && <CalmMusicians
                rows={sortRows(matching, musicianSort, musicianDir, {
                  name: (m) => m.name,
                  band: (m) => m.band || "",
                  paid: (m) => paidByMusician.get(m.id) ?? 0,
                })}
                paid={paidByMusician} busy={busy} deleted={showDeletedMusicians}
                missingCpr={(m) => !m.deletedAt && needsCpr(m) && !hasCpr(m)}
                sort={musicianSort} descending={musicianDir === "desc"}
                onSort={(key) => {
                  if (musicianSort === key) setMusicianDir(musicianDir === "asc" ? "desc" : "asc");
                  else { setMusicianSort(key); setMusicianDir(key === "paid" ? "desc" : "asc"); }
                }}
                onOpen={(id, edit) => void openMusician(id, edit)} />}
              {!matching.length && (
                <div className="compact-empty">
                  {showDeletedMusicians
                    ? data.deletedMusicians.length ? "No deleted musicians match your search." : "No deleted musicians."
                    : "No matching musicians. Invite musicians using a booking link."}
                </div>
              )}
            </>
          )}
          {page === "Payments" && (
            <section key={paymentView} className="payments-page" aria-label="Payments">
              {focusBooking || paymentView === "queue" ? (
                <Bookings
                  {...bookingProps}
                  payments
                  focusBooking={focusBooking}
                  onViewContract={viewContract} viewingContract={busy}
                />
              ) : (
                <section
                  className="payment-history pay-split"
                  aria-label="Payment history"
                >
                  <div className="pay-side">
                    <article className="today-stage pay-panel light-card" data-face="blue" aria-labelledby="history-total">
                      <p className="stage-when desk-glass">{search.trim() ? "Paid out, matching your search" : "Paid out"}</p>
                      <div className="stage-panel desk-glass">
                        <div>
                          <h2 id="history-total"><Amount value={history.reduce((sum, payment) => sum + net(payment), 0)} /></h2>
                          <p>{history.length} {history.length === 1 ? "payment record" : "payment records"}</p>
                        </div>
                        <div className="pay-actions"><button type="button" className="calm-primary" disabled={busy}
                          onClick={() => setModal({ kind: "payment" })}>Record other payment</button></div>
                      </div>
                    </article>
                    <p className="pay-month light-card" data-face="warm"><span>Paid in {monthOnly.format(noon(today()))}</span><b><Amount value={paid(today().slice(0, 7))} /></b></p>
                  </div>
                  <div className="history-main">
                  <div className="payment-history-tools">
                    <SearchField label="Search payments" placeholder="Search payments" value={search} onChange={setSearch} />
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
                  </div>
                </section>
              )}
            </section>
          )}
          {page === "Reports" && <ReportsPage snapshot={snapshot} wide={wide} month={nightsMonth} />}
          {page === "Tax reporting" && <TaxReporting payments={data.payments} database={snapshot.database} />}
          {page === "Venue" && (
            <VenueForm
              venue={data.venue}
              busy={busy}
              save={(v) => void mutate("venue", v)}
            />
          )}
          {page === "Contracts" && !reviewId && (
            <section className="contracts-screen" aria-label="Contracts">
              <div className="board-bar tabs-bar">
                <div className="desk-segments page-tabs" role="group" aria-label="Contract sections">
                  {contractViews.map(([view, label, name]) => (
                    <button key={view} type="button" aria-pressed={contractView === view} aria-label={name}
                      onClick={() => setContractView(view)}>{label}</button>
                  ))}
                </div>
                {contractView === "copies" && data.contracts.length > 0 &&
                  <SearchField label="Search contracts" placeholder="Musician or act" value={copiesQuery} onChange={setCopiesQuery} />}
              </div>

              {contractView === "review" && <Bookings {...bookingProps} contracts />}

              {contractView === "copies" && <section aria-label="Contract copies" className="contract-copies">
                {data.contracts.length ? (
                  <ContractCopies query={copiesQuery} contracts={data.contracts} bookings={snapshot.bookings} busy={busy} onOpen={(id) => void viewContract(id)} />
                ) : <div className="desk-card empty-card"><h2>No contracts signed yet</h2></div>}
              </section>}

              {contractView === "signing" && <section aria-label="Signing requests">
                {data.invites.some((invite) => invite.paymentId || invite.bookingId) ? (
                  <div className="contract-rows desk-card"><ul>
                    {data.invites.filter((invite) => invite.paymentId || invite.bookingId).map((invite) => {
                      const active = !invite.revoked && !invite.signedAt && invite.expiresAt.slice(0, 10) >= today();
                      const status = invite.signedAt ? "Signed" : invite.revoked ? "Revoked" : !active ? "Expired"
                        : invite.emailSentAt ? "Email sent" : "Email unconfirmed";
                      return <ContractRow key={invite.id} title={invite.performerEmail || "Signing request"} date={invite.performanceDate} status={status}
                        kind={invite.signedAt ? "done" : active && invite.emailSentAt ? "wait" : "problem"}>
                        {active && <details className="contract-row-options quiet-disclosure">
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
                      </ContractRow>;
                    })}
                  </ul></div>
                ) : <div className="desk-card empty-card"><h2>No signing requests yet</h2></div>}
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
                    {emailChecks[emailCheck.mail]}
                  </p>
                )}

                <button
                  className="action-quiet"
                  disabled={updating}
                  onClick={() => void updateWorkspace()}
                >
                  {updating ? "Refreshing…" : "Refresh Stagebook"}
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
                {openRegistration.length ? <div className="contract-rows desk-card"><ul>{openRegistration.map(registrationRow)}</ul></div>
                  : <p className="compact-empty">No open booking registration links.</p>}
                {closedRegistration.length > 0 && <details className="contract-sync-tools quiet-disclosure">
                  <summary>Closed booking links · {closedRegistration.length}</summary>
                  <div className="contract-rows"><ul>{closedRegistration.map(registrationRow)}</ul></div>
                </details>}
                <h2 className="calendar-period-title">Individual links</h2>
                {data.invites.some((invite) => !invite.paymentId && !invite.bookingId) ? (
                  <div className="contract-rows desk-card"><ul>
                    {data.invites.filter((invite) => !invite.paymentId && !invite.bookingId).map((invite) => {
                      const expired = invite.expiresAt.slice(0, 10) < today();
                      const status = invite.signedAt ? "Completed" : invite.revoked ? "Revoked" : expired ? "Expired" : "Active";
                      return <ContractRow key={invite.id} kind={status === "Active" ? "wait" : status === "Expired" ? "problem" : "done"}
                        title={invite.performerEmail || (invite.musicianId ? "Personal update" : "Artist registration")}
                        date={invite.performanceDate} status={status}
                        detail={status === "Active" ? "Expires " + dayMonth.format(noon(invite.expiresAt.slice(0, 10))) : undefined}>
                        {status === "Active" && <button className="action-danger-quiet" type="button" disabled={busy}
                          onClick={() => void mutate("revoke", { id: invite.id })}>Revoke</button>}
                      </ContractRow>;
                    })}
                  </ul></div>
                ) : <p className="compact-empty">No individual registration or update links.</p>}
              </section>}
            </section>
          )}
        </section>
        </Fragment>
      </main>
      {newBooking && <NewBooking bookings={snapshot.bookings} onClose={closeNewBooking} onSaved={(id, result) => {
        // The saved booking takes the place of New booking's step, so Back still goes to the page it was opened from.
        newStep.current = "";
        window.history.replaceState(null, "", bookingDestination(id));
        setRunningOrder(false); setReviewId(""); setError(""); setSearch("");
        setPage("Bookings"); setFocusBooking(id);
        window.scrollTo(0, 0);
        if (result.workspace && result.bookings) accept(result);
        setNotice(result.message || result.warning || (result.delivery?.failed ? "Saved. Check Email status for deliveries that need attention." : "Saved."));
      }} />}
      <Toast message={notice} />
      {modal && (
        <CalmDialog key={modal.kind === "musician" && modal.edit ? "edit" : modal.kind} title={modal.kind !== "contract" && !(modal.kind === "musician" && !modal.edit)} narrow={modal.kind !== "contract"} busy={busy} onClose={closeModal}
          label={modal.kind === "payment" ? "Add payment" : modal.kind === "void" ? "Void payment" : modal.kind === "account" ? "Password and backup" : modal.kind === "background" ? "Background"
            : modal.kind === "contract" ? "Signed contract" : modal.profile.deletedAt ? "Deleted musician" : modal.edit ? "Edit musician" : modal.profile.name}>
          <div className="workspace-task">
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            {modal.kind === "contract" && (
              <ContractReceipt contract={modal.contract} inDialog pdfHref={`/api/contracts/${modal.contract.id}/pdf`} />
            )}
            {modal.kind === "account" && <AccountSecurity />}
            {modal.kind === "background" && <Backgrounds chosen={data.backgrounds} onSave={async (slot, image) => {
              setBusy(true);
              try { accept(await request(deskUrl, { action: "background", data: { slot, image } })); } finally { setBusy(false); }
            }} />}
            {modal.kind === "payment" && (
              <PaymentForm
                workspace={data}
                database={Boolean(snapshot.database)}
                busy={busy}
                save={(p) => void mutate("payment", p)}
              />
            )}
            {modal.kind === "musician" && !modal.edit && <MusicianProfile profile={modal.profile} masked={modal.masked}
              paid={data.payments.filter((payment) => payment.musicianId === modal.profile.id).reduce((sum, payment) => sum + net(payment), 0)}
              bookings={snapshot.bookings} onEdit={() => setModal({ ...modal, edit: true })} />}
            {modal.kind === "musician" && modal.edit && (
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
                                  {longDate(m.createdAt.slice(0, 10))}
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
        </CalmDialog>
      )}
    </div>
  );
}

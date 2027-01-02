import type { WorkspacePage } from "./workspace-location.ts";

/**
 * The step-by-step guides. A step opens a page, lights up one thing on it and says what it is for. `target` lists what
 * to look for, best first. When none of it is on the page yet, such as a booking in an empty workspace, the text is
 * shown by itself, so every text must also make sense alone. Keep a guide to seven steps or fewer.
 */
export type GuideStep = { page?: WorkspacePage | "Running order"; target?: string; title: string; text: string; /** In the full tour: the guide this step comes from. */ part?: { id: string; title: string } };
export type Guide = {
  id: string;
  title: string;
  about: string;
  steps: GuideStep[];
  /** The last button does the thing itself, instead of only closing. */
  finish?: { label: string; action: "new" };
};

const nav = (name: string) => `.calm-nav > button[data-page="${name}"], .control-tabbar > button[data-page="${name}"]`;

export function guides(wide: boolean): Guide[] {
  const first = "Today";
  return [
    {
      id: "around", title: "Find your way around", about: "What each page is for",
      steps: [
        { page: "Overview", target: ".night-line, .night-strip", title: first, text: wide ? "Start here. The title says what tonight needs, and tonight’s acts are below it." : "Start here on the night. It shows who plays tonight, the next two weeks and the coming shows. Press a show to open its booking." },
        ...(wide ? [{ page: "Overview" as const, target: ".today-rest", title: "Also needs you", text: "Other bookings that are waiting for the venue. The button on each one does the next step, and fees to pay are on the dark card. Tonight’s acts are above." }] : []),
        { target: nav("Bookings"), title: "Bookings", text: "Every booking, from the first request to payment." },
        { target: nav("Calendar"), title: "Calendar", text: "The whole month at a glance, with who plays when." },
        { target: nav("Payments"), title: "Payments", text: "Fees that are ready to pay, what has been paid, and reports." },
        { target: ".calm-nav > button[popovertarget], .control-tabbar > button[popovertarget]", title: "More", text: `Contracts, musicians and venue details${wide ? "" : ", and the dashboard"}. The look of the cards, Glass, your own Background and these guides are here too.${wide ? "" : " You can also change the size of Stagebook on this phone."}` },
        { target: ".calm-bar-actions > .calm-icon", title: "Search", text: "Find a booking, a musician or a page by name." },
      ],
    },
    {
      id: "book", title: "Make a booking", about: "From the act’s name to the email to the band",
      steps: [
        { target: ".calm-new", title: "New booking", text: "Press this from any page. Stagebook asks one question at a time: act, date, stage times, band contact, fee, notes and who booked it. The calendar under the date shows which nights are taken." },
        { title: "Choose how to save it", text: "“Save and email the band” sends the contact a link where they add the show details and the musicians. “Save as not confirmed” only puts it on the calendar. Nothing is emailed until you press Confirm booking." },
      ],
      finish: { label: "Start a booking", action: "new" },
    },
    {
      id: "follow", title: "Follow a booking", about: "See what happens next, and who has to act",
      steps: [
        { page: "Bookings", target: ".calm-board .desk-segments", title: "Pick what to see", text: "“Needs you” is the venue’s own list. “Waiting” means the band, a musician or the show itself comes next." },
        { page: "Bookings", target: ".board-row", title: "One row per booking", text: "The row says what happens next. A booking goes through four steps: Request, Contract, Show and Payment." },
        { page: "Bookings", target: ".board-panel, .board-row", title: "Open a booking", text: "The next step is always at the top, with the four steps above it. Press a musician to see their contract and payment. If someone has not signed or joined, you can copy their link there, or show the band a code to scan." },
      ],
    },
    {
      id: "contracts", title: "Send contracts", about: "The venue signs first, then the musicians",
      steps: [
        { page: "Contracts", target: ".contract-list, .page-tabs", title: "Contracts to sign", text: "A contract is ready when the band has added the show details and every musician has registered." },
        { page: "Contracts", target: ".contract-chosen, .contract-list", title: "Sign, then send", text: (wide ? "" : "Tap a contract to open it. ") + "Read it through and sign for the venue. Then tick who gets a contract and send. Each of them gets a link to sign." },
        { page: "Contracts", target: ".contract-signs, .contract-list", title: "Who has signed", text: "A musician who has not signed cannot be paid, so check this before the show." },
      ],
    },
    {
      id: "night", title: "Confirm who played", about: "What to do on the night",
      steps: wide ? [
        { page: "Running order", target: ".run-nights", title: "Choose the night", text: "Find it under Calendar, Running order. On a phone it is the first page, Today." },
        { page: "Running order", target: ".run-tonight, .run-acts", title: "Record attendance", text: "Once an act is on stage, open it and take the tick off anyone who did not play. Only musicians who played and signed are paid." },
        { page: "Reports", target: ".nights-report", title: "Bar sales", text: "Afterwards, open the night here and enter the bar sales. Together with tickets and fees they give the result." },
      ] : [
        { page: "Overview", target: ".night-acts, .night-stage", title: "Tonight’s acts", text: "Tap an act to open it. The one on stage opens by itself." },
        { page: "Overview", target: ".night-act[data-open] .night-body, .night-acts, .night-stage", title: "Who played?", text: "Take the tick off anyone who did not play, then press Confirm. Only musicians who played and signed are paid." },
        { page: "Overview", target: ".night-tickets, .night-acts, .night-stage", title: "Tickets sold", text: "When you have confirmed who played, a field for tickets sold appears under it. Fill it in the same evening." },
      ],
    },
    {
      id: "pay", title: "Pay the musicians", about: "Pay from the bank, then record it",
      steps: [
        { page: "Payments", target: ".pay-total, .control-desk-pagehead", title: "Ready to pay", text: "The total for everyone who has played and signed. Stagebook does not move money: pay by bank transfer as usual." },
        { page: "Payments", target: ".pay-act, .pay-list", title: "Get the payment details", text: "Press an act, then a musician, to see where the money goes, what it is for and the contract. Press a number to copy it into your bank. What you copied stays marked. If bank details are missing, press Send link and the musician adds them." },
        { page: "Payments", target: ".pay-list", title: "Record what you paid", text: "Back from the bank, tick the fees you paid, or tick all of them at once. That leaves out anyone without bank details. Then press Record and enter the date from the bank." },
        { page: "Payments", target: ".page-tabs", title: "Find it again", text: wide ? "Payment history holds every payment. Reports and Tax reporting are beside it." : "History holds every payment. Reports and Tax are beside it." },
      ],
    },
    {
      id: "dashboard", title: "Read the dashboard", about: "What sells, and which nights are free",
      steps: [
        { page: "Dashboard", target: ".insights-period", title: "Choose a period", text: "All numbers on the page follow it, and are compared with the same number of months before." },
        { page: "Dashboard", target: ".insights-found, .insights-months", title: "Worth knowing", text: "What stands out, most urgent first. Start with missing numbers, so the rest is right." },
        { page: "Dashboard", target: ".insights-months", title: "Month by month", text: "Each bar is one month. Press one to see what it brought in, and show its nights under it." },
        { page: "Dashboard", target: ".insights-ahead", title: "Next eight weeks", text: "Press a free day to start a booking on that date. The marked days are weekdays you usually play." },
      ],
    },
  ];
}

/** Every guide after one another, for someone who wants to see the whole system. */
export function fullTour(wide: boolean): Guide {
  const parts = guides(wide), steps = parts.flatMap(({ id, title, steps }) => steps.map((step) => ({ ...step, part: { id, title } })));
  return { id: "full", title: "Take the full tour", about: `All ${parts.length} guides below, ${steps.length} steps. Stop whenever you like.`, steps };
}

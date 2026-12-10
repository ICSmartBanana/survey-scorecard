/**
 * Hints / tutorial mode content. Each tour belongs to one screen and one audience; its steps point at
 * elements marked with data-tour="<target>". Steps whose element isn't on the page (e.g. the Approve
 * button for someone who can't approve, or the upload box on a survey without documents) are skipped,
 * so one tour serves every role. `quick` powers "Are you looking for…?" when someone seems stuck.
 */
export type Audience = "org" | "vendor" | "respondent";
export interface TourStep { target: string; title: string; body: string }
export interface QuickLink { label: string; target: string }
export interface Tour { id: string; audience: Audience; path: RegExp; title: string; steps: TourStep[]; quick: QuickLink[] }

export const TOURS: Tour[] = [
  {
    id: "org-dashboard", audience: "org", path: /^\/dashboard$/, title: "Your dashboard",
    steps: [
      { target: "dash-stats", title: "Everything at a glance", body: "How many suppliers you rate, how many answered, and what's waiting." },
      { target: "nav-campaigns", title: "Send a survey", body: "Go here to send a questionnaire to suppliers — once, or every month / quarter / year." },
      { target: "nav-reviews", title: "Answers waiting for you", body: "When a supplier submits, it lands here. Open it to check, approve or send it back." },
      { target: "nav-vendors", title: "Your suppliers", body: "Add suppliers one by one or import a whole list, and see each one's rating." },
      { target: "me-settings", title: "Hints like this one", body: "You can switch these hints off (or back on) any time in My settings." },
    ],
    quick: [
      { label: "Send a survey to suppliers", target: "nav-campaigns" },
      { label: "Check submitted answers", target: "nav-reviews" },
      { label: "Add a supplier", target: "nav-vendors" },
      { label: "Turn hints off", target: "me-settings" },
    ],
  },
  {
    id: "org-vendors", audience: "org", path: /^\/vendors$/, title: "Suppliers",
    steps: [
      { target: "vendors-add", title: "Add a supplier", body: "Type a name and the contact's email. They get a link — no account needed to answer." },
      { target: "vendors-import", title: "Many at once", body: "Paste or upload a CSV to add a whole list in one go." },
      { target: "vendors-table", title: "Ratings and history", body: "Click a supplier to see their scores over time and every past answer." },
    ],
    quick: [
      { label: "Add one supplier", target: "vendors-add" },
      { label: "Import a list", target: "vendors-import" },
      { label: "See a supplier's history", target: "vendors-table" },
    ],
  },
  {
    id: "org-campaigns", audience: "org", path: /^\/campaigns$/, title: "Surveys & schedules",
    steps: [
      { target: "campaigns-new", title: "Start here", body: "Pick a questionnaire, pick suppliers, choose how often. We send it and chase late replies." },
      { target: "campaigns-list", title: "Running surveys", body: "Click one to see who answered, who's late, and the results." },
    ],
    quick: [
      { label: "Send a new survey", target: "campaigns-new" },
      { label: "See who has answered", target: "campaigns-list" },
    ],
  },
  {
    id: "org-reviews", audience: "org", path: /^\/reviews$/, title: "Review queue",
    steps: [
      { target: "reviews-list", title: "Waiting for a decision", body: "Each row is one supplier's answers. Click a row to open it, check it and approve." },
    ],
    quick: [{ label: "Open the next submission", target: "reviews-list" }],
  },
  {
    id: "org-review", audience: "org", path: /^\/reviews\/[^/]+$/, title: "Checking a submission",
    steps: [
      { target: "review-actions", title: "Approve or send back", body: "Happy? Approve & score. Something off? Write a note and Request changes — the supplier is emailed." },
      { target: "review-answers", title: "Check the answers", body: "The coloured tag says where each answer came from: the supplier, an AI read of their document, or a connected system. Hover it to see the proof." },
      { target: "review-evidence", title: "Documents and what we read", body: "Every uploaded file, with each value the AI pulled out and anything else it found. Accept or reject each file." },
      { target: "review-crosschecks", title: "Does it add up?", body: "Supplier figures compared with your own systems. Red means they disagree." },
      { target: "review-score", title: "The rating", body: "Calculated when you approve, using your rating framework." },
      { target: "review-history", title: "History", body: "Every change to every answer — who, when, and the old value." },
    ],
    quick: [
      { label: "Approve this", target: "review-actions" },
      { label: "Request changes", target: "review-actions" },
      { label: "See the documents", target: "review-evidence" },
      { label: "See what changed", target: "review-history" },
    ],
  },
  {
    id: "org-templates", audience: "org", path: /^\/templates$/, title: "Templates",
    steps: [
      { target: "templates-new", title: "Make a questionnaire", body: "Start blank, from the gallery, from a Word/Excel file, or describe it and let AI draft it." },
      { target: "templates-list", title: "Your questionnaires", body: "Click one to edit questions, sections and what the AI should read from documents." },
    ],
    quick: [
      { label: "Create a questionnaire", target: "templates-new" },
      { label: "Edit an existing one", target: "templates-list" },
    ],
  },
  {
    id: "org-account", audience: "org", path: /^\/account$/, title: "My settings",
    steps: [{ target: "account-hints", title: "Hints", body: "Switch the walk-throughs and nudges off here once you know your way around." }],
    quick: [{ label: "Turn hints off", target: "account-hints" }],
  },
  {
    id: "vendor-portal", audience: "vendor", path: /^\/portal$/, title: "Your supplier portal",
    steps: [
      { target: "portal-todo", title: "Your to-do list", body: "Everything you've been asked to fill in. That's the only thing you have to do here." },
      { target: "portal-open", title: "Start here", body: "Click to open the survey. Upload your documents first — we fill in most answers for you." },
      { target: "portal-systems", title: "Even faster", body: "Connect your ERP or other systems once and answers fill themselves." },
      { target: "portal-history", title: "Past answers", body: "Everything you've sent before, and the rating you got." },
      { target: "portal-team", title: "Bring in colleagues", body: "Invite the person who has the numbers." },
      { target: "me-settings", title: "Hints", body: "Turn these tips off any time in My settings." },
    ],
    quick: [
      { label: "Fill in my survey", target: "portal-open" },
      { label: "See what I sent before", target: "portal-history" },
      { label: "Invite a colleague", target: "portal-team" },
      { label: "Turn hints off", target: "me-settings" },
    ],
  },
  {
    id: "vendor-account", audience: "vendor", path: /^\/portal\/account$/, title: "My settings",
    steps: [{ target: "account-hints", title: "Hints", body: "Switch the tips off here once you know your way around." }],
    quick: [{ label: "Turn hints off", target: "account-hints" }],
  },
  {
    id: "survey", audience: "respondent", path: /^\/s\/[^/]+$/, title: "Filling in the survey",
    steps: [
      { target: "survey-upload", title: "1. Upload your documents", body: "Drop your bills, certificates or spreadsheets here. We read them and fill in the answers for you." },
      { target: "survey-extracted", title: "What we read", body: "Every value we found in your files, including extras. Check it looks right." },
      { target: "survey-systems", title: "Or pull from your systems", body: "One click fills answers from your connected systems." },
      { target: "survey-card", title: "2. One question at a time", body: "Check each answer — anything we filled is marked ✦. Change it if it's wrong." },
      { target: "survey-next", title: "Next", body: "Move on with Next. Skip anything you don't know yet; you can come back." },
      { target: "survey-view-toggle", title: "Prefer one long page?", body: "Switch between one-at-a-time and the full form whenever you like." },
      { target: "survey-save", title: "Nothing gets lost", body: "Every change saves automatically. Close the page and come back later." },
      { target: "survey-submit", title: "3. Submit", body: "When you're done, review everything on one screen and press Submit." },
    ],
    quick: [
      { label: "Upload a document", target: "survey-upload" },
      { label: "See what was read from my files", target: "survey-extracted" },
      { label: "Go to the next question", target: "survey-next" },
      { label: "Show the whole form", target: "survey-view-toggle" },
      { label: "Submit", target: "survey-submit" },
    ],
  },
];

export function tourFor(audience: Audience, pathname: string): Tour | undefined {
  return TOURS.find((t) => t.audience === audience && t.path.test(pathname));
}

import { defineConfig, devices } from "@playwright/test";

const port = 3200;
const origin = `http://localhost:${port}`;
// Machines that cannot download Playwright's browsers can point this at an installed Chrome.
const executablePath = process.env.PLAYWRIGHT_CHROME_PATH;

/** Browser tests on the in-memory demo workspace. See docs/browser-tests.md. */
export default defineConfig({
  testDir: "e2e",
  timeout: 120_000,
  expect: { timeout: 15_000 },
  // Every test shares one demo workspace, so they run one at a time and each uses its own act name.
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["github"], ["html", { open: "never" }]] : [["list"]],
  use: {
    baseURL: origin,
    actionTimeout: 20_000,
    navigationTimeout: 30_000,
    locale: "en-GB",
    timezoneId: "Europe/Copenhagen",
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
  projects: [
    { name: "computer", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 }, launchOptions: { executablePath } } },
    // WebKit is the engine behind Safari. With an installed Chrome the phone size is tested, but not Safari's behaviour.
    { name: "phone", use: { ...devices["iPhone 15"], ...(executablePath && { browserName: "chromium" as const, launchOptions: { executablePath } }) } },
  ],
  webServer: {
    command: `npx next start -p ${port}`,
    url: origin + "/api/session",
    reuseExistingServer: false,
    timeout: 60_000,
    env: {
      STAGEBOOK_DEMO: "1", VERCEL_ENV: "preview",
      // Empty on purpose: a value left in the shell must never connect the tests to a real workspace.
      STAGEBOOK_STORAGE: "", STAGEBOOK_WORKSPACE_DATABASE_URL: "", GOOGLE_SCRIPT_URL: "", GOOGLE_SCRIPT_SECRET: "",
      GOOGLE_SPREADSHEET_ID: "", BLOB_READ_WRITE_TOKEN: "", STAGEBOOK_MAIL_PROVIDER: "",
    },
  },
});

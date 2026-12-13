# Legacy Google Sheets setup

Stagebook now runs on Neon PostgreSQL with the `/control` site. These steps apply only to the retired Google Sheets mode, which production refuses unless `STAGEBOOK_ALLOW_GOOGLE=1`.

## Connect a Google Sheet

1. Create a dedicated, private workbook and open **Extensions → Apps Script**.
2. Paste [Code.gs](public/Code.gs). In **Services**, add **Google Sheets API**.
3. Run **initialize** and authorize it. In **Project Settings → Script properties**, copy the value of **API_SECRET**.
4. Deploy a **Web app** that runs as the owner and accepts requests from **Anyone**. The endpoint verifies a server signature on every request. Copy the **/exec** URL.
5. In the Vercel project, set **GOOGLE_SCRIPT_URL**, **GOOGLE_SCRIPT_SECRET** and **GOOGLE_SPREADSHEET_ID** for Production. Redeploy. **AUTH_SECRET** and **SETUP_TOKEN** must also contain distinct random secrets of at least 32 characters.
6. Open the app and create your administrator login with the setup token. Enter your own information under **Venue**. For a separate deployment, set `STAGEBOOK_APP_ORIGIN` to the same HTTPS origin in Vercel and Apps Script before creating bookings.

Keep both workbooks and the script editor restricted. After the payout migration, the owner-only payout workbook holds CPR and payment details. The hidden state tab in the main workbook holds opaque payout references. Edit records through the app because saves regenerate the workbook tabs. Before collecting CPR, confirm the venue’s need and applicable processing requirements.

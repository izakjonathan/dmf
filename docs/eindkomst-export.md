# Stagebook eIndkomst upload file

This exporter covers only the specific workflow for **ordinary AM-liable B-income for a verified Danish-resident individual identified by CPR**, type 05 / field 36. It does not decide tax treatment or submit anything. The user must confirm the reporting SE numbers, identity, work period, actual payment, classification, and prior filing status. Refunds, corrections, payroll, recipients requiring foreign identity fields, and CVR recipients aren't supported by this exporter. The separate accounting CSV is not accepted by TastSelv as an upload.

## Source and file format

- [Skattestyrelsen: Excel and CSV format](https://info.skat.dk/data.aspx?oid=2286767), verified against the linked official [løn-indberetningsskabelon](https://info.skat.dk/getfile.aspx?id=159106&type=xlsx). The required field IDs are the header. Semicolon-separated, CRLF, ASCII-only bytes (a subset of ISO-8859-1), no BOM or blank row. File-level fields appear once, the obligation number once for the single payer, and the 5000 fields once for each reporting group. Recipient detail rows carry the CPR and B0036.
- [Skattestyrelsen: B-indkomst manual reporting](https://skat.dk/erhverv/ansatte-og-loen/indberet-loen-eindkomst/letloen/saadan-indberetter-du-i-letloen) specifies income type 05, the actual amount in field 36, and work start, work end and disposition dates. Amounts are not inferred from tariffs.
- [Record 5000](https://info.skat.dk/data.aspx?oid=1745565) defines work dates, disposition date, remuneration timing and the unique reporting group ID. Multiple payment periods retain their original dates; yearly selection does not imply annual filing is on time.
- The company should begin with a small file marked Test (T), check the receipt, then prepare a production (P) file once validated. A local test checks the documented byte structure, not whether Skat accepts a specific company's file.

## Review and file from Control

1. Open Control → Tax reporting. Review each positive payment against bank or cash records and the prior filings. Choose the verified tax treatment. For Danish AM-liable B-income, confirm the eight-digit pligt-SE number and actual work start and end dates. Use **Already filed outside Stagebook** to record an existing receipt and exclude those payments from new batches.
2. Select reviewed payments from one payer, venue and payment month. Test is the default. Use **Production (P)** after the test is accepted. Verify the recipient CPR and all file details. Stagebook can use the CPR already stored in the encrypted payout record. An entered CPR is used only for that download. Neither raw CPR nor the prepared file is copied into the filing history.
3. Upload the downloaded CSV in TastSelv Erhverv and record the receipt outcome, date and reference in Control. A production file reserves its payments before download. Downloading again reproduces the same bytes if the input data still matches. If the file never reached TastSelv, its unused preparation can be withdrawn after staff confirm it was never uploaded.
4. An accepted or partially accepted receipt keeps the original payments out of new files. A fully rejected receipt releases the payments after staff confirm the entire file was rejected. Check corrections and partial submissions in TastSelv using the original file and receipt.

Voided, duplicate and explicitly tagged test or refund records are excluded. The official batch ID identifies the saved production attempt. Keep the downloaded file and authority receipt in protected storage. Stagebook records the receipt details entered by staff. TastSelv remains the source of submission and acceptance.

Legacy workspaces using the Google Sheet adapter still use the local file form. CPR entered in that form stays in the browser until written to the downloaded file.

# Stagebook eIndkomst upload file

This exporter covers only the specific workflow for **ordinary AM-liable B-income for a verified Danish-resident individual identified by CPR**, type 05 / field 36. It does not decide tax treatment or submit anything. The user must confirm the reporting SE numbers, identity, work period, actual payment, classification, and prior filing status. Refunds, corrections, payroll, recipients requiring foreign identity fields, and CVR recipients aren't supported by this exporter. The separate accounting CSV is not accepted by TastSelv as an upload.

## Source and file format

- [Skattestyrelsen: Excel and CSV format](https://info.skat.dk/data.aspx?oid=2286767), verified against the linked official [løn-indberetningsskabelon](https://info.skat.dk/getfile.aspx?id=159106&type=xlsx). The required field IDs are the header. Semicolon-separated, CRLF, ASCII-only bytes (a subset of ISO-8859-1), no BOM or blank row. File-level fields appear once, the obligation number once for the single payer, and the 5000 fields once for each reporting group. Recipient detail rows carry the CPR and B0036.
- [Skattestyrelsen: B-indkomst manual reporting](https://skat.dk/erhverv/ansatte-og-loen/indberet-loen-eindkomst/letloen/saadan-indberetter-du-i-letloen) specifies income type 05, the actual amount in field 36, and work start, work end and disposition dates. Amounts are not inferred from tariffs.
- [Record 5000](https://info.skat.dk/data.aspx?oid=1745565) defines work dates, disposition date, remuneration timing and the unique reporting group ID. Multiple payment periods retain their original dates; yearly selection does not imply annual filing is on time.
- The company should begin with a small file marked Test (T), check the receipt, then prepare a production (P) file once validated. A local test checks the documented byte structure, not whether Skat accepts a specific company's file.

## Safety and reconciliation

Only explicit positive payments from the existing review report can be selected. Voided, duplicate and explicitly tagged test records aren't candidates. CPR is entered locally, never sent to Stagebook, never added to its storage, and cleared by closing the form or changing its scope. It appears in the downloaded file and must be treated as confidential.

A group ID is stable when the same payment records are downloaded again for the same payer, mode and dates. A separate set of payments for those dates gets a different ID. Stagebook cannot see official filing receipts or determine what was filed. Include only unreported payments. Check the original file and its TastSelv receipt before re-exporting any records prepared with an earlier version of Stagebook, because their IDs may differ. Use TastSelv with payroll to correct filed records or handle partially accepted submissions.

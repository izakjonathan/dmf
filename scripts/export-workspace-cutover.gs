/**
 * Add this file to the existing bound Stagebook Apps Script project.
 * Run as workbook owner after the source has been reconciled and writes paused.
 * Set STAGEBOOK_MIGRATION_ARCHIVE_IDS to the comma-separated IDs of the
 * reporting workbook and any additional original filing templates.
 */
function exportStagebookCutoverSnapshot() {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const props = PropertiesService.getScriptProperties();
    const spreadsheetId = props.getProperty("SPREADSHEET_ID");
    const book = SpreadsheetApp.openById(spreadsheetId);
    const owner = book.getOwner()?.getEmail();
    if (!owner || owner !== Session.getEffectiveUser().getEmail())
      throw Error("Run the export as the booking workbook owner.");
    const workspace = readStoredState(book);
    if (!workspace?.auth || !Number.isSafeInteger(workspace.revision))
      throw Error("No complete Stagebook state is available.");
    const archiveIds = (props.getProperty("STAGEBOOK_MIGRATION_ARCHIVE_IDS") || "")
      .split(",").map(value => value.trim()).filter(Boolean);
    if (!archiveIds.length || archiveIds.some(value => !/^[\w-]+$/.test(value)))
      throw Error("Identify the associated reporting workbook and original templates before exporting.");

    const payoutRecords = sensitiveRows(sensitiveStorage(props, false)).map(([reference, musicianId, payload]) => ({
      reference: String(reference), musicianId: String(musicianId), details: sensitiveData(JSON.parse(payload)),
    }));
    const audit = book.getSheetByName("AuditLog");
    const auditRows = audit ? audit.getDataRange().getValues() : [];
    const templates = [];
    for (const id of new Set([spreadsheetId, ...archiveIds])) {
      const file = DriveApp.getFileById(id);
      let bytes;
      const isSpreadsheet = file.getMimeType() === MimeType.GOOGLE_SHEETS;
      if (isSpreadsheet) {
        const response = UrlFetchApp.fetch(
          "https://www.googleapis.com/drive/v3/files/" + encodeURIComponent(id) +
          "/export?mimeType=" + encodeURIComponent(MimeType.MICROSOFT_EXCEL),
          { headers: { Authorization: "Bearer " + ScriptApp.getOAuthToken() }, muteHttpExceptions: true, followRedirects: false },
        );
        if (response.getResponseCode() !== 200) throw Error("Could not archive one of the source workbooks.");
        bytes = response.getContent();
      } else {
        bytes = file.getBlob().getBytes();
      }
      templates.push({
        filename: file.getName() + (isSpreadsheet ? ".xlsx" : ""),
        bytesBase64: Utilities.base64Encode(bytes),
      });
    }
    const source = { workspace, payoutRecords, archive: { auditRows, reportTemplates: templates } };
    DriveApp.createFile(Utilities.newBlob(JSON.stringify(source), "application/json",
      "Stagebook private migration snapshot " + new Date().toISOString().slice(0, 10) + ".json"));
    console.info("The migration snapshot was saved to the owner's My Drive.");
  } finally {
    lock.releaseLock();
  }
}

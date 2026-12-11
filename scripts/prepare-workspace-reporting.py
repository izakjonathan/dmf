"""Extract the reporting ledger from a protected Stagebook cutover snapshot."""

import base64
import hashlib
import io
import json
import math
import sys
from datetime import date, datetime, time
from pathlib import Path

from openpyxl import load_workbook

HONORARIA = (
    "Kontrakt-ID", "Spilledato", "Spillested", "Bandnavn", "Musikernavn", "CPR/CVR", "ID-type",
    "Honorar", "Betalingstype", "Udbetalingsdato", "Indberetningsstatus", "Indberetningsdato",
    "Kontrolstatus", "Honorarklip godkendt", "Kilde", "Bemærkninger", "Udbetalende CVR",
    "Indkomstperiode fra", "Indkomstperiode til", "Bilagsnummer", "Fakturanummer", "Moms",
    "Betalingsreference", "Køn (selvoplyst)", "Betalt beløb", "Betalingsmodtager", "Betalings-ID",
    "Betalingsmetode (aftalt)", "Billetpris (koncert)", "Entréindtægt (koncert)",
    "Antal musikere (koncert)", "Afholdt (koncert)", "Anvendte klip (koncert)", "Sagsnummer",
    "SE-nr. til eIndkomst", "Indkomsttype", "Indkomstfelt", "Indberetningskvittering",
    "Bogføringskonto", "Fakturadato", "SKAT eksportstatus", "KK kontrolstatus",
    "Revisor kontrolstatus", "Tarif opfyldt (musiker)", "Kontraktadresse", "Programreference",
)
CONCERTS = (
    "Kontrakt-ID", "Spilledato", "Spillested", "Adresse", "Bandnavn", "Antal musikere",
    "Get-in", "Lydprøve", "Spillestart", "Spilleslut", "Antal set", "Kontrakthonorar",
    "Billetpris", "Entréindtægt", "Publikum", "Afholdt", "Honorarklip godkendt", "Genre",
    "Kilde", "Bemærkninger", "Registreret honorar", "Difference", "Programreference",
)


def cell(value):
    if isinstance(value, datetime) and value.time() == time.min:
        return value.date().isoformat()
    if isinstance(value, (date, time)):
        return value.isoformat()
    if value is None or isinstance(value, (str, bool, int)):
        return value
    if isinstance(value, float) and math.isfinite(value):
        return value
    raise ValueError("Unsupported workbook value")


def ledger(sheet, headers, blank_id_header=False):
    rows = sheet.values
    first = next(rows)
    actual = tuple(str(value or "").strip() for value in first)
    if blank_id_header and actual[0] == "":
        actual = ("Kontrakt-ID", *actual[1:])
    if actual[:len(headers)] != headers:
        raise ValueError("Unexpected source headings")
    records = []
    for row in rows:
        key = cell(row[0])
        if key is None or (isinstance(key, str) and not key.strip()):
            continue
        if not isinstance(key, (str, int, float)) or isinstance(key, bool):
            raise ValueError("Unexpected source contract ID")
        records.append(dict(zip(headers, map(cell, row), strict=False)))
    return records


def extract(snapshot):
    candidates = []
    for template in snapshot["archive"]["reportTemplates"]:
        binary = base64.b64decode(template["bytesBase64"], validate=True)
        book = load_workbook(io.BytesIO(binary), read_only=True, data_only=True)
        try:
            if not {"Honorarer", "Kontrakter", "Honorarklip", "Indstillinger"} <= set(book.sheetnames):
                continue
            settings = dict(book["Indstillinger"].iter_rows(max_col=2, values_only=True))
            if book["Honorarklip"]["A2"].value != "Bevilgede klip":
                raise ValueError("Unexpected grant settings")
            year = cell(settings["Rapporteringsår"])
            if isinstance(year, (int, float)) and int(year) == year:
                year = str(int(year))
            awarded = cell(book["Honorarklip"]["B2"].value)
            if isinstance(awarded, str) and not awarded.strip():
                awarded = None
            candidates.append({
                "version": 1,
                "sourceSha256": hashlib.sha256(binary).hexdigest(),
                "reportYear": year,
                "awardedClips": awarded,
                "honoraria": ledger(book["Honorarer"], HONORARIA),
                "concerts": ledger(book["Kontrakter"], CONCERTS, blank_id_header=True),
            })
        finally:
            book.close()
    if len(candidates) != 1:
        raise ValueError("Expected exactly one reporting workbook")
    return candidates[0]


def main(source, output):
    with Path(source).open(encoding="utf-8") as file:
        archive = extract(json.load(file))
    data = json.dumps(archive, ensure_ascii=False, allow_nan=False)
    with Path(output).open("x", encoding="utf-8") as file:
        file.write(data)


if __name__ == "__main__":
    import os
    os.umask(0o077)
    try:
        main(*sys.argv[1:])
    except Exception:
        sys.exit("Reporting extraction stopped. Check the protected snapshot, workbook headings, and unused output path.")
    print("Prepared the protected reporting ledger.")

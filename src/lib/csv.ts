/** CSV upload: one row per lead, columns named as in public/import-template.csv. */

/** Parses CSV text (quoted fields, doubled quotes, CRLF) into rows of cells. */
export function parseCsv(input: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const src = input.replace(/^﻿/, "");
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(cell);
      cell = "";
      if (row.some((c) => c.trim() !== "")) rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c.trim() !== "")) rows.push(row);
  return rows;
}

export const CSV_COLUMNS = [
  "company", "website", "segment", "company_phone", "address", "city", "state",
  "contact_name", "contact_role", "contact_email", "contact_phone",
  "event", "start_date", "end_date", "venue", "event_city", "event_state", "attendance",
  "application_url", "application_deadline", "vendor_fee", "source_url", "notes",
] as const;

/** Turns parsed CSV rows into import records. The first row must be the header. */
export function csvToRecords(rows: string[][]): { records: Record<string, unknown>[]; unknownColumns: string[] } {
  const header = (rows[0] ?? []).map((h) => h.trim().toLowerCase().replace(/\s+/g, "_"));
  const known = new Set<string>(CSV_COLUMNS);
  const unknownColumns = header.filter((h) => h && !known.has(h));
  const records = rows.slice(1).map((cells) => {
    const get = (name: string) => {
      const i = header.indexOf(name);
      return i === -1 ? "" : (cells[i] ?? "").trim();
    };
    const record: Record<string, unknown> = { source_url: get("source_url") };
    if (get("company")) {
      record.company = {
        name: get("company"), website: get("website"), segment: get("segment"), phone: get("company_phone"),
        address: get("address"), city: get("city"), state: get("state"),
      };
    }
    if (get("contact_name") || get("contact_email") || get("contact_phone")) {
      record.contacts = [{ name: get("contact_name"), role: get("contact_role"), email: get("contact_email"), phone: get("contact_phone") }];
    }
    if (get("event")) {
      record.event = {
        name: get("event"), start_date: get("start_date"), end_date: get("end_date"), venue: get("venue"),
        city: get("event_city") || get("city"), state: get("event_state") || get("state"), attendance: get("attendance"),
      };
    }
    record.opportunity = {
      segment: get("segment"), application_url: get("application_url"), application_deadline: get("application_deadline"),
      vendor_fee: get("vendor_fee"), notes: get("notes"),
    };
    return record;
  });
  return { records, unknownColumns };
}

// Minimal RFC-4180-ish CSV parser (quotes, escaped quotes, CRLF). No deps.

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  const src = text.replace(/^﻿/, "");
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (inQuotes) {
      if (c === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += c;
      }
    } else if (c === '"') {
      inQuotes = true;
    } else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(field);
      field = "";
      if (row.length > 1 || row[0] !== "") rows.push(row);
      row = [];
    } else {
      field += c;
    }
  }
  row.push(field);
  if (row.length > 1 || row[0] !== "") rows.push(row);
  return rows;
}

export interface CsvBusiness {
  name: string;
  category: string;
  district: string;
  address: string;
  phone: string;
  email: string;
  websiteUrl: string;
  // Optional pre-scraped signal hints -- imported as UNVERIFIED, must be
  // verified live (or manually confirmed) before they can score.
  signalHints: Record<string, string>;
}

const COLUMN_ALIASES: Record<string, string> = {
  business: "name",
  business_name: "name",
  name: "name",
  category: "category",
  district: "district",
  address: "address",
  phone: "phone",
  email: "email",
  website: "websiteUrl",
  website_url: "websiteUrl",
  url: "websiteUrl",
};

const SIGNAL_COLUMNS = new Set([
  "rating",
  "review_count",
  "unanswered_review_count",
  "reviews_recent_negative_flag",
  "has_active_ads",
  "pagespeed_mobile_score",
]);

export function csvToBusinesses(text: string): { businesses: CsvBusiness[]; errors: string[] } {
  const rows = parseCsv(text);
  const errors: string[] = [];
  if (rows.length < 2) return { businesses: [], errors: ["CSV needs a header row plus at least one data row"] };
  const header = rows[0]!.map((h) => h.trim().toLowerCase().replace(/\s+/g, "_"));
  const businesses: CsvBusiness[] = [];
  for (let r = 1; r < rows.length; r++) {
    const cells = rows[r]!;
    const b: CsvBusiness = {
      name: "",
      category: "",
      district: "",
      address: "",
      phone: "",
      email: "",
      websiteUrl: "",
      signalHints: {},
    };
    header.forEach((col, i) => {
      const raw = (cells[i] ?? "").trim();
      if (!raw) return;
      const mapped = COLUMN_ALIASES[col];
      if (mapped) {
        // Prefer 'business' over person 'name' when both exist:
        if (mapped === "name" && b.name && col === "name") return;
        (b as unknown as Record<string, string>)[mapped] = raw;
      } else if (SIGNAL_COLUMNS.has(col)) {
        b.signalHints[col] = raw;
      }
    });
    if (["none", "none found", "n/a", "-"].includes(b.websiteUrl.toLowerCase())) b.websiteUrl = "";
    if (!b.name) {
      errors.push(`row ${r + 1}: no business name, skipped`);
      continue;
    }
    businesses.push(b);
  }
  return { businesses, errors };
}

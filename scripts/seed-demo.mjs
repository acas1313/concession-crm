/**
 * Fills the LOCAL dev copy with made-up leads so the screens have something to
 * show. Every name here is invented. It only ever talks to localhost, through
 * the same /api/import door the scraper uses, so it doubles as a test of that.
 *
 *   npm run dev          (in one terminal)
 *   npm run seed:demo    (in another)
 */
import { readFileSync } from "node:fs";

const env = Object.fromEntries(
  readFileSync(new URL("../.env", import.meta.url), "utf8")
    .split(/\r?\n/)
    .filter((line) => line && !line.startsWith("#") && line.includes("="))
    .map((line) => [line.slice(0, line.indexOf("=")).trim(), line.slice(line.indexOf("=") + 1).trim()]),
);
const base = process.env.CRM_URL ?? "http://localhost:4330";
if (!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(base)) throw new Error("seed-demo only runs against localhost");

const day = (offset) => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return d.toISOString().slice(0, 10);
};

const records = [
  {
    source_id: "demo-1",
    source_url: "https://example.com/demo/harvest-lights",
    company: { name: "Pine Hollow Farm (demo)", website: "pinehollowfarm.example", segment: "farm", phone: "(732) 555-0142", city: "Hillsborough", state: "NJ", lat: 40.4776, lng: -74.6268 },
    contacts: [{ name: "Dana Whitlock", role: "Events manager", email: "dana@pinehollowfarm.example", phone: "(732) 555-0143" }],
    event: { name: "Harvest Lights Weekend", start_date: day(24), end_date: day(26), venue: "Pine Hollow Farm", city: "Hillsborough", state: "NJ", lat: 40.4776, lng: -74.6268, attendance: 4000 },
    opportunity: { application_url: "https://example.com/demo/harvest-lights/vendors", application_deadline: day(6), vendor_fee: 350 },
  },
  {
    source_id: "demo-2",
    source_url: "https://example.com/demo/basswood",
    company: { name: "Low Tide Presents (demo)", website: "lowtidepresents.example", segment: "promoter", city: "Asbury Park", state: "NJ", lat: 40.2204, lng: -74.0121 },
    contacts: [{ name: "Marcus Bell", role: "Promoter", email: "marcus@lowtidepresents.example" }],
    event: { name: "Basswood Open Air", start_date: day(52), end_date: day(53), venue: "Boardwalk Lot C", city: "Asbury Park", state: "NJ", lat: 40.2204, lng: -74.0121, attendance: 6500 },
    opportunity: { application_url: "https://example.com/demo/basswood/vendors", application_deadline: day(11) },
  },
  {
    source_id: "demo-3",
    source_url: "https://example.com/demo/copper-kettle",
    company: { name: "Copper Kettle Brewing (demo)", website: "copperkettlebrewing.example", segment: "brewery", phone: "(908) 555-0177", city: "Somerville", state: "NJ", lat: 40.5743, lng: -74.6099 },
    contacts: [{ name: "Priya Raman", role: "Taproom manager", email: "priya@copperkettlebrewing.example", phone: "(908) 555-0178" }],
  },
  {
    source_id: "demo-4",
    source_url: "https://example.com/demo/riverfront",
    company: { name: "Borough of Riverton Recreation (demo)", segment: "municipal", city: "Riverton", state: "NJ" },
    event: { name: "Riverfront Summer Kickoff", start_date: day(24), venue: "Memorial Park", city: "Riverton", state: "NJ" },
    opportunity: { notes: "Street fair. Vendor list from last year shows two pizza vendors." },
  },
  {
    source_id: "demo-5",
    source_url: "https://example.com/demo/northwoods",
    company: { name: "Northwoods Gathering LLC (demo)", website: "northwoodsgathering.example", segment: "festival", city: "Rothbury", state: "MI", lat: 43.5064, lng: -86.3487 },
    event: { name: "Northwoods Gathering", start_date: day(190), end_date: day(193), city: "Rothbury", state: "MI", lat: 43.5064, lng: -86.3487, attendance: 40000 },
    opportunity: { application_url: "https://example.com/demo/northwoods/vendors" },
  },
  {
    source_id: "demo-6",
    source_url: "https://example.com/demo/static-room",
    company: { name: "Static Room (demo)", website: "staticroom.example", segment: "venue", city: "Brooklyn", state: "NY", lat: 40.7081, lng: -73.9571 },
    contacts: [{ name: "Jo Alvarez", role: "General manager", email: "jo@staticroom.example" }],
  },
  // A repeat of the first record with one new fact: it should match, not duplicate.
  {
    source_id: "demo-1",
    company: { name: "Pine Hollow Farm", website: "https://www.pinehollowfarm.example/visit", address: "12 Orchard Lane" },
    event: { name: "Harvest Lights Weekend", start_date: day(24) },
  },
  // Unusable on purpose: shows up as a skipped record in Settings > Import.
  { source_url: "https://example.com/demo/empty", contacts: [{ email: "nobody@example.com" }] },
];

const response = await fetch(`${base}/api/import`, {
  method: "POST",
  headers: { "Content-Type": "application/json", Authorization: `Bearer ${env.IMPORT_TOKEN}` },
  body: JSON.stringify({ source: "demo", records }),
});
console.log(response.status, JSON.stringify(await response.json(), null, 2));

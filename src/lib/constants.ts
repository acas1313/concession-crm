/** The fixed vocabularies of the CRM. Labels are what owners see; ids are what's stored. */

export const STAGES = [
  { id: "new", label: "New", hint: "Found, not looked at yet" },
  { id: "qualified", label: "Qualified", hint: "Checked and worth pursuing" },
  { id: "contacted", label: "Contacted", hint: "First message sent" },
  { id: "replied", label: "Replied", hint: "They answered, your move" },
  { id: "applied", label: "Applied", hint: "Application or proposal submitted" },
  { id: "negotiating", label: "Negotiating", hint: "Terms being worked out" },
  { id: "booked", label: "Booked", hint: "Confirmed" },
  { id: "done", label: "Completed", hint: "Event worked" },
  { id: "lost", label: "Lost", hint: "Declined or dropped" },
] as const;
export type StageId = (typeof STAGES)[number]["id"];
export const STAGE_IDS = STAGES.map((s) => s.id) as readonly string[];
/** Stages shown as columns on the Pipeline board. Completed and Lost are behind a filter. */
export const OPEN_STAGES = STAGES.filter((s) => s.id !== "done" && s.id !== "lost");
export const CLOSED_STAGES = STAGES.filter((s) => s.id === "done" || s.id === "lost");
export const stageLabel = (id: string | null | undefined) => STAGES.find((s) => s.id === id)?.label ?? "New";

export const SEGMENTS = [
  { id: "festival", label: "Festival" },
  { id: "venue", label: "Venue or nightclub" },
  { id: "promoter", label: "Promoter" },
  { id: "farm", label: "Farm or orchard" },
  { id: "brewery", label: "Brewery or winery" },
  { id: "restaurant", label: "Restaurant" },
  { id: "school", label: "School or college" },
  { id: "wedding", label: "Wedding" },
  { id: "corporate", label: "Corporate" },
  { id: "municipal", label: "Town event" },
  { id: "sports", label: "Sports" },
  { id: "private", label: "Private party" },
  { id: "other", label: "Other" },
] as const;
export const SEGMENT_IDS = SEGMENTS.map((s) => s.id) as readonly string[];
export const segmentLabel = (id: string | null | undefined) => SEGMENTS.find((s) => s.id === id)?.label ?? "Other";

export const TERRITORIES = [
  { id: "local", label: "Local" },
  { id: "regional", label: "Regional" },
  { id: "extended", label: "Extended" },
  { id: "florida", label: "Florida" },
  { id: "national", label: "National" },
] as const;
export const territoryLabel = (id: string | null | undefined) => TERRITORIES.find((t) => t.id === id)?.label ?? null;

/** The eight scoring criteria and their starting weights (percent, sum 100). Editable in Settings. */
export const CRITERIA = [
  { key: "acceptance", label: "Likelihood of acceptance", weight: 25 },
  { key: "profit", label: "Potential profit", weight: 25 },
  { key: "recurring", label: "Repeat business", weight: 15 },
  { key: "fit", label: "Fits the trailer", weight: 10 },
  { key: "demand", label: "Customer demand", weight: 10 },
  { key: "distance", label: "Easy to reach", weight: 5 },
  { key: "competition", label: "Little competition", weight: 5 },
  { key: "contact", label: "Reachable contact", weight: 5 },
] as const;
export type CriterionKey = (typeof CRITERIA)[number]["key"];

export const VERIFICATIONS = [
  { id: "verified", label: "Verified" },
  { id: "estimated", label: "Estimated" },
  { id: "unknown", label: "Not checked" },
] as const;
export const VERIFICATION_IDS = VERIFICATIONS.map((v) => v.id) as readonly string[];
export const verificationLabel = (id: string | null | undefined) => VERIFICATIONS.find((v) => v.id === id)?.label ?? "Not checked";

export const APPLICATION_STATUSES = [
  { id: "not_started", label: "Not started" },
  { id: "drafting", label: "Drafting" },
  { id: "submitted", label: "Submitted" },
  { id: "accepted", label: "Accepted" },
  { id: "declined", label: "Declined" },
] as const;
export const APPLICATION_STATUS_IDS = APPLICATION_STATUSES.map((s) => s.id) as readonly string[];
export const applicationStatusLabel = (id: string | null | undefined) => APPLICATION_STATUSES.find((s) => s.id === id)?.label ?? null;

export const CONFIDENCES = [
  { id: "low", label: "Low" },
  { id: "medium", label: "Medium" },
  { id: "high", label: "High" },
] as const;
export const CONFIDENCE_IDS = CONFIDENCES.map((c) => c.id) as readonly string[];

/** What an owner can log by hand on a lead's timeline. */
export const LOG_KINDS = [
  { id: "note", label: "Note" },
  { id: "call", label: "Call" },
  { id: "email_out", label: "Email sent" },
  { id: "email_in", label: "Reply received" },
] as const;
export const LOG_KIND_IDS = LOG_KINDS.map((k) => k.id) as readonly string[];
export const KIND_LABELS: Record<string, string> = {
  note: "Note",
  call: "Call",
  email_out: "Email sent",
  email_in: "Reply received",
  stage: "Stage",
  edit: "Edit",
  import: "Import",
  linkedin_note: "LinkedIn note",
};

/** Whether a contact approves food vendors. Worked out from the job title by fixed rules (src/lib/linkedin.ts). */
export const AUTHORITIES = [
  { id: "approver", label: "Approves vendors", short: "Approver" },
  { id: "influencer", label: "Influences bookings", short: "Influencer" },
  { id: "general", label: "General contact", short: "General" },
  { id: "unknown", label: "Not known", short: "Unknown" },
] as const;
export const AUTHORITY_IDS = AUTHORITIES.map((a) => a.id) as readonly string[];
export const authorityLabel = (id: string | null | undefined) => AUTHORITIES.find((a) => a.id === id)?.label ?? "Not known";

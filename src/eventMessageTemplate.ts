const DEFAULT_COMPANY_NAME = "Fidelitus";

/** The event fields a template can reference -- deliberately plain strings (not the stricter Event type), since a preview may render against an unsaved draft's form values, not just a persisted event. */
export interface EventMessageFields {
  name: string;
  category: string;
  eventDate: string;
  eventTime: string | null;
  location: string | null;
  organizer: string | null;
}

/** Placeholder values substitutable in a template's subject/body -- {{eventName}}, {{eventDate}}, etc. */
function placeholderValues(event: EventMessageFields): Record<string, string> {
  return {
    eventName: event.name,
    eventDate: event.eventDate,
    eventTime: event.eventTime ?? "",
    location: event.location ?? "",
    organizer: event.organizer ?? "",
    category: event.category,
    companyName: process.env.EVENT_COMPANY_NAME?.trim() || DEFAULT_COMPANY_NAME,
  };
}

/**
 * Substitutes {{placeholder}} tokens in `text` with real event values. An
 * unrecognized placeholder (e.g. a typo) is left untouched rather than
 * silently blanked, so the mistake stays visible instead of disappearing.
 */
export function substitutePlaceholders(text: string, event: EventMessageFields): string {
  const values = placeholderValues(event);
  return text.replace(/\{\{\s*(\w+)\s*\}\}/g, (match, key: string) => (key in values ? values[key]! : match));
}

export interface RenderedMessage {
  subject: string;
  body: string;
}

/** Renders a message template's subject/body against one event's real field values. */
export function renderEventMessage(template: { subject: string; body: string }, event: EventMessageFields): RenderedMessage {
  return {
    subject: substitutePlaceholders(template.subject, event),
    body: substitutePlaceholders(template.body, event),
  };
}

/** The full set of placeholder names available to a template, for the admin UI to show as a cheat-sheet. */
export const AVAILABLE_PLACEHOLDERS = ["eventName", "eventDate", "eventTime", "location", "organizer", "category", "companyName"] as const;

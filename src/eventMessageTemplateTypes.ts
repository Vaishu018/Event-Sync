export interface EventMessageTemplate {
  id: string;
  name: string;
  /** One of the event categories, or "General" to apply to any category. */
  category: string;
  /** May contain {{eventName}}, {{eventDate}}, {{eventTime}}, {{location}}, {{organizer}}, {{category}}, {{companyName}} placeholders. */
  subject: string;
  body: string;
  createdAt: string;
  updatedAt: string;
}

export interface NewEventMessageTemplateInput {
  name: string;
  category: string;
  subject: string;
  body: string;
}

export interface EventMessageTemplateUpdateInput {
  name?: string;
  category?: string;
  subject?: string;
  body?: string;
}

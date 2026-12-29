class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

async function request(path, options) {
  const res = await fetch(path, options);
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const body = await res.json();
      if (body?.error) message = body.error;
    } catch {
      // response wasn't JSON; keep the generic message
    }
    throw new ApiError(message, res.status);
  }
  if (res.status === 204) return null;
  return res.json();
}

export function login(username, password) {
  return request('/api/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
}

export function logout() {
  return request('/api/logout', { method: 'POST' });
}

export function getSession() {
  return request('/api/session');
}

export function getDashboardStats() {
  return request('/api/dashboard');
}

export function getBirthdayLists() {
  return request('/api/dashboard/birthdays');
}

export function listEmployees({ search, department, birthMonth, sortBy, sortDir } = {}) {
  const params = new URLSearchParams();
  if (search) params.set('search', search);
  if (department) params.set('department', department);
  if (birthMonth) params.set('birthMonth', String(birthMonth));
  if (sortBy) params.set('sortBy', sortBy);
  if (sortDir) params.set('sortDir', sortDir);
  const qs = params.toString();
  return request(`/api/employees${qs ? `?${qs}` : ''}`).then((body) => body.employees);
}

export function getEmployee(id) {
  return request(`/api/employees/${id}`);
}

export function createEmployee(formData) {
  return request('/api/employees', { method: 'POST', body: formData });
}

export function updateEmployee(id, formData) {
  return request(`/api/employees/${id}`, { method: 'PUT', body: formData });
}

export function deleteEmployee(id) {
  return request(`/api/employees/${id}`, { method: 'DELETE' });
}

export function importEmployees(file) {
  const formData = new FormData();
  formData.set('file', file);
  return request('/api/employees/import', { method: 'POST', body: formData });
}

export function listPosterTemplates() {
  return request('/api/poster-templates').then((body) => body.templates);
}

export function createPosterTemplate(name, file) {
  const formData = new FormData();
  formData.set('name', name);
  formData.set('image', file);
  return request('/api/poster-templates', { method: 'POST', body: formData });
}

export function setDefaultPosterTemplate(id) {
  return request(`/api/poster-templates/${id}/default`, { method: 'POST' });
}

export function deletePosterTemplate(id) {
  return request(`/api/poster-templates/${id}`, { method: 'DELETE' });
}

export function listEventMessageTemplates(category) {
  const qs = category ? `?category=${encodeURIComponent(category)}` : '';
  return request(`/api/event-message-templates${qs}`);
}

export function createEventMessageTemplate(input) {
  return request('/api/event-message-templates', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
}

export function updateEventMessageTemplate(id, input) {
  return request(`/api/event-message-templates/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
}

export function duplicateEventMessageTemplate(id) {
  return request(`/api/event-message-templates/${id}/duplicate`, { method: 'POST' });
}

export function deleteEventMessageTemplate(id) {
  return request(`/api/event-message-templates/${id}`, { method: 'DELETE' });
}

export function previewEventMessage(subject, body, event) {
  return request('/api/event-message-templates/preview', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ subject, body, event }),
  });
}

export function getDigest(date) {
  return request(`/digest/${encodeURIComponent(date)}`).then((body) => body.entries);
}

function digestAction(date, employeeId, action, actor) {
  return request(`/digest/${encodeURIComponent(date)}/${encodeURIComponent(employeeId)}/${action}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ actor }),
  });
}

export function approveDigestEntry(date, employeeId, actor) {
  return digestAction(date, employeeId, 'approve-and-send', actor);
}

export function skipDigestEntry(date, employeeId, actor) {
  return digestAction(date, employeeId, 'skip', actor);
}

export function regenerateDigestEntry(date, employeeId, actor) {
  return digestAction(date, employeeId, 'regenerate', actor);
}

export function deleteDigestEntry(date, employeeId, actor) {
  return digestAction(date, employeeId, 'delete', actor);
}

function eventListParams({ category, status, search, dateFrom, dateTo, sortBy, sortDir, page, pageSize } = {}) {
  const params = new URLSearchParams();
  if (category) params.set('category', category);
  if (status) params.set('status', status);
  if (search) params.set('search', search);
  if (dateFrom) params.set('dateFrom', dateFrom);
  if (dateTo) params.set('dateTo', dateTo);
  if (sortBy) params.set('sortBy', sortBy);
  if (sortDir) params.set('sortDir', sortDir);
  if (page) params.set('page', String(page));
  if (pageSize) params.set('pageSize', String(pageSize));
  return params;
}

/** Returns { events, total }. */
export function listEvents(filters = {}) {
  const qs = eventListParams(filters).toString();
  return request(`/api/events${qs ? `?${qs}` : ''}`);
}

export function eventsExportUrl(filters = {}) {
  const qs = eventListParams(filters).toString();
  return `/api/events/export${qs ? `?${qs}` : ''}`;
}

export function getEvent(id) {
  return request(`/api/events/${id}`);
}

export function createEvent(input) {
  return request('/api/events', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
}

export function updateEvent(id, input) {
  return request(`/api/events/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
}

export function deleteEvent(id) {
  return request(`/api/events/${id}`, { method: 'DELETE' });
}

export function cancelEvent(id) {
  return request(`/api/events/${id}/cancel`, { method: 'POST' });
}

export function cancelEventSeries(id) {
  return request(`/api/events/${id}/cancel-series`, { method: 'POST' });
}

export function duplicateEvent(id) {
  return request(`/api/events/${id}/duplicate`, { method: 'POST' });
}

export function retryReminder(eventId, reminderId) {
  return request(`/api/events/${eventId}/reminders/${reminderId}/retry`, { method: 'POST' });
}

export function listEventTags() {
  return request('/api/events/tags').then((body) => body.tags);
}

export function importEvents(file) {
  const formData = new FormData();
  formData.set('file', file);
  return request('/api/events/import', { method: 'POST', body: formData });
}

// --- Agenda items ---------------------------------------------------------

export function listAgendaItems(eventId) {
  return request(`/api/events/${eventId}/agenda-items`).then((body) => body.items);
}

export function addAgendaItem(eventId, input) {
  return request(`/api/events/${eventId}/agenda-items`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
}

export function updateAgendaItem(id, input) {
  return request(`/api/agenda-items/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
}

export function deleteAgendaItem(id) {
  return request(`/api/agenda-items/${id}`, { method: 'DELETE' });
}

// --- Preparation tasks -----------------------------------------------------

export function listPreparationTasks(eventId) {
  return request(`/api/events/${eventId}/preparation-tasks`).then((body) => body.tasks);
}

export function addPreparationTask(eventId, input) {
  return request(`/api/events/${eventId}/preparation-tasks`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
}

export function updatePreparationTask(id, input) {
  return request(`/api/preparation-tasks/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
}

export function deletePreparationTask(id) {
  return request(`/api/preparation-tasks/${id}`, { method: 'DELETE' });
}

// --- Attachments ------------------------------------------------------------

export function listAttachments(eventId) {
  return request(`/api/events/${eventId}/attachments`).then((body) => body.attachments);
}

export function uploadAttachment(eventId, file) {
  const formData = new FormData();
  formData.set('file', file);
  return request(`/api/events/${eventId}/attachments`, { method: 'POST', body: formData });
}

export function deleteAttachment(id) {
  return request(`/api/attachments/${id}`, { method: 'DELETE' });
}

export function listNotifications({ unreadOnly, limit } = {}) {
  const params = new URLSearchParams();
  if (unreadOnly) params.set('unreadOnly', 'true');
  if (limit) params.set('limit', String(limit));
  const qs = params.toString();
  return request(`/api/notifications${qs ? `?${qs}` : ''}`).then((body) => body.notifications);
}

export function markNotificationRead(id) {
  return request(`/api/notifications/${id}/read`, { method: 'POST' });
}

export { ApiError };

import { useCallback, useEffect, useState } from 'react';
import Dashboard from './components/Dashboard.jsx';
import EmployeeDetailModal from './components/EmployeeDetailModal.jsx';
import EmployeeFormModal from './components/EmployeeFormModal.jsx';
import EmployeeTable from './components/EmployeeTable.jsx';
import EventFormModal from './components/EventFormModal.jsx';
import Events from './components/Events.jsx';
import Calendar from './components/Calendar.jsx';
import Notifications from './components/Notifications.jsx';
import RecurringSeries from './components/RecurringSeries.jsx';
import ImportEmployeesModal from './components/ImportEmployeesModal.jsx';
import ImportEventsModal from './components/ImportEventsModal.jsx';
import Login from './components/Login.jsx';
import MessageTemplateLibraryModal from './components/MessageTemplateLibraryModal.jsx';
import PosterApprovals from './components/PosterApprovals.jsx';
import PosterLibraryModal from './components/PosterLibraryModal.jsx';
import Sidebar from './components/Sidebar.jsx';
import { useToast } from './components/ToastProvider.jsx';
import * as api from './lib/api.js';

const defaultFilters = { search: '', department: '', birthMonth: '', sortBy: 'birthday', sortDir: 'asc' };
const defaultEventFilters = { search: '', category: '', status: '', dateFrom: '', dateTo: '', sortBy: 'eventDate', sortDir: 'asc', page: 1, pageSize: 20 };
const emptyStats = { totalEmployees: 0, todayCount: 0, upcomingCount: 0, recentlyAdded: [] };

const SECTIONS = {
  dashboard: { title: 'Dashboard', subtitle: 'Track birthdays and manage employee records for Event Sync.' },
  approvals: { title: 'Approvals', subtitle: "Review, approve, skip, or regenerate today's posters before delivery." },
  employees: { title: 'Employees', subtitle: 'Browse and manage your employee directory.' },
  events: { title: 'Add Event', subtitle: 'Create events and configure their reminder schedules.' },
  calendar: { title: 'Calendar', subtitle: 'See every event laid out by day, week, or month.' },
  series: { title: 'Recurring Series', subtitle: 'Every recurring event, grouped by series.' },
  notifications: { title: 'Notifications', subtitle: 'Reminders delivered to the in-app channel.' },
};

export default function App() {
  const notify = useToast();

  const [authChecked, setAuthChecked] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [username, setUsername] = useState('');

  const [stats, setStats] = useState(null);
  const [birthdayLists, setBirthdayLists] = useState({ today: [], upcoming: [] });
  const [dashboardLoading, setDashboardLoading] = useState(true);

  const [employees, setEmployees] = useState([]);
  const [allEmployees, setAllEmployees] = useState([]);
  const [allDepartments, setAllDepartments] = useState([]);
  const [employeesLoading, setEmployeesLoading] = useState(true);
  const [filters, setFilters] = useState(defaultFilters);

  const [formEmployee, setFormEmployee] = useState(undefined); // undefined = closed, null = add, object = edit
  const [viewingEmployee, setViewingEmployee] = useState(null);
  const [importOpen, setImportOpen] = useState(false);
  const [importEventsOpen, setImportEventsOpen] = useState(false);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [posterTemplates, setPosterTemplates] = useState([]);
  const [messageTemplateLibraryOpen, setMessageTemplateLibraryOpen] = useState(false);
  const [messageTemplates, setMessageTemplates] = useState([]);
  const [activeNav, setActiveNav] = useState('dashboard');

  const [events, setEvents] = useState([]);
  const [eventsTotal, setEventsTotal] = useState(0);
  const [eventsLoading, setEventsLoading] = useState(true);
  const [eventFilters, setEventFilters] = useState(defaultEventFilters);
  const [formEvent, setFormEvent] = useState(undefined); // undefined = closed, null = add, object = edit
  const [allTags, setAllTags] = useState([]);

  const loadPosterTemplates = useCallback(async () => {
    try {
      setPosterTemplates(await api.listPosterTemplates());
    } catch {
      // non-critical for the employee form's dropdown; the library modal's own load will surface any real outage
    }
  }, []);

  const loadMessageTemplates = useCallback(async () => {
    try {
      const { templates } = await api.listEventMessageTemplates();
      setMessageTemplates(templates);
    } catch {
      // non-critical for the event form's dropdown; the library modal's own load will surface any real outage
    }
  }, []);

  const loadTags = useCallback(async () => {
    try {
      setAllTags(await api.listEventTags());
    } catch {
      // non-critical -- just loses tag autocomplete suggestions for this session
    }
  }, []);

  const loadDashboard = useCallback(async () => {
    setDashboardLoading(true);
    try {
      const [statsResult, listsResult] = await Promise.all([api.getDashboardStats(), api.getBirthdayLists()]);
      setStats(statsResult);
      setBirthdayLists(listsResult);
    } catch (err) {
      notify(err.message || 'Could not load dashboard data.', 'error');
    } finally {
      setDashboardLoading(false);
    }
  }, [notify]);

  // Always fetches the full, unfiltered employee list -- also feeds the Add
  // Event form's "Employee" recipient picker, which must never be limited by
  // whatever search/filter happens to be active on the Employees page.
  const loadDepartments = useCallback(async () => {
    try {
      const all = await api.listEmployees();
      setAllEmployees(all);
      setAllDepartments([...new Set(all.map((e) => e.department).filter(Boolean))].sort());
    } catch {
      // non-critical for the dropdown; the table's own load will surface any real outage
    }
  }, []);

  const loadEmployees = useCallback(
    async (activeFilters) => {
      setEmployeesLoading(true);
      try {
        setEmployees(await api.listEmployees(activeFilters));
      } catch (err) {
        notify(err.message || 'Could not load employees.', 'error');
      } finally {
        setEmployeesLoading(false);
      }
    },
    [notify]
  );

  useEffect(() => {
    api
      .getSession()
      .then((session) => {
        setUsername(session.username);
        setAuthenticated(true);
      })
      .catch(() => setAuthenticated(false))
      .finally(() => setAuthChecked(true));
  }, []);

  useEffect(() => {
    if (!authenticated) return;
    loadDashboard();
    loadDepartments();
    loadPosterTemplates();
    loadMessageTemplates();
    loadTags();
  }, [authenticated, loadDashboard, loadDepartments, loadPosterTemplates, loadMessageTemplates, loadTags]);

  // Debounce the search field so we're not firing a request per keystroke;
  // other filter/sort changes apply immediately.
  useEffect(() => {
    if (!authenticated) return;
    const handle = setTimeout(() => loadEmployees(filters), filters.search ? 300 : 0);
    return () => clearTimeout(handle);
  }, [authenticated, filters, loadEmployees]);

  const loadEvents = useCallback(
    async (activeFilters) => {
      setEventsLoading(true);
      try {
        const { events: result, total } = await api.listEvents(activeFilters);
        setEvents(result);
        setEventsTotal(total);
      } catch (err) {
        notify(err.message || 'Could not load events.', 'error');
      } finally {
        setEventsLoading(false);
      }
    },
    [notify]
  );

  useEffect(() => {
    if (!authenticated) return;
    const handle = setTimeout(() => loadEvents(eventFilters), eventFilters.search ? 300 : 0);
    return () => clearTimeout(handle);
  }, [authenticated, eventFilters, loadEvents]);

  async function handleLogout() {
    try {
      await api.logout();
    } catch {
      // cookie clearing on the server is best-effort; we still drop local state below
    }
    setAuthenticated(false);
  }

  async function refreshAfterMutation() {
    await Promise.all([loadDashboard(), loadDepartments(), loadEmployees(filters)]);
  }

  async function handleCreate(formData) {
    try {
      await api.createEmployee(formData);
      notify('Employee added.');
      await refreshAfterMutation();
      return true;
    } catch (err) {
      notify(err.message || 'Could not save the employee. Please try again.', 'error');
      return false;
    }
  }

  async function handleUpdate(id, formData) {
    try {
      await api.updateEmployee(id, formData);
      notify('Employee updated.');
      await refreshAfterMutation();
      return true;
    } catch (err) {
      notify(err.message || 'Could not save the employee. Please try again.', 'error');
      return false;
    }
  }

  async function handleDelete(id) {
    try {
      await api.deleteEmployee(id);
      notify('Employee removed.');
      await refreshAfterMutation();
    } catch (err) {
      notify(err.message || 'Could not remove the employee. Please try again.', 'error');
    }
  }

  async function handleCreateEvent(input) {
    try {
      await api.createEvent(input);
      notify('Event created.');
      await Promise.all([loadEvents(eventFilters), loadTags()]);
      return true;
    } catch (err) {
      notify(err.message || 'Could not save the event. Please try again.', 'error');
      return false;
    }
  }

  async function handleUpdateEvent(id, input) {
    try {
      await api.updateEvent(id, input);
      notify('Event updated.');
      await Promise.all([loadEvents(eventFilters), loadTags()]);
      return true;
    } catch (err) {
      notify(err.message || 'Could not save the event. Please try again.', 'error');
      return false;
    }
  }

  async function handleDeleteEvent(id) {
    try {
      await api.deleteEvent(id);
      notify('Event removed.');
      await loadEvents(eventFilters);
    } catch (err) {
      notify(err.message || 'Could not remove the event. Please try again.', 'error');
    }
  }

  async function handleCancelEvent(id) {
    try {
      await api.cancelEvent(id);
      notify('Event cancelled. Pending reminders will not be sent.');
      await loadEvents(eventFilters);
    } catch (err) {
      notify(err.message || 'Could not cancel the event. Please try again.', 'error');
    }
  }

  async function handleCancelEventSeries(id) {
    try {
      const { cancelled } = await api.cancelEventSeries(id);
      notify(`Cancelled ${cancelled} occurrence(s) in this series.`);
      await loadEvents(eventFilters);
    } catch (err) {
      notify(err.message || 'Could not cancel this series. Please try again.', 'error');
    }
  }

  async function handleDuplicateEvent(id) {
    try {
      await api.duplicateEvent(id);
      notify('Event duplicated as a new draft.');
      await loadEvents(eventFilters);
    } catch (err) {
      notify(err.message || 'Could not duplicate the event. Please try again.', 'error');
    }
  }

  async function handleRetryReminder(eventId, reminderId) {
    try {
      await api.retryReminder(eventId, reminderId);
      notify('Reminder queued for a fresh attempt.');
      await loadEvents(eventFilters);
    } catch (err) {
      notify(err.message || 'Could not retry this reminder.', 'error');
    }
  }

  const showEmptyState = !employeesLoading && employees.length === 0 && isFiltersEmpty(filters);

  function handleNavigate(key) {
    setActiveNav(key);
  }

  if (!authChecked) return null;
  if (!authenticated)
    return (
      <Login
        onSuccess={(name) => {
          setUsername(name);
          setAuthenticated(true);
        }}
      />
    );

  return (
    <div className="flex min-h-screen">
      <div className="blob-field" aria-hidden="true">
        <div className="blob blob-1" />
        <div className="blob blob-2" />
        <div className="blob blob-3" />
        <div className="blob blob-4" />
        <div className="blob blob-5" />
      </div>

      <Sidebar
        active={activeNav}
        onNavigate={handleNavigate}
        onOpenImport={() => setImportOpen(true)}
        onOpenImportEvents={() => setImportEventsOpen(true)}
        onOpenLibrary={() => setLibraryOpen(true)}
        onOpenMessageTemplates={() => setMessageTemplateLibraryOpen(true)}
        onLogout={handleLogout}
      />

      <div className="min-w-0 flex-1 pb-16">
        <header className="sticky top-0 z-10 border-b border-border bg-[rgba(11,18,32,0.75)] backdrop-blur-xl">
          <div className="flex flex-col gap-3 px-6 py-6 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-2xl font-extrabold text-ink">{SECTIONS[activeNav].title}</h2>
              <p className="text-sm text-muted">{SECTIONS[activeNav].subtitle}</p>
            </div>
            {activeNav === 'dashboard' || activeNav === 'employees' ? (
              <button
                type="button"
                onClick={() => setFormEmployee(null)}
                className="rainbow-btn shrink-0 rounded-xl px-4 py-2.5 text-sm font-semibold text-white"
              >
                + Add employee
              </button>
            ) : null}
          </div>
        </header>

        <main className="flex flex-col gap-8 px-6 py-8">
          {activeNav === 'dashboard' ? (
            <Dashboard stats={stats || emptyStats} birthdayLists={birthdayLists} employees={employees} loading={dashboardLoading} />
          ) : null}

          {activeNav === 'approvals' ? <PosterApprovals actor={username} /> : null}

          {activeNav === 'employees' ? (
            showEmptyState ? (
              <EmptyDirectoryState onAdd={() => setFormEmployee(null)} />
            ) : (
              <EmployeeTable
                employees={employees}
                allDepartments={allDepartments}
                filters={filters}
                onFiltersChange={setFilters}
                onView={setViewingEmployee}
                onEdit={setFormEmployee}
                onDelete={handleDelete}
                loading={employeesLoading}
              />
            )
          ) : null}

          {activeNav === 'events' ? (
            <Events
              events={events}
              total={eventsTotal}
              filters={eventFilters}
              onFiltersChange={setEventFilters}
              onAdd={() => setFormEvent(null)}
              onEdit={setFormEvent}
              onDelete={handleDeleteEvent}
              onCancel={handleCancelEvent}
              onCancelSeries={handleCancelEventSeries}
              onDuplicate={handleDuplicateEvent}
              onRetryReminder={handleRetryReminder}
              employees={allEmployees}
              loading={eventsLoading}
            />
          ) : null}

          {activeNav === 'calendar' ? (
            <Calendar
              employees={allEmployees}
              departments={allDepartments}
              posterTemplates={posterTemplates}
              messageTemplates={messageTemplates}
              allTags={allTags}
            />
          ) : null}

          {activeNav === 'series' ? <RecurringSeries employees={allEmployees} /> : null}

          {activeNav === 'notifications' ? <Notifications /> : null}
        </main>
      </div>

      {formEmployee !== undefined ? (
        <EmployeeFormModal
          employee={formEmployee}
          posterTemplates={posterTemplates}
          onClose={() => setFormEmployee(undefined)}
          onSubmit={(formData) => (formEmployee ? handleUpdate(formEmployee.id, formData) : handleCreate(formData))}
        />
      ) : null}

      {viewingEmployee ? <EmployeeDetailModal employee={viewingEmployee} onClose={() => setViewingEmployee(null)} /> : null}

      {formEvent !== undefined ? (
        <EventFormModal
          event={formEvent}
          employees={allEmployees}
          departments={allDepartments}
          posterTemplates={posterTemplates}
          messageTemplates={messageTemplates}
          allTags={allTags}
          onClose={() => setFormEvent(undefined)}
          onSubmit={(input) => (formEvent ? handleUpdateEvent(formEvent.id, input) : handleCreateEvent(input))}
        />
      ) : null}

      {importOpen ? (
        <ImportEmployeesModal onClose={() => setImportOpen(false)} onImported={refreshAfterMutation} />
      ) : null}

      {importEventsOpen ? (
        <ImportEventsModal onClose={() => setImportEventsOpen(false)} onImported={() => Promise.all([loadEvents(eventFilters), loadTags()])} />
      ) : null}

      {libraryOpen ? (
        <PosterLibraryModal templates={posterTemplates} onRefresh={loadPosterTemplates} onClose={() => setLibraryOpen(false)} />
      ) : null}

      {messageTemplateLibraryOpen ? (
        <MessageTemplateLibraryModal
          templates={messageTemplates}
          onRefresh={loadMessageTemplates}
          onClose={() => setMessageTemplateLibraryOpen(false)}
        />
      ) : null}
    </div>
  );
}

function isFiltersEmpty(filters) {
  return !filters.search && !filters.department && !filters.birthMonth;
}

function EmptyDirectoryState({ onAdd }) {
  return (
    <div className="glass-card flex flex-col items-center gap-3 p-16 text-center">
      <span className="text-4xl" aria-hidden="true">
        🎂
      </span>
      <h2 className="text-lg font-semibold text-ink">No employees yet</h2>
      <p className="text-sm text-muted">Add your first employee to start tracking birthdays.</p>
      <button type="button" onClick={onAdd} className="rainbow-btn mt-2 rounded-xl px-4 py-2 text-sm font-semibold text-white">
        Add employee
      </button>
    </div>
  );
}

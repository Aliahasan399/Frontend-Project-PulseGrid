import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  BellRing,
  CheckCircle2,
  Clock3,
  ExternalLink,
  MessageSquarePlus,
  Plus,
  RotateCcw,
  Search,
  Siren,
  UserCheck,
} from 'lucide-react';
import { Modal, SideDrawer } from '../../components/ui/Overlays';
import {
  Badge,
  Button,
  EmptyState,
  MetricCard,
  Panel,
  Segmented,
  SeverityBadge,
} from '../../components/ui/Primitives';
import { INSTRUMENTS, SERVICES, SERVICE_BY_ID } from '../../domain/catalog';
import {
  INCIDENT_STATUS_LABEL,
  canTransitionIncident,
} from '../../domain/incidents/lifecycle';
import { ONCALL_ENGINEERS, type Incident, type IncidentSeverity, type IncidentStatus } from '../../domain/types';
import { useToast } from '../../stores/ToastContext';
import { useWorkspace } from '../../stores/WorkspaceProvider';
import { formatDateTime, formatTime, relativeTime } from '../../utils/format';
import './incidents.css';

type StatusFilter = 'all' | 'open' | 'investigating' | 'identified' | 'monitoring' | 'resolved';
type SeverityFilter = 'all' | IncidentSeverity;

const STATUS_FILTERS: Array<{ value: StatusFilter; label: string }> = [
  { value: 'open', label: 'Open' },
  { value: 'resolved', label: 'Resolved' },
  { value: 'all', label: 'All' },
];

const OWNER_OPTIONS = ['You', ...ONCALL_ENGINEERS];

function statusTone(status: IncidentStatus): 'critical' | 'warning' | 'info' | 'success' {
  if (status === 'resolved') return 'success';
  if (status === 'monitoring') return 'info';
  if (status === 'identified') return 'warning';
  return 'critical';
}

export default function IncidentsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { pushToast } = useToast();
  const {
    incidents,
    alerts,
    createManualIncident,
    setIncidentStatus,
    assignIncident,
    addIncidentNote,
  } = useWorkspace();

  const [statusTab, setStatusTab] = useState<'open' | 'resolved' | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [severityFilter, setSeverityFilter] = useState<SeverityFilter>('all');
  const [search, setSearch] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [severity, setSeverity] = useState<IncidentSeverity>('high');
  const [owner, setOwner] = useState('');
  const [serviceId, setServiceId] = useState('');
  const [symbol, setSymbol] = useState('');
  const [createError, setCreateError] = useState<string | null>(null);
  const [noteText, setNoteText] = useState('');
  const [noteError, setNoteError] = useState<string | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);

  const selectedId = searchParams.get('incident');
  const selectedIncident = incidents.find((incident) => incident.id === selectedId) ?? null;

  useEffect(() => {
    if (searchParams.get('new') !== '1') return;
    const preselectedService = searchParams.get('service') ?? '';
    setCreateOpen(true);
    if (SERVICE_BY_ID.has(preselectedService)) setServiceId(preselectedService);
    setCreateError(null);
    setSearchParams({}, { replace: true });
  }, [searchParams, setSearchParams]);

  useEffect(() => {
    setNoteText('');
    setNoteError(null);
    setDetailError(null);
  }, [selectedId]);

  const counts = useMemo(() => {
    const open = incidents.filter((incident) => incident.status !== 'resolved');
    return {
      open: open.length,
      criticalHigh: open.filter((incident) => incident.severity === 'critical' || incident.severity === 'high').length,
      resolved: incidents.filter((incident) => incident.status === 'resolved').length,
      monitoring: open.filter((incident) => incident.status === 'monitoring').length,
    };
  }, [incidents]);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return incidents
      .filter((incident) => {
        if (statusTab === 'open' && incident.status === 'resolved') return false;
        if (statusTab === 'resolved' && incident.status !== 'resolved') return false;
        if (statusTab === 'all') {
          if (statusFilter === 'open' && incident.status === 'resolved') return false;
          if (statusFilter !== 'all' && statusFilter !== 'open' && incident.status !== statusFilter) return false;
        }
        if (severityFilter !== 'all' && incident.severity !== severityFilter) return false;
        if (!query) return true;
        return `${incident.title} ${incident.description} ${incident.owner ?? ''} ${incident.serviceId ?? ''} ${incident.symbol ?? ''}`
          .toLowerCase()
          .includes(query);
      })
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }, [incidents, search, severityFilter, statusFilter, statusTab]);

  const closeDetail = () => {
    setSearchParams({}, { replace: true });
  };

  const openIncident = (incident: Incident) => {
    setSearchParams({ incident: incident.id });
  };

  const resetCreateForm = () => {
    setTitle('');
    setDescription('');
    setSeverity('high');
    setOwner('');
    setServiceId('');
    setSymbol('');
    setCreateError(null);
  };

  const submitCreate = (event: FormEvent) => {
    event.preventDefault();
    if (title.trim().length < 4) {
      setCreateError('Give the incident a title of at least 4 characters.');
      return;
    }
    if (description.trim().length < 8) {
      setCreateError('Add a short description (at least 8 characters) so responders know what happened.');
      return;
    }
    const incident = createManualIncident({
      title,
      description,
      severity,
      owner: owner || null,
      serviceId: serviceId || null,
      symbol: symbol || null,
    });
    setCreateOpen(false);
    resetCreateForm();
    pushToast({ title: 'Incident opened', message: `${incident.title} · ${incident.severity} severity`, tone: 'success' });
    setSearchParams({ incident: incident.id });
  };

  const updateStatus = (incident: Incident, next: IncidentStatus) => {
    const result = setIncidentStatus(incident.id, next);
    if (!result.ok) {
      setDetailError(result.error ?? 'Could not update status.');
      return;
    }
    setDetailError(null);
    pushToast({
      title: `Incident moved to ${INCIDENT_STATUS_LABEL[next]}`,
      message: incident.title,
      tone: next === 'resolved' ? 'success' : 'info',
    });
  };

  const acknowledge = (incident: Incident) => {
    assignIncident(incident.id, 'You');
    addIncidentNote(incident.id, 'Acknowledged incident and took ownership.');
    setDetailError(null);
    pushToast({ title: 'Incident acknowledged', message: 'Assigned to You and logged on the incident timeline.', tone: 'success' });
  };

  const changeOwner = (incident: Incident, nextOwner: string) => {
    const result = assignIncident(incident.id, nextOwner || null);
    if (!result.ok) setDetailError(result.error ?? 'Could not assign owner.');
    else {
      setDetailError(null);
      pushToast({ title: nextOwner ? `Assigned to ${nextOwner}` : 'Incident unassigned', tone: 'info' });
    }
  };

  const submitNote = (event: FormEvent) => {
    event.preventDefault();
    if (!selectedIncident) return;
    if (!noteText.trim()) {
      setNoteError('Write a note before adding it to the timeline.');
      return;
    }
    const result = addIncidentNote(selectedIncident.id, noteText);
    if (!result.ok) {
      setNoteError(result.error ?? 'Could not add the note.');
      return;
    }
    setNoteText('');
    setNoteError(null);
    pushToast({ title: 'Note added to timeline', tone: 'success', durationMs: 2200 });
  };

  const linkedAlert = selectedIncident?.alertId
    ? alerts.find((alert) => alert.id === selectedIncident.alertId) ?? null
    : null;

  const allowedStatuses = selectedIncident
    ? (['investigating', 'identified', 'monitoring', 'resolved'] as IncidentStatus[]).filter((status) =>
        canTransitionIncident(selectedIncident.status, status),
      )
    : [];

  return (
    <div className="page page-enter">
      <header className="page-head">
        <div className="page-head-main">
          <p className="page-kicker">PulseGrid <span className="sep">/</span> Incident Management</p>
          <h1 className="page-title">Incident Management</h1>
          <p className="page-sub">
            A lightweight local incident desk. High-severity alert rules open incidents automatically; you can also open one
            manually, assign an owner, add notes and drive the timeline to resolution.
          </p>
        </div>
        <div className="page-head-actions">
          <Badge tone="accent">Simulated operations</Badge>
          <Button
            variant="primary"
            icon={Plus}
            onClick={() => {
              resetCreateForm();
              setCreateOpen(true);
            }}
          >
            New incident
          </Button>
        </div>
      </header>

      <div className="metric-grid">
        <MetricCard label="Open incidents" value={counts.open} icon={Siren} accent hint={counts.open > 0 ? 'Investigating, identified or monitoring' : 'No active incidents'} />
        <MetricCard label="Critical / high open" value={counts.criticalHigh} icon={Clock3} hint="Open incidents needing priority attention" />
        <MetricCard label="Monitoring" value={counts.monitoring} icon={CheckCircle2} hint="Mitigation applied; watching recovery" />
        <MetricCard label="Resolved" value={counts.resolved} icon={RotateCcw} hint="Historical log retained locally" />
      </div>

      <Panel
        eyebrow="Incident queue"
        title="Incidents"
        subtitle="Auto-created and manual incidents are stored in IndexedDB. Changes persist across reloads in this browser."
        actions={
          <div className="chip-row">
            <Segmented
              options={STATUS_FILTERS}
              value={statusTab}
              onChange={(value) => {
                setStatusTab(value as 'open' | 'resolved' | 'all');
                if (value !== 'all') setStatusFilter('all');
              }}
              ariaLabel="Incident status tab"
              size="sm"
            />
          </div>
        }
        flush
      >
        <div className="incident-toolbar">
          <div className="input-wrap">
            <Search size={14} aria-hidden="true" />
            <input
              className="input input-sm"
              type="search"
              placeholder="Search title, owner, service, symbol"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              aria-label="Search incidents"
            />
          </div>
          <div className="incident-filters">
            <label className="inline-select">
              <span className="sr-only">Filter by status</span>
              <select
                className="select input-sm"
                value={statusTab === 'all' ? statusFilter : 'all'}
                disabled={statusTab !== 'all'}
                onChange={(event) => setStatusFilter(event.target.value as StatusFilter)}
                aria-label="Filter by detailed status"
              >
                <option value="all">Any status</option>
                <option value="open">Open (any)</option>
                <option value="investigating">Investigating</option>
                <option value="identified">Identified</option>
                <option value="monitoring">Monitoring</option>
                <option value="resolved">Resolved</option>
              </select>
            </label>
            <label className="inline-select">
              <span className="sr-only">Filter by severity</span>
              <select
                className="select input-sm"
                value={severityFilter}
                onChange={(event) => setSeverityFilter(event.target.value as SeverityFilter)}
                aria-label="Filter by severity"
              >
                <option value="all">Any severity</option>
                <option value="critical">Critical</option>
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </select>
            </label>
            {(statusFilter !== 'all' || severityFilter !== 'all' || search) ? (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setStatusFilter('all');
                  setSeverityFilter('all');
                  setSearch('');
                }}
              >
                Clear filters
              </Button>
            ) : null}
          </div>
        </div>

        {filtered.length === 0 ? (
          <EmptyState
            icon={Siren}
            title={incidents.length === 0 ? 'No incidents recorded' : 'No incidents match these filters'}
            description={
              incidents.length === 0
                ? 'Open an incident manually or arm a scenario in Infrastructure so an alert rule can create one automatically.'
                : 'Try the All tab, another severity, or clear the search query to see more of the local incident log.'
            }
            action={
              incidents.length === 0 ? (
                <Button
                  variant="primary"
                  size="sm"
                  icon={Plus}
                  onClick={() => {
                    resetCreateForm();
                    setCreateOpen(true);
                  }}
                >
                  Open an incident
                </Button>
              ) : (
                <Button
                  size="sm"
                  onClick={() => {
                    setStatusTab('all');
                    setStatusFilter('all');
                    setSeverityFilter('all');
                    setSearch('');
                  }}
                >
                  Reset filters
                </Button>
              )
            }
          />
        ) : (
          <ul className="incident-list">
            {filtered.map((incident) => (
              <li key={incident.id}>
                <button type="button" className="incident-row" data-incident-id={incident.id} onClick={() => openIncident(incident)}>
                  <span className="sr-only">Open incident: </span>
                  <span className="incident-row-sev">
                    <SeverityBadge severity={incident.severity} />
                  </span>
                  <span className="incident-row-main">
                    <span className="incident-row-title">
                      {incident.title}
                      <Badge tone={statusTone(incident.status)} dot>{INCIDENT_STATUS_LABEL[incident.status]}</Badge>
                    </span>
                    <span className="incident-row-desc">{incident.description}</span>
                    <span className="incident-row-meta mono">
                      {incident.serviceId ? <span>{incident.serviceId}</span> : null}
                      {incident.symbol ? <span>{incident.symbol}</span> : null}
                      {incident.alertId ? <span><BellRing size={10} aria-hidden="true" style={{ display: 'inline', marginRight: 3 }} />alert-linked</span> : null}
                      <span>Owner: {incident.owner ?? 'Unassigned'}</span>
                      <span>Updated {relativeTime(incident.updatedAt)}</span>
                    </span>
                  </span>
                  <span className="incident-row-side">
                    {incident.status !== 'resolved' && !incident.owner ? <Badge tone="warning">Needs owner</Badge> : null}
                    <span className="mono incident-row-updated">{formatDateTime(incident.updatedAt)}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <SideDrawer
        open={selectedIncident !== null}
        onClose={closeDetail}
        width="wide"
        eyebrow={selectedIncident ? `Incident · ${selectedIncident.id}` : 'Incident'}
        title={selectedIncident?.title ?? 'Incident'}
        description={selectedIncident ? `Opened ${formatDateTime(selectedIncident.createdAt)} · updated ${relativeTime(selectedIncident.updatedAt)}` : undefined}
        footer={
          <>
            <Button variant="ghost" onClick={closeDetail}>
              Close
            </Button>
            {selectedIncident?.status === 'resolved' ? (
              <Button icon={RotateCcw} onClick={() => updateStatus(selectedIncident, 'investigating')}>
                Reopen incident
              </Button>
            ) : selectedIncident ? (
              <Button variant="primary" icon={CheckCircle2} onClick={() => updateStatus(selectedIncident, 'resolved')}>
                Resolve incident
              </Button>
            ) : null}
          </>
        }
      >
        {selectedIncident ? (
          <div className="incident-detail">
            <div className="incident-detail-badges">
              <SeverityBadge severity={selectedIncident.severity} label={`${selectedIncident.severity} severity`} />
              <Badge tone={statusTone(selectedIncident.status)} dot>{INCIDENT_STATUS_LABEL[selectedIncident.status]}</Badge>
              <Badge tone="neutral">Owner: {selectedIncident.owner ?? 'Unassigned'}</Badge>
            </div>

            {detailError ? <div className="error-state" role="alert"><Siren size={16} aria-hidden="true" /><div>{detailError}</div></div> : null}

            <p className="incident-desc">{selectedIncident.description}</p>

            <div className="incident-link-row">
              {selectedIncident.serviceId ? (
                <Link to={`/infrastructure/${selectedIncident.serviceId}`} className="btn btn-sm btn-outline" onClick={closeDetail}>
                  Service: {SERVICE_BY_ID.get(selectedIncident.serviceId)?.name ?? selectedIncident.serviceId} <ExternalLink size={12} aria-hidden="true" />
                </Link>
              ) : null}
              {selectedIncident.symbol ? (
                <Link to={`/markets?symbol=${selectedIncident.symbol}`} className="btn btn-sm btn-outline" onClick={closeDetail}>
                  Instrument: {selectedIncident.symbol} <ExternalLink size={12} aria-hidden="true" />
                </Link>
              ) : null}
            </div>

            {linkedAlert ? (
              <div className="incident-linked-alert">
                <div className="row-between">
                  <span className="eyebrow">Linked alert</span>
                  <span className="mono muted" style={{ fontSize: 9.5 }}>{formatTime(linkedAlert.timestamp)}</span>
                </div>
                <strong>{linkedAlert.ruleName}</strong>
                <p>{linkedAlert.message}</p>
                <Link to="/alerts" className="link-btn" onClick={closeDetail}>
                  Open Alert Center <ExternalLink size={11} aria-hidden="true" />
                </Link>
              </div>
            ) : (
              <div className="incident-linked-alert">
                <span className="eyebrow">Source</span>
                <p>No alert is linked to this incident. It was opened manually or seeded with the synthetic historical workspace.</p>
              </div>
            )}

            <section className="incident-section" aria-labelledby="incident-status-heading">
              <div className="row-between">
                <h3 id="incident-status-heading" className="incident-section-title">Workflow</h3>
                {selectedIncident.owner !== 'You' && selectedIncident.status !== 'resolved' ? (
                  <Button size="sm" icon={UserCheck} onClick={() => acknowledge(selectedIncident)}>
                    Acknowledge &amp; assign to me
                  </Button>
                ) : null}
              </div>
              <div className="incident-workflow-grid">
                <label className="field">
                  <span className="field-label">Assigned owner</span>
                  <select className="select" value={selectedIncident.owner ?? ''} onChange={(event) => changeOwner(selectedIncident, event.target.value)}>
                    <option value="">Unassigned</option>
                    {OWNER_OPTIONS.map((name) => (
                      <option key={name} value={name}>{name}</option>
                    ))}
                  </select>
                  <span className="field-hint">Owners are simulated on-call personas stored with the incident.</span>
                </label>
                <div className="field">
                  <span className="field-label">Advance status</span>
                  <div className="btn-group">
                    {allowedStatuses.length === 0 ? (
                      <span className="field-hint">No transitions available.</span>
                    ) : (
                      allowedStatuses.map((status) => (
                        <Button
                          key={status}
                          size="sm"
                          variant={status === 'resolved' ? 'primary' : 'secondary'}
                          onClick={() => updateStatus(selectedIncident, status)}
                        >
                          {status === 'investigating' && selectedIncident.status === 'resolved' ? 'Reopen' : `Move to ${INCIDENT_STATUS_LABEL[status]}`}
                        </Button>
                      ))
                    )}
                  </div>
                  <span className="field-hint">Valid lifecycle transitions only: investigating → identified → monitoring → resolved.</span>
                </div>
              </div>
            </section>

            <section className="incident-section" aria-labelledby="incident-note-heading">
              <h3 id="incident-note-heading" className="incident-section-title">Add a note</h3>
              <form onSubmit={submitNote} className="incident-note-form" noValidate>
                <label className="field">
                  <span className="field-label">Investigation note</span>
                  <textarea
                    className="textarea"
                    value={noteText}
                    onChange={(event) => {
                      setNoteText(event.target.value);
                      if (noteError) setNoteError(null);
                    }}
                    placeholder="e.g. Confirmed payments-api replicas restarted; watching P95 latency for five minutes."
                    maxLength={500}
                    rows={3}
                    aria-invalid={Boolean(noteError)}
                  />
                </label>
                {noteError ? <p className="field-error" role="alert">{noteError}</p> : null}
                <div className="row-between">
                  <span className="field-hint">{noteText.length}/500 characters · appended to the immutable timeline</span>
                  <Button type="submit" size="sm" variant="primary" icon={MessageSquarePlus}>Add note</Button>
                </div>
              </form>
            </section>

            <section className="incident-section" aria-labelledby="incident-timeline-heading">
              <h3 id="incident-timeline-heading" className="incident-section-title">Activity timeline · {selectedIncident.timeline.length}</h3>
              <ol className="incident-timeline">
                {selectedIncident.timeline.map((entry) => (
                  <li key={entry.id} className="incident-timeline-item">
                    <span className="incident-timeline-dot" aria-hidden="true" />
                    <div className="grow">
                      <div className="incident-timeline-head">
                        <strong>{entry.action}</strong>
                        <span className="mono">{formatTime(entry.timestamp)}</span>
                      </div>
                      <p className="incident-timeline-detail">{entry.detail}</p>
                      <span className="incident-timeline-actor mono">{entry.actor} · {formatDateTime(entry.timestamp)}</span>
                    </div>
                  </li>
                ))}
              </ol>
            </section>
          </div>
        ) : null}
      </SideDrawer>

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Open a new incident"
        description="Manual incidents enter the Investigating state with an initial timeline entry."
        size="md"
        footer={
          <>
            <Button variant="ghost" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" type="submit" form="create-incident-form">
              Open incident
            </Button>
          </>
        }
      >
        <form id="create-incident-form" onSubmit={submitCreate} className="form-section" noValidate>
          {createError ? <div className="error-state" role="alert"><Siren size={16} aria-hidden="true" /><div>{createError}</div></div> : null}
          <label className="field">
            <span className="field-label">Title</span>
            <input className="input" value={title} onChange={(event) => setTitle(event.target.value)} placeholder="e.g. Payments API timeouts during EU traffic surge" maxLength={100} aria-invalid={Boolean(createError)} />
          </label>
          <label className="field">
            <span className="field-label">Description</span>
            <textarea className="textarea" value={description} onChange={(event) => setDescription(event.target.value)} placeholder="What did you observe? Include the symptom, scope and any immediate mitigation." maxLength={500} rows={3} aria-invalid={Boolean(createError)} />
          </label>
          <div className="form-grid">
            <label className="field">
              <span className="field-label">Severity</span>
              <select className="select" value={severity} onChange={(event) => setSeverity(event.target.value as IncidentSeverity)}>
                <option value="critical">Critical</option>
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </select>
            </label>
            <label className="field">
              <span className="field-label">Owner <span className="optional">optional</span></span>
              <select className="select" value={owner} onChange={(event) => setOwner(event.target.value)}>
                <option value="">Unassigned</option>
                {OWNER_OPTIONS.map((name) => (
                  <option key={name} value={name}>{name}</option>
                ))}
              </select>
            </label>
            <label className="field">
              <span className="field-label">Link to service <span className="optional">optional</span></span>
              <select className="select" value={serviceId} onChange={(event) => setServiceId(event.target.value)}>
                <option value="">No service link</option>
                {SERVICES.map((service) => (
                  <option key={service.id} value={service.id}>{service.name} ({service.id})</option>
                ))}
              </select>
            </label>
            <label className="field">
              <span className="field-label">Link to instrument <span className="optional">optional</span></span>
              <select className="select" value={symbol} onChange={(event) => setSymbol(event.target.value)}>
                <option value="">No instrument link</option>
                {INSTRUMENTS.map((instrument) => (
                  <option key={instrument.symbol} value={instrument.symbol}>{instrument.symbol} · {instrument.name}</option>
                ))}
              </select>
            </label>
          </div>
          <div className="banner banner-info">
            <Siren size={14} aria-hidden="true" />
            <div>This incident exists only in your browser’s local workspace. It does not page anyone or contact an external service.</div>
          </div>
        </form>
      </Modal>
    </div>
  );
}

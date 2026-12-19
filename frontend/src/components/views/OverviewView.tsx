import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Activity,
  AlertCircle,
  BrainCircuit,
  CheckCircle2,
  Database,
  Lock,
  RefreshCw,
  SearchCheck,
  ShieldAlert,
} from 'lucide-react'
import {
  ApiError,
  fetchHealthReady,
  fetchIncidentRelationships,
  fetchIncidents,
  readinessFromApiError,
} from '../../lib/api'
import type {
  AuthUser,
  HealthReadyResponse,
  IncidentRead,
  RelationshipRead,
} from '../../types/api'
import InkOrbitFeatures from '../ui/ink-orbit-features'
import RadialOrbitalTimeline, {
  type TimelineItem,
} from '../ui/radial-orbital-timeline'

interface OverviewViewProps {
  token: string | null
  user: AuthUser | null
  onOpenLogin: () => void
  onSessionExpired: () => void
}

function formatTimestamp(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function severityBadgeClass(severity: string): string {
  switch (severity.toLowerCase()) {
    case 'critical':
      return 'border-rose-500/35 bg-rose-500/10 text-rose-300'
    case 'high':
      return 'border-amber-500/35 bg-amber-500/10 text-amber-300'
    case 'medium':
      return 'border-teal-500/30 bg-teal-500/10 text-teal-300'
    default:
      return 'border-slate-700 bg-slate-800/70 text-slate-300'
  }
}

function statusBadgeClass(status: string): string {
  switch (status.toLowerCase()) {
    case 'open':
      return 'border-amber-500/30 bg-amber-500/10 text-amber-300'
    case 'investigating':
      return 'border-teal-500/30 bg-teal-500/10 text-teal-300'
    case 'closed':
      return 'border-slate-700 bg-slate-800/70 text-slate-300'
    default:
      return 'border-slate-700 bg-slate-800/70 text-slate-300'
  }
}

function memoryBadgeClass(status: string): string {
  switch (status.toLowerCase()) {
    case 'retained':
    case 'ready':
    case 'ok':
      return 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
    case 'pending':
      return 'border-amber-500/30 bg-amber-500/10 text-amber-300'
    case 'failed':
    case 'unavailable':
      return 'border-rose-500/30 bg-rose-500/10 text-rose-300'
    default:
      return 'border-slate-700 bg-slate-800/70 text-slate-400'
  }
}

export function OverviewView({
  token,
  user,
  onOpenLogin,
  onSessionExpired,
}: OverviewViewProps) {
  const [incidents, setIncidents] = useState<IncidentRead[] | null>(null)
  const [relationships, setRelationships] = useState<RelationshipRead[]>([])
  const [incidentsError, setIncidentsError] = useState<string | null>(null)
  const [healthReady, setHealthReady] = useState<HealthReadyResponse | null>(
    null,
  )
  const [backendReachable, setBackendReachable] = useState<boolean | null>(null)
  const [loading, setLoading] = useState(false)

  const loadOverview = useCallback(async () => {
    setLoading(true)
    setIncidentsError(null)

    void fetchHealthReady()
      .then((ready) => {
        setHealthReady(ready)
        setBackendReachable(true)
      })
      .catch((err: unknown) => {
        const readiness = readinessFromApiError(err)
        setHealthReady(readiness)
        setBackendReachable(readiness !== null)
      })

    if (!token) {
      setIncidents(null)
      setRelationships([])
      setLoading(false)
      return
    }

    try {
      const loadedIncidents = await fetchIncidents(token, {
        offset: 0,
        limit: 100,
      })
      setIncidents(loadedIncidents)
      void Promise.allSettled(
        loadedIncidents
          .slice(0, 8)
          .map((inc) => fetchIncidentRelationships(token, inc.id)),
      ).then((relResults) => {
        const deduped = new Map<string, RelationshipRead>()
        for (const result of relResults) {
          if (result.status === 'fulfilled') {
            for (const relationship of result.value) {
              deduped.set(relationship.id, relationship)
            }
          }
        }
        setRelationships(Array.from(deduped.values()))
      })
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onSessionExpired()
        setIncidents(null)
        return
      }
      setIncidents(null)
      setIncidentsError(
        err instanceof Error ? err.message : 'Failed to load incidents.',
      )
    } finally {
      setLoading(false)
    }
  }, [token, onSessionExpired])

  useEffect(() => {
    void loadOverview()
  }, [loadOverview])

  const recentIncidents = incidents ? incidents.slice(0, 8) : []
  const openIncidentCount =
    incidents?.filter((incident) => incident.status === 'open').length ?? null
  const highSeverityIncidentCount =
    incidents?.filter((incident) => incident.severity === 'high').length ?? null

  const orbitalTimelineData = useMemo<TimelineItem[]>(() => {
    if (!incidents || incidents.length === 0) return []
    const slice = incidents.slice(0, 8)
    const indexById = new Map<string, number>()
    slice.forEach((inc, idx) => indexById.set(inc.id, idx + 1))

    return slice.map((inc, idx) => {
      const nodeId = idx + 1
      const relatedIds = new Set<number>()
      for (const rel of relationships) {
        if (rel.source_incident_id === inc.id) {
          const targetIdx = indexById.get(rel.target_incident_id)
          if (targetIdx) relatedIds.add(targetIdx)
        } else if (rel.target_incident_id === inc.id) {
          const srcIdx = indexById.get(rel.source_incident_id)
          if (srcIdx) relatedIds.add(srcIdx)
        }
      }

      const mappedStatus: TimelineItem['status'] =
        inc.status === 'closed'
          ? 'completed'
          : inc.status === 'investigating'
            ? 'in-progress'
            : 'pending'

      return {
        id: nodeId,
        title:
          inc.title.length > 26 ? `${inc.title.slice(0, 24)}…` : inc.title,
        date: formatTimestamp(inc.created_at),
        content: inc.description,
        category: `${inc.severity.toUpperCase()} · ${inc.status.toUpperCase()}`,
        icon:
          inc.status === 'investigating'
            ? SearchCheck
            : inc.memory_status === 'retained'
              ? BrainCircuit
              : ShieldAlert,
        relatedIds: Array.from(relatedIds),
        status: mappedStatus,
        energy: Math.min(100, Math.max(20, inc.evidence.length * 25)),
        metricLabel: 'Evidence & Memory',
        metricValue: `${inc.evidence.length} items · ${inc.memory_status}`,
      }
    })
  }, [incidents, relationships])

  const incidentCadence = useMemo(() => {
    if (!incidents || incidents.length === 0) {
      return { values: [] as number[], labels: [] as string[] }
    }
    const countsByDay = new Map<string, number>()
    for (const inc of [...incidents].reverse()) {
      const day = new Date(inc.created_at).toLocaleDateString(undefined, {
        month: 'short',
        day: 'numeric',
      })
      countsByDay.set(day, (countsByDay.get(day) ?? 0) + 1)
    }
    return {
      labels: Array.from(countsByDay.keys()),
      values: Array.from(countsByDay.values()),
    }
  }, [incidents])
  const hindsightStatusLabel =
    healthReady?.dependencies?.hindsight?.status ??
    (backendReachable === false ? 'offline' : 'not checked')
  const databaseStatus =
    healthReady?.dependencies?.database?.status ??
    healthReady?.dependencies?.postgres?.status ??
    null

  return (
    <div className="space-y-6">
      {/* Top toolbar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-sm text-slate-400">
            {user
              ? `Tenant overview for ${user.email} (${user.role})`
              : 'Organization-isolated fraud investigation & Hindsight memory posture'}
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          {!token && (
            <button
              type="button"
              onClick={onOpenLogin}
              className="inline-flex items-center gap-2 rounded-lg border border-teal-500/40 bg-teal-500/15 px-3.5 py-2 text-xs font-medium text-teal-300 transition-colors hover:bg-teal-500/25"
            >
              <Lock className="h-3.5 w-3.5" />
              Sign In for Tenant Data
            </button>
          )}
          <button
            type="button"
            onClick={() => void loadOverview()}
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-800 bg-navy-900 px-3.5 py-2 text-xs font-medium text-slate-300 transition-colors hover:border-teal-500/35 hover:text-teal-300 disabled:opacity-50"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`}
            />
            Refresh
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {/* Total Incidents */}
        <div className="rounded-xl border border-slate-800/90 bg-navy-900/90 p-5 shadow-lg shadow-black/20">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
              Total Incidents
            </span>
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-teal-500/25 bg-teal-500/10 text-teal-400">
              <ShieldAlert className="h-4 w-4" />
            </div>
          </div>
          <p className="mt-3 text-2xl font-semibold tracking-tight text-slate-100">
            {incidents !== null ? incidents.length : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {token
              ? incidentsError
                ? 'Unable to query incidents'
                : 'Loaded from GET /api/incidents/'
              : 'Sign in required to load tenant incidents'}
          </p>
        </div>

        {/* Open incidents are derived from the tenant-scoped incident response. */}
        <div className="rounded-xl border border-slate-800/90 bg-navy-900/90 p-5 shadow-lg shadow-black/20">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
              Open Incidents
            </span>
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-800 bg-navy-850 text-slate-400">
              <SearchCheck className="h-4 w-4" />
            </div>
          </div>
          <p className="mt-3 text-2xl font-semibold tracking-tight text-slate-300">
            {openIncidentCount ?? '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Current status: open
          </p>
        </div>

        {/* High severity is also derived from the incident response. */}
        <div className="rounded-xl border border-slate-800/90 bg-navy-900/90 p-5 shadow-lg shadow-black/20">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
              High-Severity Incidents
            </span>
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-800 bg-navy-850 text-slate-400">
              <CheckCircle2 className="h-4 w-4" />
            </div>
          </div>
          <p className="mt-3 text-2xl font-semibold tracking-tight text-slate-300">
            {highSeverityIncidentCount ?? '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Severity: high
          </p>
        </div>

        {/* Hindsight Memory Status */}
        <div className="rounded-xl border border-slate-800/90 bg-navy-900/90 p-5 shadow-lg shadow-black/20">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
              Hindsight Memory
            </span>
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-teal-500/25 bg-teal-500/10 text-teal-400">
              <BrainCircuit className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-3 flex items-center gap-2.5">
            <span
              className={[
                'inline-flex items-center rounded-full border px-2.5 py-0.5 font-mono text-xs font-medium uppercase',
                memoryBadgeClass('not checked'),
              ].join(' ')}
            >
              Not checked
            </span>
          </div>
          <p className="mt-2 text-xs text-slate-500">
            Hindsight health is not checked during dashboard loading
          </p>
        </div>
      </div>

      {/* Main Content Grid */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        {/* Recent Incidents Table */}
        <div className="rounded-xl border border-slate-800/90 bg-navy-900/90 shadow-lg shadow-black/20 xl:col-span-2">
          <div className="flex items-center justify-between border-b border-slate-800/80 px-5 py-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-100">
                Recent Incidents
              </h2>
              <p className="text-xs text-slate-400">
                Latest tenant incidents ordered by creation time
              </p>
            </div>
            {incidents !== null && (
              <span className="font-mono text-xs text-slate-400">
                {recentIncidents.length} of {incidents.length}
              </span>
            )}
          </div>

          {!token ? (
            <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-teal-500/25 bg-teal-500/10 text-teal-400">
                <Lock className="h-5 w-5" />
              </div>
              <p className="mt-3 text-sm font-medium text-slate-200">
                Authentication required
              </p>
              <p className="mt-1 max-w-sm text-xs text-slate-400">
                Sign in with your organization credentials to load live incidents
                from the TrustLedger backend.
              </p>
              <button
                type="button"
                onClick={onOpenLogin}
                className="mt-4 inline-flex items-center gap-2 rounded-lg border border-teal-500/40 bg-teal-500/15 px-4 py-2 text-xs font-medium text-teal-300 transition-colors hover:bg-teal-500/25"
              >
                Sign In
              </button>
            </div>
          ) : incidentsError ? (
            <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
              <AlertCircle className="h-8 w-8 text-rose-400" />
              <p className="mt-3 text-sm font-medium text-slate-200">
                Unable to load incidents
              </p>
              <p className="mt-1 text-xs text-slate-400">{incidentsError}</p>
            </div>
          ) : incidents === null && loading ? (
            <div className="space-y-3 p-5">
              {[0, 1, 2].map((row) => (
                <div
                  key={row}
                  className="h-10 animate-pulse rounded-lg bg-navy-850"
                />
              ))}
            </div>
          ) : recentIncidents.length === 0 ? (
            <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
              <ShieldAlert className="h-8 w-8 text-slate-500" />
              <p className="mt-3 text-sm font-medium text-slate-200">
                No incidents recorded
              </p>
              <p className="mt-1 max-w-sm text-xs text-slate-400">
                This organization has no incidents yet. New incidents created via{' '}
                <code className="font-mono text-teal-300">POST /api/incidents/</code>{' '}
                will appear here.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-800/80 font-mono text-[11px] uppercase tracking-wider text-slate-500">
                    <th className="px-5 py-3 font-medium">Incident</th>
                    <th className="px-4 py-3 font-medium">Severity</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium">Evidence</th>
                    <th className="px-4 py-3 font-medium">Memory</th>
                    <th className="px-5 py-3 text-right font-medium">Created</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {recentIncidents.map((incident) => (
                    <tr
                      key={incident.id}
                      className="transition-colors hover:bg-navy-850/70"
                    >
                      <td className="px-5 py-3.5">
                        <p className="font-medium text-slate-100">
                          {incident.title}
                        </p>
                        <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                          {incident.incident_type}
                        </p>
                      </td>
                      <td className="px-4 py-3.5">
                        <span
                          className={[
                            'inline-flex rounded-full border px-2.5 py-0.5 font-mono text-[11px] uppercase',
                            severityBadgeClass(incident.severity),
                          ].join(' ')}
                        >
                          {incident.severity}
                        </span>
                      </td>
                      <td className="px-4 py-3.5">
                        <span
                          className={[
                            'inline-flex rounded-full border px-2.5 py-0.5 font-mono text-[11px] uppercase',
                            statusBadgeClass(incident.status),
                          ].join(' ')}
                        >
                          {incident.status}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 font-mono text-xs text-slate-300">
                        {incident.evidence.length}
                      </td>
                      <td className="px-4 py-3.5">
                        <span
                          className={[
                            'inline-flex rounded-full border px-2.5 py-0.5 font-mono text-[11px]',
                            memoryBadgeClass(incident.memory_status),
                          ].join(' ')}
                        >
                          {incident.memory_status}
                        </span>
                      </td>
                      <td className="px-5 py-3.5 text-right font-mono text-xs text-slate-400">
                        {formatTimestamp(incident.created_at)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Right Column: Investigation Activity & Hindsight Status */}
        <div className="space-y-6">
          {/* Recent Investigation Activity */}
          <div className="rounded-xl border border-slate-800/90 bg-navy-900/90 shadow-lg shadow-black/20">
            <div className="flex items-center justify-between border-b border-slate-800/80 px-5 py-4">
              <div>
                <h2 className="text-sm font-semibold text-slate-100">
                  Recent Investigation Activity
                </h2>
                <p className="text-xs text-slate-400">
                  Analysis runs &amp; verification events
                </p>
              </div>
              <Activity className="h-4 w-4 text-slate-500" />
            </div>

            <div className="flex flex-col items-center justify-center px-5 py-9 text-center">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-800 bg-navy-850 text-slate-400">
                <SearchCheck className="h-5 w-5" />
              </div>
              <p className="mt-3 text-sm font-medium text-slate-200">
                Activity feed unavailable
              </p>
              <p className="mt-1 text-xs text-slate-400">
                The backend currently exposes individual investigation lookups (
                <code className="font-mono text-teal-300">
                  GET /api/investigations/&#123;id&#125;
                </code>
                ) without a list or activity endpoint.
              </p>
            </div>
          </div>

          {/* Hindsight Memory Status Detail */}
          <div className="rounded-xl border border-slate-800/90 bg-navy-900/90 shadow-lg shadow-black/20">
            <div className="flex items-center justify-between border-b border-slate-800/80 px-5 py-4">
              <div>
                <h2 className="text-sm font-semibold text-slate-100">
                  Hindsight Memory Status
                </h2>
                <p className="text-xs text-slate-400">
                  Hindsight health is checked when memory features run
                </p>
              </div>
              <BrainCircuit className="h-4 w-4 text-teal-400" />
            </div>

            <div className="divide-y divide-slate-800/60 px-5 py-2 text-xs">
              <div className="flex items-center justify-between py-3">
                <span className="text-slate-400">Hindsight Service</span>
                <span
                  className={[
                    'inline-flex rounded-full border px-2.5 py-0.5 font-mono text-[11px] uppercase',
                    memoryBadgeClass(hindsightStatusLabel),
                  ].join(' ')}
                >
                  {hindsightStatusLabel}
                </span>
              </div>

              <div className="flex items-center justify-between py-3">
                <span className="text-slate-400">Organization Bank</span>
                <span
                  className={[
                    'inline-flex rounded-full border px-2.5 py-0.5 font-mono text-[11px] uppercase',
                    memoryBadgeClass('not checked'),
                  ].join(' ')}
                >
                  Not checked
                </span>
              </div>

              <div className="flex items-center justify-between py-3">
                <span className="text-slate-400">API Version</span>
                <span className="font-mono text-slate-200">
                  —
                </span>
              </div>

              <div className="flex items-center justify-between py-3">
                <span className="inline-flex items-center gap-1.5 text-slate-400">
                  <Database className="h-3.5 w-3.5 text-slate-500" />
                  Database
                </span>
                <span
                  className={[
                    'inline-flex rounded-full border px-2.5 py-0.5 font-mono text-[11px] uppercase',
                    memoryBadgeClass(databaseStatus ?? 'unknown'),
                  ].join(' ')}
                >
                  {databaseStatus ?? (backendReachable === false ? 'offline' : '—')}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Radial Orbital Timeline: Real Tenant Incident & Relationship Orbit */}
      <div className="rounded-xl border border-slate-800/90 bg-navy-900/90 p-5 shadow-lg shadow-black/20">
        <div className="mb-4 flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-100">
              Incident &amp; Investigation Orbit
            </h2>
            <p className="text-xs text-slate-400">
              Interactive orbital view of live tenant incidents and persisted
              relationships (click any node to inspect)
            </p>
          </div>
          <span className="font-mono text-xs text-teal-400">
            {orbitalTimelineData.length} active nodes
          </span>
        </div>

        <RadialOrbitalTimeline
          timelineData={orbitalTimelineData}
          emptyMessage={
            token
              ? 'No incidents recorded for this organization yet.'
              : 'Sign in with your organization credentials to load live incident activity into the orbital timeline.'
          }
        />
      </div>

      {/* Hindsight Memory Lifecycle Showcase */}
      <InkOrbitFeatures
        theme="dark"
        brand="TRUSTLEDGER"
        insights={{
          title: 'Tenant Incident Activity',
          description:
            'Observed incident volume grouped by date from GET /api/incidents/.',
          values: incidentCadence.values,
          labels: incidentCadence.labels,
        }}
      />
    </div>
  )
}

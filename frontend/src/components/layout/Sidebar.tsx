import { useEffect, useState } from 'react'
import { ChevronLeft, ChevronRight, Shield, X } from 'lucide-react'
import { fetchHealthReady, readinessFromApiError } from '../../lib/api'
import type { HealthReadyResponse } from '../../types/api'
import { NAV_ITEMS, type NavSectionId } from '../../types/navigation'

interface SidebarProps {
  activeSection: NavSectionId
  onSelectSection: (section: NavSectionId) => void
  collapsed: boolean
  onToggleCollapse: () => void
  mobileOpen: boolean
  onCloseMobile: () => void
}

export function Sidebar({
  activeSection,
  onSelectSection,
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const [healthReady, setHealthReady] = useState<HealthReadyResponse | null>(
    null,
  )

  useEffect(() => {
    let cancelled = false
    const refreshHealth = async () => {
      try {
        const response = await fetchHealthReady()
        if (!cancelled) setHealthReady(response)
      } catch (error) {
        if (!cancelled) setHealthReady(readinessFromApiError(error))
      }
    }

    void refreshHealth()
    const interval = window.setInterval(() => void refreshHealth(), 30_000)
    return () => {
      cancelled = true
      window.clearInterval(interval)
    }
  }, [])

  const handleSelect = (id: NavSectionId) => {
    onSelectSection(id)
    onCloseMobile()
  }

  const unavailableServices: string[] = []
  if (
    healthReady &&
    healthReady.dependencies.database?.status !== 'ok' &&
    healthReady.dependencies.postgres?.status !== 'ok'
  ) {
    unavailableServices.push('Database unavailable')
  }
  if (healthReady?.dependencies.hindsight?.status === 'unavailable') {
    unavailableServices.push('Hindsight unavailable')
  }
  const databaseReady =
    healthReady?.dependencies.database?.status === 'ok' ||
    healthReady?.dependencies.postgres?.status === 'ok'
  const hindsightChecked =
    healthReady?.dependencies.hindsight?.status === 'ok'
  const serviceStatusLabel =
    !healthReady
      ? 'Service health unavailable'
      : unavailableServices.length > 0
        ? unavailableServices.join(' · ')
        : hindsightChecked
          ? 'Services healthy'
          : databaseReady
            ? 'Database ready · Hindsight not checked'
            : 'Services degraded'
  const statusDotClass =
    !healthReady || !databaseReady
      ? 'bg-rose-400 shadow-[0_0_8px_rgba(251,113,133,0.7)]'
      : healthReady.status === 'ready' && hindsightChecked
        ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.85)]'
        : 'bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.7)]'

  const sidebarContent = (
    <div className="flex h-full flex-col border-r border-white/10 bg-[#09090c]">
      {/* Brand header */}
      <div className="flex h-16 items-center justify-between border-b border-white/10 px-4">
        <div className="flex items-center gap-3 overflow-hidden">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-indigo-400/35 bg-indigo-500/15 text-indigo-400 shadow-[0_0_16px_rgba(99,102,241,0.22)]">
            <Shield className="h-5 w-5" />
          </div>
          {!collapsed && (
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold tracking-wide text-white">
                TRUSTLEDGER
              </p>
              <p className="truncate font-mono text-[10px] uppercase tracking-widest text-indigo-400/90">
                Fraud &amp; Memory Ops
              </p>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation"
          className="rounded-md p-1.5 text-neutral-400 hover:bg-white/10 hover:text-white lg:hidden"
        >
          <X className="h-5 w-5" />
        </button>

        <button
          type="button"
          onClick={onToggleCollapse}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          className="hidden rounded-md p-1.5 text-neutral-400 transition-colors hover:bg-white/10 hover:text-indigo-300 lg:inline-flex"
        >
          {collapsed ? (
            <ChevronRight className="h-4 w-4" />
          ) : (
            <ChevronLeft className="h-4 w-4" />
          )}
        </button>
      </div>

      {/* Navigation items */}
      <nav aria-label="Primary" className="flex-1 space-y-1.5 overflow-y-auto px-3 py-4">
        {!collapsed && (
          <p className="px-3 pb-1.5 font-mono text-[10px] font-medium uppercase tracking-widest text-neutral-500">
            Workspace
          </p>
        )}
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon
          const isActive = item.id === activeSection
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelect(item.id)}
              title={collapsed ? item.label : undefined}
              aria-current={isActive ? 'page' : undefined}
              className={[
                'group relative flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-medium transition-all',
                collapsed ? 'justify-center px-2' : '',
                isActive
                  ? 'border border-indigo-400/30 bg-indigo-500/15 text-white shadow-[inset_0_0_14px_rgba(99,102,241,0.12)]'
                  : 'border border-transparent text-neutral-400 hover:border-white/10 hover:bg-white/5 hover:text-white',
              ].join(' ')}
            >
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute inset-y-1.5 left-0 w-0.5 rounded-r bg-indigo-400"
                />
              )}
              <Icon
                className={[
                  'h-4 w-4 shrink-0 transition-colors',
                  isActive
                    ? 'text-indigo-400'
                    : 'text-neutral-400 group-hover:text-indigo-300',
                ].join(' ')}
              />
              {!collapsed && <span className="truncate">{item.label}</span>}
            </button>
          )
        })}
      </nav>

      {/* Footer status */}
      <div className="border-t border-white/10 p-3">
        <div
          title={serviceStatusLabel}
          className={[
            'flex items-center gap-2.5 rounded-lg border border-white/10 bg-black/70 px-3 py-2',
            collapsed ? 'justify-center px-2' : '',
          ].join(' ')}
        >
          <span
            aria-hidden="true"
            className={`h-2 w-2 shrink-0 rounded-full ${statusDotClass}`}
          />
          {!collapsed && (
            <div className="min-w-0">
              <p className="truncate text-xs font-medium text-neutral-200">
                Tenant Isolated
              </p>
              <p className="truncate font-mono text-[10px] text-neutral-500">
                {serviceStatusLabel}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  )

  return (
    <>
      <aside
        className={[
          'hidden shrink-0 transition-all duration-200 lg:block',
          collapsed ? 'w-20' : 'w-64',
        ].join(' ')}
      >
        {sidebarContent}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            aria-hidden="true"
            onClick={onCloseMobile}
            className="fixed inset-0 bg-black/80 backdrop-blur-xs"
          />
          <aside className="relative z-10 w-64 max-w-[80vw] shadow-2xl">
            {sidebarContent}
          </aside>
        </div>
      )}
    </>
  )
}

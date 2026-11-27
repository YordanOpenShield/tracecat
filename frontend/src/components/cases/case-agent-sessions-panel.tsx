"use client"

import {
  CheckCircle2Icon,
  CircleDashedIcon,
  CirclePauseIcon,
  LoaderCircleIcon,
  type LucideIcon,
  XCircleIcon,
} from "lucide-react"
import { memo, useState } from "react"
import { useScopeCheck } from "@/components/auth/scope-guard"
import { InboxChat } from "@/components/inbox/inbox-chat"
import { Spinner } from "@/components/loading/spinner"
import { UpdatedAtTimestamp } from "@/components/timestamps"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { useEntitlements } from "@/hooks/use-entitlements"
import { useCaseAgentSessions } from "@/hooks/use-inbox"
import {
  type AgentStatusTone,
  type InboxSessionItem,
  isLiveAgentStatus,
} from "@/lib/agents"
import { cn } from "@/lib/utils"

/** Props for {@link CaseAgentSessionsPanel}. */
export interface CaseAgentSessionsPanelProps {
  caseId: string
  workspaceId: string
  /** Embedded (chat artifact): the list stacks above the transcript. */
  embedded?: boolean
}

interface StatusIconConfig {
  icon: LucideIcon
  className: string
}

const STATUS_ICONS: Record<AgentStatusTone, StatusIconConfig> = {
  warning: { icon: CirclePauseIcon, className: "text-primary" },
  danger: { icon: XCircleIcon, className: "text-red-600" },
  success: { icon: CheckCircle2Icon, className: "text-green-600" },
  info: { icon: LoaderCircleIcon, className: "text-muted-foreground" },
  neutral: { icon: CircleDashedIcon, className: "text-muted-foreground" },
}

function getSessionTitle(session: InboxSessionItem): string {
  return (
    session.parent_workflow?.alias ||
    session.parent_workflow?.title ||
    session.title
  )
}

function PanelMessage({ children }: { children: React.ReactNode }) {
  return (
    <p className="p-4 text-sm text-muted-foreground lg:px-6" role="status">
      {children}
    </p>
  )
}

interface CaseAgentSessionRowProps {
  session: InboxSessionItem
  selected: boolean
  onSelect: (sessionId: string) => void
}

/**
 * One session in the list. Memoized so the list's background refresh and a
 * selection change re-render only the rows whose props changed.
 */
const CaseAgentSessionRow = memo(function CaseAgentSessionRow({
  session,
  selected,
  onSelect,
}: CaseAgentSessionRowProps) {
  const isLive = isLiveAgentStatus(session.derivedStatus)
  const statusConfig = STATUS_ICONS[session.statusTone] ?? STATUS_ICONS.neutral
  const StatusIcon = isLive ? LoaderCircleIcon : statusConfig.icon

  return (
    <li>
      <button
        type="button"
        aria-current={selected ? "true" : undefined}
        onClick={() => onSelect(session.id)}
        className={cn(
          "flex h-9 w-full min-w-0 items-center gap-2 rounded-md px-2 text-left transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ring",
          selected && "bg-muted font-medium"
        )}
      >
        <StatusIcon
          aria-label={session.statusLabel}
          className={cn(
            "size-3.5 shrink-0",
            statusConfig.className,
            isLive && "animate-spin"
          )}
        />
        <span className="min-w-0 flex-1 truncate text-sm">
          {getSessionTitle(session)}
        </span>
        {session.pendingApprovalCount > 0 && (
          <Badge
            variant="secondary"
            className="h-5 shrink-0 px-1.5 py-0 text-[10px] font-normal"
          >
            {session.pendingApprovalCount}
          </Badge>
        )}
        <UpdatedAtTimestamp updatedAt={session.updated_at} />
      </button>
    </li>
  )
})

/**
 * The case's Agent sessions panel: every agent session associated with the
 * case in a list, newest activity first, beside the selected transcript.
 * Fills its parent, which must give it a height.
 */
export function CaseAgentSessionsPanel({
  caseId,
  workspaceId,
  embedded = false,
}: CaseAgentSessionsPanelProps) {
  const canReadInbox = useScopeCheck("inbox:read")
  const { hasEntitlement, isLoading: entitlementsLoading } = useEntitlements()
  const entitled = hasEntitlement("case_addons")
  const enabled = canReadInbox === true && entitled

  const { sessions, isLoading, error, hasMore, isLoadingMore, loadMore } =
    useCaseAgentSessions({ caseId, workspaceId, enabled })

  // Only the selected transcript is mounted, so one chat stream is alive at
  // a time. Until the user picks one, the newest session is shown.
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const selectedSession =
    sessions.find((session) => session.id === selectedId) ?? sessions[0]

  if (entitlementsLoading || canReadInbox === undefined || isLoading) {
    return (
      <div className="p-4 lg:px-6" aria-busy="true">
        <Skeleton className="h-5 w-48" />
      </div>
    )
  }
  if (!entitled) {
    return (
      <PanelMessage>
        Agent sessions on cases are available on Enterprise.
      </PanelMessage>
    )
  }
  if (!canReadInbox) {
    return (
      <PanelMessage>
        Your role cannot view agent sessions in this workspace.
      </PanelMessage>
    )
  }
  if (error) {
    return <PanelMessage>Agent sessions could not be loaded.</PanelMessage>
  }
  if (!selectedSession) {
    return <PanelMessage>No agent sessions for this case yet.</PanelMessage>
  }

  return (
    <div className={cn("flex h-full min-h-0", embedded && "flex-col")}>
      <nav
        aria-label="Agent sessions"
        className={cn(
          "shrink-0 overflow-y-auto p-2",
          embedded ? "max-h-40 border-b" : "w-72 max-w-[40%] border-r"
        )}
      >
        <ul className="flex flex-col gap-0.5">
          {sessions.map((session) => (
            <CaseAgentSessionRow
              key={session.id}
              session={session}
              selected={session.id === selectedSession.id}
              onSelect={setSelectedId}
            />
          ))}
        </ul>
        {hasMore && (
          <Button
            variant="ghost"
            size="sm"
            className="mt-1 h-7 text-xs text-muted-foreground"
            onClick={loadMore}
            disabled={isLoadingMore}
          >
            {isLoadingMore && <Spinner className="mr-1.5 size-3" />}
            Show more
          </Button>
        )}
      </nav>
      <div className="min-h-0 min-w-0 flex-1">
        <InboxChat session={selectedSession} />
      </div>
    </div>
  )
}

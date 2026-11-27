"use client"

import {
  CheckCircle2Icon,
  ChevronRightIcon,
  CircleDashedIcon,
  CirclePauseIcon,
  LoaderCircleIcon,
  type LucideIcon,
  XCircleIcon,
} from "lucide-react"
import { memo, useCallback, useState } from "react"
import { useScopeCheck } from "@/components/auth/scope-guard"
import { CASE_PANEL_ACTION_BOX_CLASS } from "@/components/cases/case-task-fields"
import { InboxChat } from "@/components/inbox/inbox-chat"
import { Spinner } from "@/components/loading/spinner"
import { RowTimestamps } from "@/components/timestamps"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import UserAvatar from "@/components/user-avatar"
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
  /** Embedded (chat artifact) density: rows drop their secondary metadata. */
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
    <p className="px-1 text-sm text-muted-foreground" role="status">
      {children}
    </p>
  )
}

interface CaseAgentSessionRowProps {
  session: InboxSessionItem
  expanded: boolean
  embedded: boolean
  onToggle: (sessionId: string) => void
}

/**
 * One session: a summary row that expands into its transcript. Memoized so
 * the list's background refresh and a neighbor's toggle leave it untouched.
 */
const CaseAgentSessionRow = memo(function CaseAgentSessionRow({
  session,
  expanded,
  embedded,
  onToggle,
}: CaseAgentSessionRowProps) {
  const isLive = isLiveAgentStatus(session.derivedStatus)
  const statusConfig = STATUS_ICONS[session.statusTone] ?? STATUS_ICONS.neutral
  const StatusIcon = isLive ? LoaderCircleIcon : statusConfig.icon
  const transcriptId = `case-agent-session-${session.id}`

  return (
    <li>
      <button
        type="button"
        aria-expanded={expanded}
        aria-controls={transcriptId}
        onClick={() => onToggle(session.id)}
        className={cn(
          "flex h-9 w-full min-w-0 items-center gap-2 rounded-md px-2 text-left transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ring",
          expanded && "bg-muted/60"
        )}
      >
        <ChevronRightIcon
          className={cn(
            "size-3.5 shrink-0 text-muted-foreground transition-transform",
            expanded && "rotate-90"
          )}
        />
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
            {session.pendingApprovalCount} to review
          </Badge>
        )}
        {!embedded && session.created_by && (
          <UserAvatar
            email={session.created_by.email}
            firstName={session.created_by.first_name}
            className="size-5 shrink-0"
            fallbackClassName="text-[9px]"
          />
        )}
        <RowTimestamps
          createdAt={session.created_at}
          updatedAt={session.updated_at}
        />
      </button>
      {/* The transcript mounts only while expanded: it owns a chat stream
          and several queries, so collapsed rows must cost nothing. */}
      {expanded && (
        <div
          id={transcriptId}
          className="mx-2 mb-2 mt-1 h-[32rem] max-h-[70vh] overflow-hidden rounded-md border border-border/60 bg-background"
        >
          <InboxChat session={session} />
        </div>
      )}
    </li>
  )
})

/**
 * The case's Agent sessions panel: every agent session associated with the
 * case, newest activity first, each expandable into its transcript.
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

  // One transcript open at a time keeps a single chat stream alive.
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const handleToggle = useCallback((sessionId: string) => {
    setExpandedId((current) => (current === sessionId ? null : sessionId))
  }, [])

  if (entitlementsLoading || canReadInbox === undefined || isLoading) {
    return (
      // As tall as the empty message, so a case without sessions does not
      // shift the content below when the request settles.
      <div className="px-1" aria-busy="true">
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
  if (sessions.length === 0) {
    return <PanelMessage>No agent sessions for this case yet.</PanelMessage>
  }

  return (
    <div className="flex flex-col gap-2">
      <ul className={cn(CASE_PANEL_ACTION_BOX_CLASS, "flex flex-col gap-0.5")}>
        {sessions.map((session) => (
          <CaseAgentSessionRow
            key={session.id}
            session={session}
            expanded={session.id === expandedId}
            embedded={embedded}
            onToggle={handleToggle}
          />
        ))}
      </ul>
      {hasMore && (
        <Button
          variant="ghost"
          size="sm"
          className="h-7 self-start text-xs text-muted-foreground"
          onClick={loadMore}
          disabled={isLoadingMore}
        >
          {isLoadingMore && <Spinner className="mr-1.5 size-3" />}
          Show more
        </Button>
      )}
    </div>
  )
}

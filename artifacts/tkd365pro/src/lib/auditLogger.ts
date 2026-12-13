'use client';

import { createClient } from '@/lib/supabase/client';

export type AuditActionType =
  | 'permission_changed' |'template_edited' |'credential_generated' |'content_published' |'user_created' |'user_deleted' |'role_assigned' |'settings_changed';

export type AuditSeverity = 'info' | 'warning' | 'critical';

export interface AuditEventPayload {
  action_type: AuditActionType;
  severity: AuditSeverity;
  actor_name: string;
  actor_email: string;
  actor_role: string;
  target: string;
  description: string;
  ip_address?: string;
  metadata?: Record<string, string>;
}

/**
 * Logs an admin audit event to Supabase.
 * Call this from any admin action that should be tracked.
 */
export async function logAuditEvent(payload: AuditEventPayload): Promise<void> {
  try {
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();

    const { error } = await supabase.from('admin_audit_events').insert({
      action_type: payload.action_type,
      severity: payload.severity,
      actor_id: user?.id ?? null,
      actor_name: payload.actor_name,
      actor_email: payload.actor_email,
      actor_role: payload.actor_role,
      target: payload.target,
      description: payload.description,
      ip_address: payload.ip_address ?? '',
      metadata: payload.metadata ?? {},
    });

    if (error) {
      console.error('[AuditLogger] Failed to log event:', error.message);
    }
  } catch (err: any) {
    console.error('[AuditLogger] Unexpected error:', err?.message);
  }
}

// ─── Convenience helpers ──────────────────────────────────────────────────────

export function logPermissionChange(
  actor: { name: string; email: string; role: string },
  target: string,
  description: string,
  metadata?: Record<string, string>
) {
  return logAuditEvent({
    action_type: 'permission_changed',
    severity: 'critical',
    actor_name: actor.name,
    actor_email: actor.email,
    actor_role: actor.role,
    target,
    description,
    metadata,
  });
}

export function logTemplateEdit(
  actor: { name: string; email: string; role: string },
  target: string,
  description: string,
  metadata?: Record<string, string>
) {
  return logAuditEvent({
    action_type: 'template_edited',
    severity: 'info',
    actor_name: actor.name,
    actor_email: actor.email,
    actor_role: actor.role,
    target,
    description,
    metadata,
  });
}

export function logCredentialGeneration(
  actor: { name: string; email: string; role: string },
  target: string,
  description: string,
  metadata?: Record<string, string>
) {
  return logAuditEvent({
    action_type: 'credential_generated',
    severity: 'warning',
    actor_name: actor.name,
    actor_email: actor.email,
    actor_role: actor.role,
    target,
    description,
    metadata,
  });
}

export function logContentPublished(
  actor: { name: string; email: string; role: string },
  target: string,
  description: string,
  metadata?: Record<string, string>
) {
  return logAuditEvent({
    action_type: 'content_published',
    severity: 'info',
    actor_name: actor.name,
    actor_email: actor.email,
    actor_role: actor.role,
    target,
    description,
    metadata,
  });
}

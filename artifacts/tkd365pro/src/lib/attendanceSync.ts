import type { CompetitionDayOfflineAttendanceAction } from './competitionDayOfflineAttendance';

export class OfflineAttendanceConflictError extends Error {
  constructor(message = 'Le pointage a changé sur le serveur. La valeur locale reste conservée.') {
    super(message);
    this.name = 'OfflineAttendanceConflictError';
  }
}
type AttendanceRpc = {rpc: (name: string, args: Record<string, unknown>) => PromiseLike<{data: unknown; error: {message?:string;code?:string}|null}>};
export function attendanceCanResume(action: CompetitionDayOfflineAttendanceAction): boolean {
  return action.state === 'pending' || action.state === 'failed' || action.state === 'syncing';
}
/** A persisted action always uses its original actor, ID and baseline.
 * Only the atomic server receipt can acknowledge a successful mutation. */
export async function syncAttendanceViaRpc(client: AttendanceRpc, action: CompetitionDayOfflineAttendanceAction): Promise<string> {
  const {data,error}=await client.rpc('phase38_sync_attendance',{
    p_actor:action.userId,p_action:action.id,p_competition:action.competitionId,
    p_participant:action.participantId,p_source:action.source,p_discipline:action.discipline,
    p_status:action.status,p_base_exists:action.baseExists,p_base_status:action.baseStatus,p_base_marked_at:action.baseMarkedAt,
  });
  if(error) {
    if(error.code==='23505') throw new OfflineAttendanceConflictError();
    throw new Error('Le serveur n’a pas confirmé le pointage. Action locale conservée.');
  }
  if(data && typeof data==='object' && 'status' in data) {
    if(data.status==='conflict') throw new OfflineAttendanceConflictError();
    if(data.status==='applied' && 'marked_at' in data && typeof data.marked_at==='string' && Number.isFinite(Date.parse(data.marked_at))
      && 'attendance_status' in data && data.attendance_status===action.status) return data.marked_at;
  }
  throw new Error('Réponse de pointage non vérifiée. Action locale conservée.');
}

// @ts-nocheck -- ported as-is from the original Next.js app (which built with ignoreBuildErrors)
'use server';
import { NextRequest, NextResponse } from '../../../next-server';
import { createClient } from '../../../supabaseServer';

/**
 * POST /api/competition/auto-advance-status
 *
 * Automatically advances competition phases when:
 *   1. Phase deadline has expired, OR
 *   2. All prerequisite data for the next phase is complete
 *
 * Phases: registration (open) → draws → tatami → scoring → results → published
 *
 * Body (optional):
 *   { competition_id?: string, source?: string }
 *
 * - If competition_id is provided: advance only that competition
 * - If omitted: run batch advance for all auto-advance-enabled competitions
 */

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const { competition_id, source } = body as {
      competition_id?: string;
      source?: string;
    };

    const supabase = await createClient();

    // ── Single competition advance ────────────────────────────────────────────
    if (competition_id) {
      const { data, error } = await supabase.rpc('auto_advance_competition_phase', {
        p_competition_id: competition_id,
      });

      if (error) {
        console.error('[auto-advance-status] RPC error:', error);
        return NextResponse.json(
          { success: false, error: error.message },
          { status: 500 }
        );
      }

      const result = Array.isArray(data) ? data[0] : data;

      return NextResponse.json({
        success: true,
        source: source ?? 'api',
        competition_id,
        advanced: result?.advanced ?? false,
        from_phase: result?.from_phase,
        to_phase: result?.to_phase,
        reason: result?.reason,
      });
    }

    // ── Batch advance: all auto-advance-enabled competitions ──────────────────
    const { data: batchResults, error: batchError } = await supabase.rpc(
      'run_competition_auto_advance_batch'
    );

    if (batchError) {
      console.error('[auto-advance-status] Batch RPC error:', batchError);
      return NextResponse.json(
        { success: false, error: batchError.message },
        { status: 500 }
      );
    }

    const results = (batchResults ?? []) as Array<{
      competition_id: string;
      competition_name: string;
      advanced: boolean;
      from_phase: string;
      to_phase: string;
      reason: string;
    }>;

    const advanced = results.filter((r) => r.advanced);
    const skipped = results.filter((r) => !r.advanced);

    return NextResponse.json({
      success: true,
      source: source ?? 'api',
      processed: results.length,
      advanced_count: advanced.length,
      skipped_count: skipped.length,
      advanced,
      skipped,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    console.error('[auto-advance-status] Unexpected error:', message);
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

/**
 * GET /api/competition/auto-advance-status
 *
 * Returns auto-advance status and recent log for a competition.
 * Query params: competition_id (required)
 */
export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const competition_id = searchParams.get('competition_id');

    if (!competition_id) {
      return NextResponse.json(
        { success: false, error: 'competition_id query param is required' },
        { status: 400 }
      );
    }

    const supabase = await createClient();

    // Fetch workflow state with auto-advance fields
    const { data: state, error: stateError } = await supabase
      .from('competition_workflow_states')
      .select(
        'phase, auto_advance_enabled, phase_deadline, last_auto_advance_at, auto_advance_log'
      )
      .eq('competition_id', competition_id)
      .maybeSingle();

    if (stateError) {
      return NextResponse.json(
        { success: false, error: stateError.message },
        { status: 500 }
      );
    }

    // Fetch recent auto-advance log entries
    const { data: logEntries } = await supabase
      .from('competition_auto_advance_log')
      .select('*')
      .eq('competition_id', competition_id)
      .order('advanced_at', { ascending: false })
      .limit(20);

    return NextResponse.json({
      success: true,
      competition_id,
      auto_advance_enabled: state?.auto_advance_enabled ?? false,
      current_phase: state?.phase ?? 'draft',
      phase_deadline: state?.phase_deadline ?? null,
      last_auto_advance_at: state?.last_auto_advance_at ?? null,
      recent_log: logEntries ?? [],
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

/**
 * PATCH /api/competition/auto-advance-status
 *
 * Enable/disable auto-advance and set phase deadline for a competition.
 *
 * Body: {
 *   competition_id: string,
 *   auto_advance_enabled?: boolean,
 *   phase_deadline?: string | null,  // ISO timestamp
 * }
 */
export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json();
    const { competition_id, auto_advance_enabled, phase_deadline } = body as {
      competition_id: string;
      auto_advance_enabled?: boolean;
      phase_deadline?: string | null;
    };

    if (!competition_id) {
      return NextResponse.json(
        { success: false, error: 'competition_id is required' },
        { status: 400 }
      );
    }

    const supabase = await createClient();

    // Build update payload
    const updatePayload: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (auto_advance_enabled !== undefined) {
      updatePayload.auto_advance_enabled = auto_advance_enabled;
    }
    if (phase_deadline !== undefined) {
      updatePayload.phase_deadline = phase_deadline;
    }

    const { error: updateError } = await supabase
      .from('competition_workflow_states')
      .update(updatePayload)
      .eq('competition_id', competition_id);

    if (updateError) {
      return NextResponse.json(
        { success: false, error: updateError.message },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      competition_id,
      updated: updatePayload,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

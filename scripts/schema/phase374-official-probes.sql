-- Deliberate legacy bypass simulation: installed on otherwise empty local cluster
-- before the restrictive candidate policies, never on a real database.
CREATE POLICY phase374_simulated_legacy_referee ON public.referee_assignments FOR ALL TO authenticated USING(true) WITH CHECK(true);
CREATE POLICY phase374_simulated_legacy_judge ON public.judge_assignments FOR ALL TO authenticated USING(true) WITH CHECK(true);

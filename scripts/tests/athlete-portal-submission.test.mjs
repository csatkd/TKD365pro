import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  GENERIC_SUBMISSION_ERROR_MESSAGE,
  MISSING_ROW_ID_MESSAGE,
  submitAthletePortalRegistration,
} from "../../artifacts/tkd365pro/src/lib/athletePortalSubmission.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

const athleteProfile = {
  id: "athlete-uuid-1",
  licence_valid: true,
  medical_cert_valid: true,
};

const selectedComp = {
  id: "comp-uuid-1",
  name: "Open National Kyorugi",
  discipline: "Kyorugi",
  date_start: "2026-12-20",
  venue: "Palais des Sports",
  city: "Abidjan",
};

const selectedCategory = {
  id: "cat-uuid-1",
  name: "Seniors Hommes -68 kg",
  entry_fee: 10000,
  weight_class: "-68 kg",
};

function createSubmissionHarness(singleImpl) {
  const insertedPayloads = [];
  const submittingHistory = [];
  const toasts = [];
  let step = "review";
  let enrollmentRef = null;
  let setStepCalls = 0;
  let setEnrollmentRefCalls = 0;

  const supabase = {
    from(table) {
      assert.equal(table, "athlete_competition_entries");
      return {
        insert(payload) {
          insertedPayloads.push(payload);
          return {
            select(columns) {
              assert.equal(columns, "id");
              return {
                single: () => singleImpl(),
              };
            },
          };
        },
      };
    },
  };

  const callbacks = {
    setSubmitting(value) {
      submittingHistory.push(value);
    },
    setEnrollmentRef(ref) {
      setEnrollmentRefCalls += 1;
      enrollmentRef = ref;
    },
    setStep(nextStep) {
      setStepCalls += 1;
      step = nextStep;
    },
    showToast(message, type) {
      toasts.push({ message, type });
    },
  };

  return {
    supabase,
    callbacks,
    insertedPayloads,
    submittingHistory,
    toasts,
    getState: () => ({
      step,
      enrollmentRef,
      setStepCalls,
      setEnrollmentRefCalls,
    }),
  };
}

test("Supabase insert error surfaces error message, creates no fake reference, and keeps user on review step", async () => {
  const dbErrorMessage = "duplicate key value violates unique constraint";
  const harness = createSubmissionHarness(async () => ({
    data: null,
    error: { message: dbErrorMessage },
  }));

  const outcome = await submitAthletePortalRegistration({
    supabase: harness.supabase,
    athleteProfile,
    selectedComp,
    selectedCategory,
    selectedWeight: "-68 kg",
    selectedForm: "",
    submittedByRole: "athlete",
    submittedByUserId: "user-uuid-1",
    callbacks: harness.callbacks,
    now: () => "2026-12-16T10:00:00.000Z",
  });

  assert.deepEqual(outcome, {
    ok: false,
    step: "review",
    enrollmentRef: null,
    errorMessage: dbErrorMessage,
  });
  assert.deepEqual(harness.toasts, [{ message: dbErrorMessage, type: "error" }]);
  assert.deepEqual(harness.submittingHistory, [true, false]);
  assert.deepEqual(harness.getState(), {
    step: "review",
    enrollmentRef: null,
    setStepCalls: 0,
    setEnrollmentRefCalls: 0,
  });
});

test("Supabase insert error without message falls back to generic error and stays on review step", async () => {
  const harness = createSubmissionHarness(async () => ({
    data: null,
    error: { message: "   " },
  }));

  const outcome = await submitAthletePortalRegistration({
    supabase: harness.supabase,
    athleteProfile,
    selectedComp,
    selectedCategory,
    selectedWeight: "-68 kg",
    selectedForm: "",
    callbacks: harness.callbacks,
  });

  assert.equal(outcome.ok, false);
  assert.equal(outcome.enrollmentRef, null);
  assert.equal(outcome.step, "review");
  assert.equal(outcome.errorMessage, GENERIC_SUBMISSION_ERROR_MESSAGE);
  assert.deepEqual(harness.toasts, [
    { message: GENERIC_SUBMISSION_ERROR_MESSAGE, type: "error" },
  ]);
  assert.equal(harness.getState().step, "review");
  assert.equal(harness.getState().enrollmentRef, null);
  assert.deepEqual(harness.submittingHistory, [true, false]);
});

for (const [label, response] of [
  ["null data", { data: null, error: null }],
  ["missing id property", { data: {}, error: null }],
  ["blank id string", { data: { id: "   " }, error: null }],
]) {
  test(`missing returned row id (${label}) surfaces error, creates no fake reference, and stays on review step`, async () => {
    const harness = createSubmissionHarness(async () => response);

    const outcome = await submitAthletePortalRegistration({
      supabase: harness.supabase,
      athleteProfile,
      selectedComp,
      selectedCategory,
      selectedWeight: "-68 kg",
      selectedForm: "",
      callbacks: harness.callbacks,
    });

    assert.deepEqual(outcome, {
      ok: false,
      step: "review",
      enrollmentRef: null,
      errorMessage: MISSING_ROW_ID_MESSAGE,
    });
    assert.deepEqual(harness.toasts, [
      { message: MISSING_ROW_ID_MESSAGE, type: "error" },
    ]);
    assert.deepEqual(harness.submittingHistory, [true, false]);
    assert.deepEqual(harness.getState(), {
      step: "review",
      enrollmentRef: null,
      setStepCalls: 0,
      setEnrollmentRefCalls: 0,
    });
  });
}

test("successful insert uses the returned database id and transitions to the success step", async () => {
  const dbRowId = "8d91c6e4-2c2e-4f10-9a13-6b4f3d1d9a01";
  const harness = createSubmissionHarness(async () => ({
    data: { id: dbRowId },
    error: null,
  }));

  const outcome = await submitAthletePortalRegistration({
    supabase: harness.supabase,
    athleteProfile,
    selectedComp,
    selectedCategory,
    selectedWeight: "-68 kg",
    selectedForm: "",
    submittedByRole: "athlete",
    submittedByUserId: "user-uuid-1",
    callbacks: harness.callbacks,
    now: () => "2026-12-16T10:00:00.000Z",
  });

  assert.deepEqual(outcome, {
    ok: true,
    step: "success",
    enrollmentRef: dbRowId,
    errorMessage: null,
  });
  assert.doesNotMatch(outcome.enrollmentRef, /^REG-/);
  assert.deepEqual(harness.toasts, [
    { message: "Inscription soumise avec succès !", type: "success" },
  ]);
  assert.deepEqual(harness.submittingHistory, [true, false]);
  assert.deepEqual(harness.getState(), {
    step: "success",
    enrollmentRef: dbRowId,
    setStepCalls: 1,
    setEnrollmentRefCalls: 1,
  });
  assert.equal(harness.insertedPayloads.length, 1);
  assert.equal(harness.insertedPayloads[0].athlete_id, athleteProfile.id);
  assert.equal(harness.insertedPayloads[0].competition_id, selectedComp.id);
  assert.equal(harness.insertedPayloads[0].category_id, selectedCategory.id);
  assert.equal(harness.insertedPayloads[0].entry_fee, 11000);
  assert.equal(harness.insertedPayloads[0].fee_amount, 11000);
  assert.equal(harness.insertedPayloads[0].entry_status, "pending");
});

test("user remains on review after a failed insert and can retry to succeed", async () => {
  let attempt = 0;
  const dbRowId = "1a2b3c4d-5e6f-7080-9a0b-1c2d3e4f5a6b";
  const harness = createSubmissionHarness(async () => {
    attempt += 1;
    if (attempt === 1) {
      return { data: null, error: { message: "temporary database timeout" } };
    }
    return { data: { id: dbRowId }, error: null };
  });

  const firstAttempt = await submitAthletePortalRegistration({
    supabase: harness.supabase,
    athleteProfile,
    selectedComp,
    selectedCategory,
    selectedWeight: "-68 kg",
    selectedForm: "",
    callbacks: harness.callbacks,
  });

  assert.equal(firstAttempt.ok, false);
  assert.equal(harness.getState().step, "review");
  assert.equal(harness.getState().enrollmentRef, null);

  const secondAttempt = await submitAthletePortalRegistration({
    supabase: harness.supabase,
    athleteProfile,
    selectedComp,
    selectedCategory,
    selectedWeight: "-68 kg",
    selectedForm: "",
    callbacks: harness.callbacks,
  });

  assert.equal(secondAttempt.ok, true);
  assert.equal(harness.getState().step, "success");
  assert.equal(harness.getState().enrollmentRef, dbRowId);
  assert.deepEqual(harness.submittingHistory, [true, false, true, false]);
});

test("athlete competition portal page delegates handleSubmit to the tested helper with no fake REG- fallback", () => {
  const pageSource = readFileSync(
    path.join(root, "artifacts/tkd365pro/src/app/athlete-competition-portal/page.tsx"),
    "utf8",
  );
  assert.match(pageSource, /submitAthletePortalRegistration/);
  assert.doesNotMatch(pageSource, /REG-/);
});

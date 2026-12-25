import assert from "node:assert/strict";
import test from "node:test";
import {
  ALL_SEASONS,
  SOURCE_KEYS,
  buildFederalReport,
  toCsv,
} from "../../artifacts/tkd365pro/src/lib/federalReporting.ts";

const empty = () => Object.fromEntries(SOURCE_KEYS.map((key) => [key, []]));
const build = (sources, season = "2026") => buildFederalReport(sources, season, "2026-12-25");
const kpi = (report, id) => report.kpis.find((item) => item.id === id).value;
const rows = (report, id) => report.datasets.find((item) => item.id === id).rows;

test("seuls les résultats publiés d'une compétition officiellement publiée comptent", () => {
  const sources = empty();
  sources.competitions = [
    { id: "ok", name: "Open", date_start: "2026-03-01" },
    { id: "ko", name: "Coupe", date_start: "2026-04-01" },
  ];
  sources.workflows = [{ competition_id: "ok", phase: "published" }, { competition_id: "ko", phase: "results" }];
  const result = { category_name: "-58", event_type: "Kyorugi", athlete_name: "A", medal: "gold", publish_status: "published" };
  sources.finalResults = [
    { ...result, competition_id: "ok" },
    { ...result, competition_id: "ok", athlete_name: "Brouillon", publish_status: "draft" },
    { ...result, competition_id: "ko" },
  ];
  const poomsae = { competition_id: "ok", category_name: "Senior", athlete_name: "B", medal: "silver" };
  sources.poomsaeResults = [poomsae];
  sources.finalResults.push({ ...poomsae, event_type: "Poomsae", publish_status: "published" });

  const report = build(sources);
  assert.equal(kpi(report, "results"), 2);
  assert.equal(kpi(report, "medals"), 2);
  assert.equal(kpi(build(sources, "2025"), "results"), 0);
  assert.equal(kpi(build(sources, ALL_SEASONS), "results"), 2);
});

test("les montants excluent les annulations, les autres devises et les doublons", () => {
  const sources = empty();
  sources.participationFees = [
    { amount_due: 5000, amount_paid: 2000, payment_status: "en_attente", due_date: "2026-01-10" },
    { amount_due: 9000, amount_paid: 0, payment_status: "annulé", due_date: "2026-01-10" },
  ];
  sources.manualPayments = [
    { amount: 2000, currency: "XOF", status: "confirmed", participation_fee_id: "f1", payment_date: "2026-01-11" },
    { amount: 700, currency: "XOF", status: "confirmed", payment_date: "2026-01-11" },
    { amount: 999, currency: "XOF", status: "rejected", payment_date: "2026-01-11" },
    { amount: 150, currency: "TND", status: "confirmed", payment_date: "2026-01-11" },
  ];
  const report = build(sources);
  assert.equal(kpi(report, "billed"), 5000);
  assert.equal(kpi(report, "collected"), 2700);
  assert.equal(kpi(report, "outstanding"), 3000);
  assert.equal(kpi(report, "overdue"), 3000);
  assert.match(report.datasets.find((item) => item.id === "financeSummary").note, /^1 paiement/);
});

test("un frais réglé sans montant saisi compte pour son montant dû", () => {
  const sources = empty();
  sources.participationFees = [{ amount_due: 5000, amount_paid: 0, payment_status: "payé", due_date: "2026-01-10" }];
  sources.memberInvoices = [{ amount_due: 300, amount_paid: 0, payment_status: "paye", due_date: "2026-01-10" }];
  sources.competitionInvoices = [{ total_amount: 700, amount_paid: 0, invoice_status: "payée", issue_date: "2026-01-10" }];
  const report = build(sources);
  assert.equal(kpi(report, "collected"), 6000);
  assert.equal(kpi(report, "outstanding"), 0);
});

test("une déclaration non validée ou rejetée n'est pas un encaissement", () => {
  const sources = empty();
  const declared = { amount_due: 5000, amount_paid: 5000, due_date: "2026-01-10", payment_method: "mobile_money" };
  sources.participationFees = [
    { ...declared, payment_status: "en_attente", mobile_money_transaction_code: "TX1", renewal_type: "licence" },
    { ...declared, payment_status: "annulé", rejection_reason: "Code introuvable" },
    { amount_due: 1000, amount_paid: 400, payment_status: "en_attente", payment_method: "cash", due_date: "2026-01-10" },
  ];
  const report = build(sources);
  assert.equal(kpi(report, "collected"), 400);
  assert.equal(kpi(report, "outstanding"), 5600);
  assert.equal(kpi(report, "overdue"), 5600);
});

test("une source en échec reste indisponible au lieu de valoir zéro", () => {
  const sources = empty();
  sources.memberInvoices = null;
  sources.athletes = null;
  const report = build(sources);
  assert.equal(kpi(report, "collected"), null);
  assert.equal(kpi(report, "athletes"), null);
  assert.equal(rows(report, "financeOperations"), null);
  assert.equal(rows(report, "athleteRegistry"), null);
  assert.equal(rows(report, "federalStats"), null);
  assert.deepEqual(rows(report, "results"), []);
});

test("le CSV protège les séparateurs, les accents et les formules", () => {
  assert.equal(toCsv(["Nom", "Total"], [["Aké; \"Koffi\"", -5], ["=1+1", 2]]),
    'Nom;Total\r\n"Aké; ""Koffi""";-5\r\n\'=1+1;2');
});

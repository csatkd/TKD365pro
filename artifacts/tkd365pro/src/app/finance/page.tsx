import FederalReport from '@/components/FederalReport';

export default function FinancePage() {
  return (
    <FederalReport
      title="Finances"
      description="Opérations réellement enregistrées, en FCFA. La comptabilité interne des clubs n’est pas incluse."
      kpis={['billed', 'collected', 'outstanding', 'overdue']}
      datasets={['financeSummary', 'financeOperations']}
    />
  );
}

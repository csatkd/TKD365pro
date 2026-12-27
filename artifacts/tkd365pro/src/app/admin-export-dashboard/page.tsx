import FederalReport from '@/components/FederalReport';

export default function AdminExportDashboardPage() {
  return (
    <FederalReport
      title="Exports fédéraux"
      description="Résultats homologués, classements, journal d’audit et statistiques, au format CSV ou PDF."
      kpis={[]}
      datasets={['results', 'athleteRanking', 'auditLog', 'federalStats']}
    />
  );
}

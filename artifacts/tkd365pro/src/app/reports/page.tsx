import FederalReport from '@/components/FederalReport';

export default function ReportsPage() {
  return (
    <FederalReport
      title="Rapports"
      description="Classements, examens et résultats issus des dossiers enregistrés."
      kpis={['results', 'medals', 'gradeSuccess']}
      datasets={['athleteRanking', 'results', 'examSessions', 'grades']}
    />
  );
}

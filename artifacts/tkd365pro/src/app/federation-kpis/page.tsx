import FederalReport from '@/components/FederalReport';

export default function FederationKpisPage() {
  return (
    <FederalReport
      title="Indicateurs fédéraux"
      description="Calculés uniquement à partir des inscriptions, examens et résultats réellement enregistrés."
      kpis={['athletes', 'activeLicenses', 'activeClubs', 'competitions', 'entries', 'approvedEntries', 'results', 'gradeSuccess']}
      datasets={['federalStats', 'competitions']}
    />
  );
}

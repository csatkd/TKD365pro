import FederalReport from '@/components/FederalReport';

export default function FederationAnalyticsPage() {
  return (
    <FederalReport
      title="Analyses fédérales"
      description="Répartition régionale et activité sportive, à partir des clubs enregistrés et des résultats homologués."
      kpis={['activeLeagues', 'activeClubs', 'linkedAthletes', 'medals']}
      datasets={['regions', 'disciplines', 'clubMedals']}
    />
  );
}

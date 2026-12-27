import FederalReport from '@/components/FederalReport';

export default function FederationReportingPage() {
  return (
    <FederalReport
      title="Reporting fédéral"
      description="Athlètes et clubs tels qu’enregistrés dans la base fédérale."
      kpis={['athletes', 'activeAthletes', 'activeLicenses', 'activeClubs']}
      datasets={['athletesByLeague', 'athletesByBelt', 'clubRegistry', 'athleteRegistry']}
    />
  );
}

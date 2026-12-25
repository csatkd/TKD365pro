import FederalReport from '@/components/FederalReport';

export default function ComprehensiveReportsPage() {
  return (
    <FederalReport
      title="Rapports fédéraux"
      description="Vue d’ensemble des compétitions, des grades et des finances."
      kpis={['competitions', 'results', 'gradeSuccess', 'collected']}
      datasets={['competitions', 'clubMedals', 'grades', 'financeSummary']}
    />
  );
}

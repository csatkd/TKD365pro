/**
 * Create the next-round bouts after a result is saved. The result stays saved if
 * this step fails; the message returned tells the official what to check.
 */
export async function syncKyorugiProgression(competitionId: string): Promise<string | null> {
  try {
    const response = await fetch('/api/competition/sync-kyorugi-progression', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ competition_id: competitionId }),
    });
    const body = await response.json().catch(() => null);
    if (!response.ok) {
      return `Résultat enregistré, mais le tour suivant n’a pas été préparé : ${body?.error ?? 'réessayez'}`;
    }
    return body?.warnings?.length ? `Tour suivant à vérifier : ${body.warnings.join(' ; ')}` : null;
  } catch {
    return 'Résultat enregistré, mais le tour suivant n’a pas été préparé. Vérifiez la connexion et réenregistrez le résultat.';
  }
}

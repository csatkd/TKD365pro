import { useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';

export type ClubLogoSurface = 'scoreboard' | 'palmares' | 'rankings';

export interface ClubLogoRecord {
  id: string;
  name: string;
  logo_url: string | null;
}

export interface ClubLogoDirectory {
  byId: Record<string, string>;
  byUniqueName: Record<string, string>;
}

const DISPLAY_KEYS: Record<ClubLogoSurface, string> = {
  scoreboard: 'comp_display_club_logos_scoreboard',
  palmares: 'comp_display_club_logos_palmares',
  rankings: 'comp_display_club_logos_rankings',
};

function normalizeName(name: string): string {
  return name.trim().toLocaleLowerCase('fr');
}

export function useClubLogoDisplay(surface: ClubLogoSurface): boolean {
  const [visible, setVisible] = useState(true);
  const settingKey = DISPLAY_KEYS[surface];

  useEffect(() => {
    const supabase = createClient();
    let active = true;
    const load = async () => {
      const { data, error } = await supabase
        .from('system_settings')
        .select('setting_value')
        .eq('setting_key', settingKey)
        .maybeSingle();
      if (!active || error || !data?.setting_value) return;
      setVisible(data.setting_value === 'true');
    };

    void load();
    const channel = supabase
      .channel(`club-logo-display-${surface}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'system_settings',
          filter: `setting_key=eq.${settingKey}`,
        },
        (payload) => {
          const value = (payload.new as { setting_value?: string | null })?.setting_value;
          if (typeof value === 'string') setVisible(value === 'true');
        },
      )
      .subscribe();

    return () => {
      active = false;
      void supabase.removeChannel(channel);
    };
  }, [settingKey, surface]);

  return visible;
}

export function useClubLogoDirectory(): ClubLogoDirectory {
  const [directory, setDirectory] = useState<ClubLogoDirectory>({
    byId: {},
    byUniqueName: {},
  });

  useEffect(() => {
    const supabase = createClient();
    let active = true;
    const load = async () => {
      const { data, error } = await supabase
        .from('club_public_logos')
        .select('id, name, logo_url')
        .order('name')
        .limit(2000);
      if (!active || error || !data) return;

      const byId: Record<string, string> = {};
      const names = new Map<string, ClubLogoRecord[]>();
      for (const row of data as ClubLogoRecord[]) {
        if (row.logo_url) byId[row.id] = row.logo_url;
        const key = normalizeName(row.name);
        if (!key) continue;
        const matching = names.get(key) ?? [];
        matching.push(row);
        names.set(key, matching);
      }

      const byUniqueName: Record<string, string> = {};
      for (const [name, matches] of names) {
        if (matches.length === 1 && matches[0].logo_url) {
          byUniqueName[name] = matches[0].logo_url;
        }
      }
      setDirectory({ byId, byUniqueName });
    };

    void load();
    const channel = supabase
      .channel('club-logo-directory')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'clubs' },
        () => void load(),
      )
      .subscribe();

    return () => {
      active = false;
      void supabase.removeChannel(channel);
    };
  }, []);

  return directory;
}

export function findClubLogoByName(
  directory: ClubLogoDirectory,
  name: string | null | undefined,
): string | null {
  if (!name) return null;
  return directory.byUniqueName[normalizeName(name)] ?? null;
}

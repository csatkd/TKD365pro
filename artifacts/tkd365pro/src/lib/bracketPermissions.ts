type BracketAccessProfile = {
  role?: string | null;
  isActive?: boolean | null;
  isAdmin?: boolean | null;
  isSuperAdmin?: boolean | null;
} | null | undefined;

export function canWriteBracketData(
  profile: BracketAccessProfile,
  isSuperAdmin = false,
): boolean {
  if (!profile || profile.isActive !== true) return false;
  return (
    profile.role === 'federation' ||
    profile.role === 'ligue' ||
    profile.isAdmin === true ||
    profile.isSuperAdmin === true ||
    isSuperAdmin
  );
}

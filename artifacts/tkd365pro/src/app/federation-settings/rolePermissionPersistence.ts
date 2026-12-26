type PermissionKey = string;

type ToastNotifier = (message: string, type: 'success' | 'error') => void;

interface SaveRolePermissionsOptions {
  supabase: any;
  roleId: string;
  roleLabel: string;
  permissions: Record<PermissionKey, boolean>;
  permissionKeys: readonly PermissionKey[];
  notify: ToastNotifier;
}

export async function loadRolePermissionRows(supabase: any): Promise<Record<string, unknown>[]> {
  const { data, error } = await supabase.from('role_permissions').select('*').order('role');
  if (error) throw error;
  return (data ?? []) as Record<string, unknown>[];
}

export async function saveRolePermissionChanges({
  supabase,
  roleId,
  roleLabel,
  permissions,
  permissionKeys,
  notify,
}: SaveRolePermissionsOptions): Promise<Record<PermissionKey, boolean> | null> {
  const changes = Object.fromEntries(permissionKeys.map((key) => [key, permissions[key] ?? false]));

  try {
    const { data, error } = await supabase
      .from('role_permissions')
      .update({ ...changes, updated_at: new Date().toISOString() })
      .eq('id', roleId)
      .select('*')
      .single();

    if (error) throw error;
    if (!data) throw new Error('Aucun rôle n’a été mis à jour.');

    const saved = data as Record<string, unknown>;
    const savedPermissions = Object.fromEntries(
      permissionKeys.map((key) => [key, Boolean(saved[key])])
    );
    notify(`Permissions du rôle « ${roleLabel} » enregistrées`, 'success');
    return savedPermissions;
  } catch (error) {
    const message = (error as { message?: string } | null)?.message ?? String(error);
    notify(`Erreur lors de la sauvegarde : ${message}`, 'error');
    return null;
  }
}

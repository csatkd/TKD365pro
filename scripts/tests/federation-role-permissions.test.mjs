import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  loadRolePermissionRows,
  saveRolePermissionChanges,
} from '../../artifacts/tkd365pro/src/app/federation-settings/rolePermissionPersistence.ts';

const permissionsPage = readFileSync(
  new URL('../../artifacts/tkd365pro/src/app/federation-settings/page.tsx', import.meta.url),
  'utf8'
);

function createRolePermissionsClient(initialRow) {
  let persistedRow = { ...initialRow };

  return {
    from(table) {
      assert.equal(table, 'role_permissions');
      return {
        select() {
          return {
            order: async (column) => {
              assert.equal(column, 'role');
              return { data: [{ ...persistedRow }], error: null };
            },
          };
        },
        update(changes) {
          return {
            eq(column, id) {
              assert.equal(column, 'id');
              return {
                select() {
                  return {
                    single: async () => {
                      if (id !== persistedRow.id) {
                        return { data: null, error: { message: 'Role not found' } };
                      }
                      persistedRow = { ...persistedRow, ...changes };
                      return { data: { ...persistedRow }, error: null };
                    },
                  };
                },
              };
            },
          };
        },
      };
    },
  };
}

const permissionKeys = ['can_manage_events', 'can_manage_users'];

test('saved role permissions are read from the database again after a reload', async () => {
  const supabase = createRolePermissionsClient({
    id: 'role-1',
    role: 'ligue',
    can_manage_events: false,
    can_manage_users: false,
  });
  const beforeEdit = await loadRolePermissionRows(supabase);
  assert.equal(beforeEdit[0].can_manage_events, false);

  const notifications = [];
  const saved = await saveRolePermissionChanges({
    supabase,
    roleId: 'role-1',
    roleLabel: 'Ligue',
    permissions: { can_manage_events: true, can_manage_users: false },
    permissionKeys,
    notify: (message, type) => notifications.push({ message, type }),
  });

  // A new read represents mounting the settings page after a browser reload.
  const afterReload = await loadRolePermissionRows(supabase);
  assert.equal(saved.can_manage_events, true);
  assert.equal(afterReload[0].can_manage_events, true);
  assert.equal(afterReload[0].can_manage_users, false);
  assert.deepEqual(notifications.map(({ type }) => type), ['success']);
});

test('a failed role permission update reports an error and never reports success', async () => {
  const supabase = {
    from() {
      return {
        update() {
          return {
            eq() {
              return {
                select() {
                  return {
                    single: async () => ({ data: null, error: { message: 'Permission denied' } }),
                  };
                },
              };
            },
          };
        },
      };
    },
  };
  const notifications = [];

  const saved = await saveRolePermissionChanges({
    supabase,
    roleId: 'role-1',
    roleLabel: 'Ligue',
    permissions: { can_manage_events: true, can_manage_users: false },
    permissionKeys,
    notify: (message, type) => notifications.push({ message, type }),
  });

  assert.equal(saved, null);
  assert.deepEqual(notifications, [{
    message: 'Erreur lors de la sauvegarde : Permission denied',
    type: 'error',
  }]);
});

test('the federation settings page uses the tested database persistence helpers', () => {
  assert.match(permissionsPage, /loadRolePermissionRows\(supabase\)/);
  assert.match(permissionsPage, /saveRolePermissionChanges\(\{/);
  assert.match(permissionsPage, /notify: addToast/);
});

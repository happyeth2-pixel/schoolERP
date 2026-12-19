<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * Registrars check parents' payment slips too ("Payments to check"): every account titled "Registrar" gets
 * verify-payments. Permissions live on each account (see RolesAndPermissionsSeeder), so this is per user.
 */
return new class extends Migration
{
    public function up(): void
    {
        $permissionId = DB::table('permissions')->where('name', 'verify-payments')->where('guard_name', 'web')->value('id');
        if (! $permissionId) {
            return;
        }
        foreach (DB::table('users')->whereRaw('LOWER(TRIM(title)) = ?', ['registrar'])->pluck('id') as $id) {
            DB::table('model_has_permissions')->insertOrIgnore([
                'permission_id' => $permissionId, 'model_type' => \App\Models\User::class, 'model_id' => $id,
            ]);
        }
        app(\Spatie\Permission\PermissionRegistrar::class)->forgetCachedPermissions();
    }

    public function down(): void
    {
        // left as is: taking access away is a decision for the owner, on the staff page
    }
};

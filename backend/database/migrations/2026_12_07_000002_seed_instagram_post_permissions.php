<?php

declare(strict_types=1);

use App\Security\AdminAbilityRegistry;
use Illuminate\Database\Migrations\Migration;
use Spatie\Permission\Models\Permission;
use Spatie\Permission\Models\Role;
use Spatie\Permission\PermissionRegistrar;

return new class extends Migration
{
    /**
     * Creates the Instagram Posts abilities (dedicated, not the Pinterest ones) and grants them to the core roles
     * and to every other role that currently holds the Pinterest Pins abilities, so the menu item is not invisible
     * to everyone but super admin. Idempotent; never revokes.
     */
    public function up(): void
    {
        app(PermissionRegistrar::class)->forgetCachedPermissions();

        foreach (AdminAbilityRegistry::INSTAGRAM_POSTS as $name) {
            Permission::query()->firstOrCreate(['name' => $name, 'guard_name' => 'web']);
        }

        $roleNames = collect(AdminAbilityRegistry::coreRoles());

        $pinterestPermission = Permission::query()
            ->where('name', 'view_any_pinterest_pin')
            ->where('guard_name', 'web')
            ->first();

        if ($pinterestPermission) {
            $roleNames = $roleNames->merge($pinterestPermission->roles()->pluck('name'));
        }

        foreach ($roleNames->unique() as $roleName) {
            $role = Role::query()->where('name', $roleName)->where('guard_name', 'web')->first();

            $role?->givePermissionTo(AdminAbilityRegistry::INSTAGRAM_POSTS);
        }

        app(PermissionRegistrar::class)->forgetCachedPermissions();
    }

    public function down(): void
    {
        // Non-destructive rollback to preserve manual operator customizations.
    }
};

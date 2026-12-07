<?php

namespace Tests\Feature;

use App\Security\AdminAbilityRegistry;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Spatie\Permission\Models\Permission;
use Spatie\Permission\Models\Role;
use Spatie\Permission\PermissionRegistrar;
use Tests\TestCase;

class InstagramPostsPermissionMigrationTest extends TestCase
{
    use RefreshDatabase;

    private function migration(): object
    {
        return require base_path('database/migrations/2026_12_07_000002_seed_instagram_post_permissions.php');
    }

    public function test_it_creates_its_own_abilities_and_grants_them_to_every_role_holding_the_pinterest_ones(): void
    {
        foreach (['super_admin', 'admin', 'staff', 'Content Writer', 'Support'] as $name) {
            Role::query()->firstOrCreate(['name' => $name, 'guard_name' => 'web']);
        }

        // A business role that was given Pinterest access by hand must get Instagram access too.
        $pinterest = Permission::query()->firstOrCreate(['name' => 'view_any_pinterest_pin', 'guard_name' => 'web']);
        Role::query()->where('name', 'Content Writer')->first()->givePermissionTo($pinterest);
        app(PermissionRegistrar::class)->forgetCachedPermissions();

        $this->migration()->up();
        $this->migration()->up(); // idempotent

        foreach (AdminAbilityRegistry::INSTAGRAM_POSTS as $ability) {
            $this->assertTrue(Permission::query()->where('name', $ability)->exists(), $ability);

            foreach (['super_admin', 'admin', 'staff', 'Content Writer'] as $role) {
                $this->assertTrue(Role::query()->where('name', $role)->first()->hasPermissionTo($ability), "{$role} {$ability}");
            }

            $this->assertFalse(Role::query()->where('name', 'Support')->first()->hasPermissionTo($ability), "Support {$ability}");
        }
    }

    public function test_the_instagram_abilities_are_separate_from_the_pinterest_ones(): void
    {
        $this->assertEmpty(array_intersect(AdminAbilityRegistry::INSTAGRAM_POSTS, AdminAbilityRegistry::PINTEREST_PINS));
        $this->assertSame('instagram-posts', AdminAbilityRegistry::domain('instagram-posts')['key']);
    }
}

<?php

namespace App\Console\Commands;

use Database\Seeders\EthiopianYear2019BulkSeeder;
use Illuminate\Console\Command;

/**
 * Runs EthiopianYear2019BulkSeeder on container boot, but only when SEED_BULK_2019EC is set in the
 * environment -- the same opt-in-via-env-var pattern as SeedTrialAccounts, needed because this
 * Render instance's free plan has no Shell or one-off Jobs access to run `php artisan db:seed
 * --class=...` by hand. Idempotent (the seeder itself tops sections up to target rather than
 * duplicating), so leaving the env var set after the first successful run is harmless -- every
 * later boot just re-confirms the 120 students/guardians already exist instead of creating more.
 */
class SeedBulkYear2019 extends Command
{
    protected $signature = 'seed:bulk-2019ec';

    protected $description = 'Seed the Ethiopian 2019 E.C. academic year with 120 students/guardians, gated on SEED_BULK_2019EC';

    public function handle(): int
    {
        if (! env('SEED_BULK_2019EC')) {
            $this->line('SEED_BULK_2019EC is not set -- skipping (nothing to do).');

            return self::SUCCESS;
        }

        $this->call('db:seed', ['--class' => EthiopianYear2019BulkSeeder::class, '--force' => true]);

        return self::SUCCESS;
    }
}

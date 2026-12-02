<?php

namespace Database\Seeders;

use App\Models\AcademicYear;
use App\Models\Branch;
use App\Models\Enrollment;
use App\Models\Grade;
use App\Models\School;
use App\Models\Section;
use App\Models\Student;
use App\Models\User;
use Illuminate\Database\Seeder;
use Illuminate\Support\Str;

/**
 * Bulk sample data for the Ethiopian 2019 E.C. academic year -- Meskerem 1, 2019 to Sene 30, 2019,
 * which is 2026-09-11 to 2027-07-07 on the Gregorian calendar this app stores dates in. Creates
 * Grade 1 through 12, each split into the school's two bilingual-stream sections -- "A" taught in
 * Afaan Oromoo, "B" taught in Amharic -- with 5 students per section (120 total, comfortably over
 * the 100 asked for) and one guardian account per student. There is no dedicated "medium of
 * instruction" column on sections; the distinction is made real anyway through each section's own
 * students and guardians getting that language as their `locale`, so signing in as one of them
 * actually renders the UI in Afaan Oromoo or Amharic respectively, and their names are drawn from
 * name pools matching that medium.
 *
 * Deliberately NOT part of the default `db:seed` chain, same as SampleAcademicDataSeeder -- run it
 * explicitly with `php artisan db:seed --class=EthiopianYear2019BulkSeeder`. Idempotent: re-running
 * tops a section up to 5 active enrollments rather than duplicating students, and the academic
 * year/grades/sections are all found-or-created on their natural keys. If another academic year is
 * already current for the school, this one is still created but left non-current rather than
 * silently taking over -- promote it yourself with AcademicYear::makeCurrent() if that's wanted.
 */
class EthiopianYear2019BulkSeeder extends Seeder
{
    private const STUDENTS_PER_SECTION = 5;

    private const OROMO_BOY_NAMES = ['Gammachuu', 'Jiregnaa', 'Boruu', 'Dajanee', 'Gadaa', 'Guyo', 'Kadir', 'Lammii', "Mul'ataa", 'Waaqo'];

    private const OROMO_GIRL_NAMES = ['Caaltuu', 'Lensa', 'Buli', 'Adde', 'Ayaantuu', 'Bontuu', 'Dirribee', 'Gaarii', 'Hundee', 'Margaa'];

    private const OROMO_FAMILY_NAMES = ['Bultum', 'Debele', 'Gemechu', 'Kenea', 'Boru', 'Lemma', 'Negasa', 'Roba', 'Tolera', 'Wako'];

    private const AMHARIC_BOY_NAMES = ['Yohannes', 'Dawit', 'Nathnael', 'Biniam', 'Amanuel', 'Elias', 'Mikiyas', 'Abenezer', 'Henok', 'Kidus', 'Ermias', 'Nahom', 'Yared', 'Solomon', 'Bereket'];

    private const AMHARIC_GIRL_NAMES = ['Bethlehem', 'Ruth', 'Hana', 'Sara', 'Meklit', 'Betelhem', 'Rahel', 'Tsion', 'Eden', 'Liya', 'Feven', 'Marta', 'Selamawit', 'Helen', 'Meron'];

    private const AMHARIC_FAMILY_NAMES = ['Tesfaye', 'Alemu', 'Girma', 'Mekonnen', 'Bekele', 'Worku', 'Haile', 'Getachew', 'Abebe', 'Tadesse', 'Kebede', 'Desta', 'Fikru', 'Yilma', 'Tefera'];

    private int $nameIndex = 0;

    private int $familyIndex = 0;

    public function run(): void
    {
        $school = School::firstOrCreate(['code' => 'DEMO'], ['name' => 'Demo Academy', 'calendar_preference' => 'both']);
        $branch = Branch::firstOrCreate(['school_id' => $school->id, 'code' => 'MAIN'], ['name' => 'Main Campus', 'is_main' => true]);

        $year = $this->ensureAcademicYear($school);

        $created = 0;
        foreach (range(1, 12) as $level) {
            $grade = Grade::firstOrCreate(
                ['school_id' => $school->id, 'name' => "Grade {$level}"],
                ['sort_order' => $level]
            );

            foreach (['A' => 'om', 'B' => 'am'] as $sectionName => $medium) {
                $section = Section::firstOrCreate(
                    ['branch_id' => $branch->id, 'grade_id' => $grade->id, 'academic_year_id' => $year->id, 'name' => $sectionName],
                    ['capacity' => 50]
                );

                $existing = $section->enrollments()->where('status', 'active')->count();
                for ($i = $existing; $i < self::STUDENTS_PER_SECTION; $i++) {
                    $this->createStudentWithGuardian($school, $branch, $section, $level, $i % 2 === 0 ? 'female' : 'male', $medium, $year);
                    $created++;
                }
            }
        }

        $this->command?->info("Ethiopian 2019 E.C. bulk seed: {$created} new students added (target 120 across Grade 1-12, sections A/B).");
    }

    private function ensureAcademicYear(School $school): AcademicYear
    {
        $hasCurrent = AcademicYear::where('school_id', $school->id)->where('is_current', true)->exists();

        $year = AcademicYear::firstOrCreate(
            ['school_id' => $school->id, 'name' => '2019'],
            // Meskerem 1, 2019 E.C. -> Sene 30, 2019 E.C.
            ['start_date' => '2026-09-11', 'end_date' => '2027-07-07', 'is_current' => ! $hasCurrent]
        );

        if (! $hasCurrent && ! $year->is_current) {
            $year->update(['is_current' => true]);
        }

        return $year;
    }

    private function createStudentWithGuardian(School $school, Branch $branch, Section $section, int $level, string $gender, string $medium, AcademicYear $year): void
    {
        [$boyNames, $girlNames, $familyNames] = $medium === 'om'
            ? [self::OROMO_BOY_NAMES, self::OROMO_GIRL_NAMES, self::OROMO_FAMILY_NAMES]
            : [self::AMHARIC_BOY_NAMES, self::AMHARIC_GIRL_NAMES, self::AMHARIC_FAMILY_NAMES];

        $first = $gender === 'female'
            ? $girlNames[$this->nameIndex % count($girlNames)]
            : $boyNames[$this->nameIndex % count($boyNames)];
        $father = $familyNames[$this->familyIndex % count($familyNames)];
        $grandfather = $familyNames[($this->familyIndex + 3) % count($familyNames)];
        $motherFirst = $girlNames[($this->nameIndex + 5) % count($girlNames)];
        $this->nameIndex++;
        $this->familyIndex++;

        $age = 5 + $level;
        $birthYear = 2026 - $age;

        $student = Student::create([
            'school_id' => $school->id,
            'branch_id' => $branch->id,
            'student_id_number' => $this->nextStudentIdNumber($school->id),
            'first_name' => $first,
            'father_name' => $father,
            'grandfather_name' => $grandfather,
            'mother_name' => "{$motherFirst} {$father}",
            'gender' => $gender,
            'date_of_birth' => sprintf('%d-%02d-%02d', $birthYear, random_int(1, 12), random_int(1, 28)),
            'enrollment_date' => $year->start_date->toDateString(),
            'status' => 'active',
            'id_card_token' => Student::newCardToken(),
        ]);

        Enrollment::create([
            'student_id' => $student->id,
            'section_id' => $section->id,
            'enrolled_on' => $year->start_date->toDateString(),
            'status' => 'active',
        ]);

        $phone = $this->nextGuardianPhone($school->id);
        $guardianEmail = Str::slug("{$first}.{$father}.{$student->id}", '.').'@family.test';

        $guardian = User::firstOrCreate(
            ['email' => $guardianEmail],
            [
                'school_id' => $school->id,
                'branch_id' => $branch->id,
                'name' => "{$father} {$grandfather}",
                'phone' => $phone,
                'login_phone' => $phone,
                'password' => 'password',
                'locale' => $medium,
                'status' => 'active',
                'email_verified_at' => now(),
            ]
        );
        if (! $guardian->hasRole('parent')) {
            $guardian->assignTier('parent');
        }
        $student->guardians()->syncWithoutDetaching([$guardian->id => ['relationship' => 'guardian']]);
    }

    private function nextStudentIdNumber(int $schoolId): string
    {
        $prefix = 'STU-2019EC-';
        $count = Student::where('school_id', $schoolId)->where('student_id_number', 'like', "{$prefix}%")->count();

        return $prefix.str_pad((string) ($count + 1), 4, '0', STR_PAD_LEFT);
    }

    private function nextGuardianPhone(int $schoolId): string
    {
        // 093... is a block no other seeder or real account in this app ever uses (demo accounts use
        // 0911000xxx, trial accounts use 0911900xxx), so this can never collide with them. Both `phone`
        // and `login_phone` normalize to +25193... on save (see App\Casts\Phone), so the lookup has to
        // match that stored form, not the raw local one this method hands back.
        $count = User::where('school_id', $schoolId)->where('login_phone', 'like', '+25193%')->count();

        return '093'.str_pad((string) ($count + 1), 7, '0', STR_PAD_LEFT);
    }
}

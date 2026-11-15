<?php
// Haoua Studio: prepares a local Moodle test site (docs/verification/moodle.md). Runs inside
// the moodle-docker web server, after the site is installed:
//   php /haoua/setup.php --package=<2004 zip> [--package12=<1.2 zip>] [--storyline=<zip>]
// Installs the Arabic language pack, then makes a course, the test learners and two SCORM
// activities. The activities are made again from the given package on every run, so each
// test run starts with no attempts: that is how the current package is uploaded.

define('CLI_SCRIPT', true);
require('/var/www/html/config.php');
require_once($CFG->libdir . '/clilib.php');
require_once($CFG->libdir . '/testing/generator/lib.php');
require_once($CFG->libdir . '/completionlib.php');
require_once($CFG->dirroot . '/course/lib.php');
require_once($CFG->dirroot . '/mod/scorm/lib.php');
require_once($CFG->dirroot . '/mod/scorm/locallib.php');

[$options] = cli_get_params(['package' => '', 'package12' => '', 'storyline' => '', 'extra' => '']);
// More builds of the sample, comma-separated, one activity each named after the file: expired
// (ADR 0025) and the quiz build with multiple response and a graded slide (stage V, ADR 0026).
$extra = array_filter(explode(',', $options['extra']));
foreach (array_merge(array_filter(array_diff_key($options, ['extra' => 1])), $extra) as $file) {
    if (!is_readable($file)) {
        cli_error("The package {$file} can't be read.");
    }
}

\core\session\manager::set_user(get_admin());
$generator = new testing_data_generator();

// The Arabic language pack, so a learner can have Arabic as their profile language.
if (!get_string_manager()->translation_exists('ar', false)) {
    $controller = new \tool_langimport\controller();
    $controller->install_languagepacks(['ar']);
    // The list of installed languages is cached; read it again.
    get_string_manager()->reset_caches();
    if (!get_string_manager()->translation_exists('ar', false)) {
        cli_error('The Arabic language pack could not be installed (it is downloaded from download.moodle.org).');
    }
    echo "Installed the Arabic language pack.\n";
}

// The course, with completion tracking on.
$course = $DB->get_record('course', ['shortname' => 'HAOUA']);
if (!$course) {
    $course = $generator->create_course([
        'fullname' => 'Haoua checkpoint',
        'shortname' => 'HAOUA',
        'enablecompletion' => 1,
    ]);
    echo "Created the course.\n";
}

// Learners: one per scenario, so attempts never mix. ar1 has Arabic as profile language.
$learners = [
    'en1' => 'en', 'en2' => 'en', 'en3' => 'en', 'en4' => 'en', 'en5' => 'en',
    'ar1' => 'ar', 'relno' => 'en', 'relnew' => 'en',
    // SCORM 1.2 build and the Storyline comparison.
    'en12' => 'en', 'ar12' => 'en', 'rel12' => 'en', 'story' => 'en',
    // An expired course (ADR 0025): one with progress, one who passed, one who never started.
    'exprog' => 'en', 'exppass' => 'en', 'expnew' => 'en',
    // The quiz build (stage V), in each standard.
    'quiz04' => 'en', 'quiz12' => 'en',
    // The video build (stage Y), in each standard.
    'video04' => 'en', 'video12' => 'ar',
];
foreach ($learners as $username => $lang) {
    $user = $DB->get_record('user', ['username' => $username]);
    if (!$user) {
        $user = $generator->create_user([
            'username' => $username,
            'password' => 'Learner-1!',
            'firstname' => $lang === 'ar' ? 'متعلم' : 'Learner',
            'lastname' => $lang === 'ar' ? 'عربي' : strtoupper($username),
            'email' => "{$username}@example.com",
            'lang' => $lang,
        ]);
    }
    $generator->enrol_user($user->id, $course->id, 'student');
}

// The SCORM activities, made again from the package each run. Display course structure in
// player: Hidden; Show navigation: No; in the current window, as our LMS shows courses.
$activities = [
    'haoua-main' => [
        'name' => 'Haoua sample',
        'forcenewattempt' => SCORM_FORCEATTEMPT_NO,
        'package' => $options['package'],
    ],
    'haoua-newattempt' => [
        'name' => 'Haoua sample (new attempt when completed)',
        'forcenewattempt' => SCORM_FORCEATTEMPT_ONCOMPLETE,
        'package' => $options['package'],
    ],
    'haoua-scorm12' => [
        'name' => 'Haoua sample (SCORM 1.2)',
        'forcenewattempt' => SCORM_FORCEATTEMPT_NO,
        'package' => $options['package12'],
    ],
    // A Storyline export, for comparison only: never committed, nor anything made from it.
    'storyline' => [
        'name' => 'Storyline comparison',
        'forcenewattempt' => SCORM_FORCEATTEMPT_NO,
        'package' => $options['storyline'],
    ],
];
foreach ($extra as $file) {
    $activities[basename($file, '.zip')] = [
        'name' => basename($file, '.zip'),
        'forcenewattempt' => SCORM_FORCEATTEMPT_NO,
        'package' => $file,
    ];
}
foreach ($activities as $idnumber => $settings) {
    $old = $DB->get_record('course_modules', ['course' => $course->id, 'idnumber' => $idnumber]);
    if ($old) {
        course_delete_module($old->id);
    }
    if ($settings['package'] === '') {
        continue;
    }
    $draft = file_get_unused_draft_itemid();
    get_file_storage()->create_file_from_pathname([
        'component' => 'user',
        'filearea' => 'draft',
        'contextid' => context_user::instance($USER->id)->id,
        'itemid' => $draft,
        'filepath' => '/',
        'filename' => basename($settings['package']),
    ], $settings['package']);
    $scorm = $generator->create_module('scorm', [
        'course' => $course->id,
        'idnumber' => $idnumber,
        'name' => $settings['name'],
        'packagefile' => $draft,
        'popup' => 0,
        'hidetoc' => SCORM_TOC_HIDDEN,
        'nav' => SCORM_NAV_DISABLED,
        'skipview' => SCORM_SKIPVIEW_NEVER,
        'forcenewattempt' => $settings['forcenewattempt'],
        'maxattempt' => 0,
        'grademethod' => GRADEHIGHEST,
        'completion' => COMPLETION_TRACKING_AUTOMATIC,
        // Completed or passed: SCORM 1.2 reports "passed" instead of "completed".
        'completionstatusrequired' => 6,
    ]);
    echo "Made the activity {$idnumber} (course module {$scorm->cmid}).\n";
    if (in_array($settings['package'], $extra, true) && str_starts_with($idnumber, 'expired-')) {
        seed_expired($scorm, str_contains($idnumber, '12') ? '1.2' : '2004');
    }
}

/**
 * Records the expired activity's learners already have (ADR 0025): exprog part-way through,
 * exppass passed with 100, expnew nothing at all. Written as the course itself would have.
 */
function seed_expired(stdClass $scorm, string $standard): void {
    global $DB;
    $scoid = (int) $DB->get_field('scorm_scoes', 'id', ['scorm' => $scorm->id, 'scormtype' => 'sco']);
    $tracks = $standard === '1.2'
        ? [
            'exprog' => [
                'cmi.core.lesson_status' => 'incomplete',
                'cmi.core.lesson_location' => 'slide2',
                'cmi.suspend_data' => 'seeded-progress',
                'cmi.core.exit' => 'suspend',
            ],
            'exppass' => [
                'cmi.core.lesson_status' => 'passed',
                'cmi.core.score.raw' => '100',
                'cmi.core.score.min' => '0',
                'cmi.core.score.max' => '100',
                'cmi.suspend_data' => 'seeded-passed',
                'cmi.core.exit' => 'suspend',
            ],
        ]
        : [
            'exprog' => [
                'cmi.completion_status' => 'incomplete',
                'cmi.success_status' => 'unknown',
                'cmi.location' => 'slide2',
                'cmi.suspend_data' => 'seeded-progress',
                'cmi.exit' => 'suspend',
            ],
            'exppass' => [
                'cmi.completion_status' => 'completed',
                'cmi.success_status' => 'passed',
                'cmi.score.raw' => '100',
                'cmi.score.min' => '0',
                'cmi.score.max' => '100',
                'cmi.score.scaled' => '1',
                'cmi.suspend_data' => 'seeded-passed',
                'cmi.exit' => 'suspend',
            ],
        ];
    foreach ($tracks as $username => $elements) {
        $user = $DB->get_record('user', ['username' => $username], '*', MUST_EXIST);
        foreach ($elements as $element => $value) {
            scorm_insert_track($user->id, $scorm->id, $scoid, 1, $element, $value);
        }
        scorm_update_grades($scorm, $user->id);
    }
}

// The admin's Interactions report shows every column, as if ticked in its options: question
// text (the description the course sends, with its {lang=...}), response, right answer, result.
foreach (['qtext', 'resp', 'right', 'result'] as $column) {
    set_user_preference("scorm_report_interactions_{$column}", 1, get_admin());
}
// The course index drawer closed, so it doesn't cover the reports in screenshots.
set_user_preference('drawer-open-index', 0, get_admin());

echo json_encode(['course' => (int) $course->id]) . "\n";

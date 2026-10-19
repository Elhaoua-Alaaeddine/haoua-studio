<?php
// Haoua Studio: what Moodle recorded for a SCORM activity, as JSON, for the local Moodle tests
// (docs/verification/moodle.md). Runs inside the moodle-docker web server:
//   php /haoua/report.php --activity=haoua-main
// For each learner: every attempt with each SCORM element exactly as stored, the activity
// completion state and the gradebook grade.

define('CLI_SCRIPT', true);
require('/var/www/html/config.php');
require_once($CFG->libdir . '/clilib.php');
require_once($CFG->libdir . '/completionlib.php');
require_once($CFG->libdir . '/gradelib.php');

[$options] = cli_get_params(['activity' => '']);
$cm = $DB->get_record('course_modules', ['idnumber' => $options['activity']], '*', MUST_EXIST);
$scorm = $DB->get_record('scorm', ['id' => $cm->instance], '*', MUST_EXIST);
$course = get_course($cm->course);
$completion = new completion_info($course);
$cminfo = get_fast_modinfo($course)->get_cm($cm->id);

$rows = $DB->get_records_sql(
    "SELECT v.id, u.username, a.attempt, e.element, v.value
       FROM {scorm_attempt} a
       JOIN {user} u ON u.id = a.userid
       JOIN {scorm_scoes_value} v ON v.attemptid = a.id
       JOIN {scorm_element} e ON e.id = v.elementid
      WHERE a.scormid = ?
   ORDER BY u.username, a.attempt, e.element",
    [$scorm->id]
);

$learners = [];
foreach ($rows as $row) {
    $learners[$row->username]['attempts'][$row->attempt][$row->element] = $row->value;
}
foreach (array_keys($learners) as $username) {
    $user = $DB->get_record('user', ['username' => $username], '*', MUST_EXIST);
    $state = $completion->get_data($cminfo, false, $user->id)->completionstate;
    $learners[$username]['userid'] = (int) $user->id;
    $learners[$username]['completion'] = [
        COMPLETION_INCOMPLETE => 'incomplete',
        COMPLETION_COMPLETE => 'complete',
        COMPLETION_COMPLETE_PASS => 'complete-pass',
        COMPLETION_COMPLETE_FAIL => 'complete-fail',
    ][$state] ?? (string) $state;
    $grades = grade_get_grades($course->id, 'mod', 'scorm', $scorm->id, $user->id);
    $item = $grades->items[0] ?? null;
    $learners[$username]['grade'] = $item ? ($item->grades[$user->id]->grade ?? null) : null;
}

$scoid = (int) $DB->get_field('scorm_scoes', 'id', ['scorm' => $scorm->id, 'scormtype' => 'sco']);
echo json_encode(
    ['cmid' => (int) $cm->id, 'scoid' => $scoid, 'learners' => (object) $learners],
    JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT
) . "\n";

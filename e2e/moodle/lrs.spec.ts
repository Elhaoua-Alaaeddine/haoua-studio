import { expect, test } from '@playwright/test';
import { attempt, exitActivity, launch, login, playToResult } from './moodle';
import { MOODLE_VERSION, moodleReport } from './moodle-cli.mjs';

// "Also send detailed tracking to an LRS" with SCORM packages in Moodle (stage 4E, ADR 0039;
// 24 Nov): the lrs build of the sample (scripts/moodle/moodle.mjs) sends to the SQL LRS next to
// Moodle. Who the LRS says the learner is comes from what Moodle's SCORM player gives the course
// as the learner ID: the username, an email address where usernames are emails. Moodle gives
// the course the learner's name too; it never reaches the LRS.

const LRS = 'http://127.0.0.1:63380/xapi/';
const LRS_AUTH = `Basic ${btoa('haoua-key:haoua-secret')}`;
const HOME = 'https://moodle.haoua.test';
const COPY = 'https://moodle.haoua.test/xapi/categories/lms-copy';

interface Statement {
  verb: { id: string };
  actor: { account?: { name: string; homePage: string }; name?: string; mbox?: string };
  context?: { contextActivities?: { category?: Array<{ id: string }> } };
}

async function statements(name: string, since: string): Promise<Statement[]> {
  const agent = JSON.stringify({ account: { homePage: HOME, name } });
  const query = new URLSearchParams({ agent, since, limit: '200' });
  const response = await fetch(`${LRS}statements?${query}`, {
    headers: { Authorization: LRS_AUTH, 'X-Experience-API-Version': '1.0.3' },
  });
  return ((await response.json()) as { statements: Statement[] }).statements;
}

const verbs = (list: Statement[]) => list.map((s) => s.verb.id.split('/').pop());

const CASES = [
  { standard: 'SCORM 2004', activity: 'lrs-2004', username: 'lrs04', status: 'cmi.success_status' },
  {
    standard: 'SCORM 1.2',
    activity: 'lrs-12',
    username: 'sara.ali@client.example',
    status: 'cmi.core.lesson_status',
  },
];

for (const { standard, activity, username, status } of CASES) {
  test(`${standard} in Moodle ${MOODLE_VERSION}: the LRS gets the learner as Moodle names them (${username}), and copies of the result`, async ({
    page,
  }) => {
    const since = new Date(Date.now() - 1000).toISOString();
    await login(page, username);
    const course = await launch(page, moodleReport(activity).cmid);
    await playToResult(course, 'en', true);
    await expect(course.locator('.haoua-stage')).toContainText('Well done, you passed');

    await expect
      .poll(async () => verbs(await statements(username, since)), { timeout: 20_000 })
      .toEqual(expect.arrayContaining(['answered', 'completed', 'passed']));
    const stored = await statements(username, since);
    for (const statement of stored) {
      expect(statement.actor.account).toEqual({ homePage: HOME, name: username });
      expect(statement.actor.name).toBeUndefined();
      expect(statement.actor.mbox).toBeUndefined();
    }
    const copies = stored.filter((s) =>
      s.context?.contextActivities?.category?.some((c) => c.id === COPY),
    );
    expect(verbs(copies).sort()).toEqual(['completed', 'passed']);

    // Moodle keeps the record, as for any SCORM course.
    await exitActivity(page);
    const { elements } = attempt(moodleReport(activity).learners[username]);
    expect(elements[status]).toBe('passed');
  });
}

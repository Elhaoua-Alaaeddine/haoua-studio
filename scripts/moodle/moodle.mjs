// Local Moodle for testing packages (docs/verification/moodle.md). Uses the official
// moodlehq/moodle-docker setup, cloned into private/moodle (never committed), and a shallow
// clone of Moodle kept in a Docker volume per version. One version runs at a time.
//
//   node scripts/moodle/moodle.mjs get                 clone moodle-docker
//   node scripts/moodle/moodle.mjs up <4.5|5.3>        start, install if needed, set up, upload the package
//   node scripts/moodle/moodle.mjs test [4.5|5.3|all]  up, run e2e/moodle, stop (pnpm test:moodle)
//   node scripts/moodle/moodle.mjs report <4.5|5.3> [activity]   what Moodle recorded, as JSON
//   node scripts/moodle/moodle.mjs stop <4.5|5.3>      stop the containers, keep the site
//   node scripts/moodle/moodle.mjs down <4.5|5.3>      remove the containers, database and code
//   node scripts/moodle/moodle.mjs remove              down both, delete the images and private/moodle
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { limitsCourse, phase5Course } from '../phase5-builds.mjs';

const ROOT = resolve(import.meta.dirname, '../..');
const HOME = join(ROOT, 'private', 'moodle');
const DOCKER = join(HOME, 'moodle-docker');
const SCRIPTS = join(ROOT, 'scripts', 'moodle');
const PACKAGE = join(ROOT, 'out', 'phishing-basics-sample-scorm2004.zip');
const PACKAGE_12 = join(ROOT, 'out', 'phishing-basics-sample-scorm12.zip');
/**
 * More builds of the sample, in both standards: past its expiry date (ADR 0025), with a
 * multiple response question and a graded slide (stage V, ADR 0026), with a video (stage Y,
 * ADR 0030), sending detailed tracking to the harness's LRS (stage 4E, ADR 0039), with every
 * new kind of question and a bank draw, and with an attempt and a time limit (Phase 5,
 * scripts/phase5-builds.mjs).
 */
const EXTRA_BUILDS = ['expired', 'quiz', 'video', 'lrs', 'phase5', 'limits'];
const EXTRA = EXTRA_BUILDS.flatMap((build) =>
  ['2004', '12'].map((standard) => join(ROOT, 'out', `${build}-${standard}.zip`)),
);
const SAMPLE_COURSE = 'packages/schema/src/__golden__/sample-course.json';
/**
 * cmi5 (stage 4D, ADR 0039): ADL's cmi5 Launch Link plugin at a fixed commit (18 Mar 2026),
 * with ADL's cmi5 player and the SQL LRS from scripts/cmi5 next to Moodle. Test-only, approved by
 * the user on 23 Nov 2026; if the plugin doesn't work on a version, we report it, we don't patch.
 */
const CMI5 = join(ROOT, 'scripts', 'cmi5');
const CMI5_PLUGIN = 'https://github.com/adlnet/Moodle-mod_cmi5launch.git';
const CMI5_PLUGIN_COMMIT = '9c7d90da44035839a239380fcc2e0c7aa6910a85';
const PACKAGE_CMI5 = join(ROOT, 'out', 'sample-cmi5.zip');
/** The player as browsers reach it, and the LRS as tests read it. */
export const CMI5_PLAYER = 'http://localhost:63398';
export const CMI5_LRS = 'http://127.0.0.1:63380/xapi/';
/** A Storyline export to compare, if the user put one there (never committed). */
const STORYLINE = join(ROOT, 'private', 'storyline-comparison.zip');

const VERSIONS = {
  4.5: { branch: 'MOODLE_405_STABLE', project: 'haoua-moodle-405', port: 8045, public: false },
  5.3: { branch: 'MOODLE_503_STABLE', project: 'haoua-moodle-503', port: 8053, public: true },
};
const IMAGES = ['moodlehq/moodle-php-apache:8.3', 'postgres:17', 'alpine/git'];

function version(name) {
  const found = VERSIONS[name];
  if (!found) throw new Error(`Unknown Moodle version "${name}". Use 4.5 or 5.3.`);
  return { name, ...found };
}

function run(command, args, options = {}) {
  console.log(`> ${command} ${args.join(' ')}`);
  return execFileSync(command, args, { stdio: 'inherit', ...options });
}

/** docker compose for one version, with moodle-docker's files and ours. */
function compose(v, args, options = {}) {
  const files = ['base.yml', 'db.pgsql.yml', 'webserver.port.yml'].map((f) => join(DOCKER, f));
  files.push(join(SCRIPTS, 'compose.haoua.yml'));
  if (v.public) files.push(join(SCRIPTS, 'compose.public.yml'));
  // The cmi5 player, its database and the LRS, on the same network as Moodle (stage 4D).
  files.push(join(CMI5, 'compose.cmi5.yml'));
  const env = {
    ...process.env,
    COMPOSE_PROJECT_NAME: v.project,
    // base.yml needs a folder here; compose.haoua.yml mounts the code volume over it.
    MOODLE_DOCKER_WWWROOT: HOME,
    ASSETDIR: join(DOCKER, 'assets'),
    MOODLE_DOCKER_DB: 'pgsql',
    MOODLE_DOCKER_PHP_VERSION: '8.3',
    MOODLE_DOCKER_WEB_HOST: 'localhost',
    MOODLE_DOCKER_WEB_PORT: String(v.port),
    MOODLE_DOCKER_BROWSER_TAG: 'unused',
    MOODLE_DOCKER_TIMEOUT_FACTOR: '1',
    HAOUA_MOODLE_SCRIPTS: join(SCRIPTS, 'php'),
    HAOUA_MOODLE_SCRIPTS_ROOT: SCRIPTS,
    HAOUA_MOODLE_PACKAGE_DIR: join(ROOT, 'out'),
    HAOUA_MOODLE_PRIVATE_DIR: join(ROOT, 'private'),
    HAOUA_CMI5_SCRIPTS: CMI5,
    HAOUA_PLAYER_ROOT: '',
    HAOUA_PLAYER_PUBLIC: CMI5_PLAYER,
  };
  const fileArgs = files.flatMap((file) => ['-f', file]);
  // Output goes to the terminal unless the caller wants it (pipe) or not at all (quiet). Docker's
  // errors are kept either way, so a failure shows what Docker said.
  const capture = options.stdio === 'pipe' || options.quiet;
  const result = spawnSync('docker', ['compose', ...fileArgs, ...args], {
    env,
    encoding: 'utf8',
    stdio: capture ? ['ignore', 'pipe', 'pipe'] : 'inherit',
    maxBuffer: 64 * 1024 * 1024,
  });
  if (result.error) throw new StepFailed(`Docker could not be run: ${result.error.message}`);
  if (result.status !== 0) {
    const said = capture ? (result.stderr || result.stdout || '').trim() : '';
    throw new StepFailed(
      `"docker compose ${args.join(' ')}" failed for Moodle ${v.name}.` +
        (said ? `\nDocker said:\n${said}` : ' Docker’s message is above.'),
    );
  }
  return result.stdout ?? '';
}

/** A step that failed, with what to tell the user; printed without a Node stack trace. */
class StepFailed extends Error {}

/** Stops with a plain sentence when Docker isn't installed or its engine isn't running. */
function requireDocker() {
  const info = spawnSync('docker', ['info', '--format', '{{.ServerVersion}}'], {
    encoding: 'utf8',
  });
  if (info.error) {
    throw new StepFailed(
      'Docker isn’t installed, or isn’t on the PATH. Install Docker Desktop, start it, then run this again.',
    );
  }
  if (info.status !== 0) {
    throw new StepFailed(
      'Docker Desktop isn’t running. Start it, wait for the engine to start, then run this again.',
    );
  }
}

/** Runs PHP in the web server, from Moodle's folder. */
function php(v, args, options = {}) {
  return compose(v, ['exec', '-T', 'webserver', 'php', ...args], options);
}

function get() {
  mkdirSync(HOME, { recursive: true });
  if (!existsSync(DOCKER)) {
    run('git', ['clone', '--depth', '1', 'https://github.com/moodlehq/moodle-docker.git', DOCKER]);
  }
}

/** Runs a shell command in a throwaway container with the version's code volume at /code. */
function inCodeVolume(v, script, input) {
  return execFileSync(
    'docker',
    [
      'run',
      '--rm',
      '-i',
      '--entrypoint',
      'sh',
      '-v',
      `${v.project}_code:/code`,
      'alpine/git',
      '-c',
      script,
    ],
    {
      input,
      encoding: 'utf8',
      stdio: [input === undefined ? 'ignore' : 'pipe', 'pipe', 'inherit'],
    },
  );
}

/** A shallow clone of the version's Moodle branch in its code volume, made once. */
function cloneCode(v) {
  const present = inCodeVolume(v, 'test -f /code/composer.json && echo yes || echo no').trim();
  if (present === 'yes') return;
  console.log(`Cloning Moodle ${v.name} (${v.branch}) into the volume ${v.project}_code…`);
  inCodeVolume(
    v,
    `git clone --quiet --depth 1 --single-branch --branch ${v.branch} https://github.com/moodle/moodle.git /tmp/moodle && cp -a /tmp/moodle/. /code/`,
  );
}

/** config.php from moodle-docker's template; mail is off, as there is no mail service. */
function writeConfig(v) {
  const template = readFileSync(join(DOCKER, 'config.docker-template.php'), 'utf8');
  const setup = "require_once(__DIR__ . '/lib/setup.php');";
  if (!template.includes(setup)) throw new Error('moodle-docker config template changed');
  // No developer footer or debugging messages either: pages look as on a real site.
  const ours = [
    '$CFG->noemailever = true;',
    '$CFG->perfdebug = 7;',
    '$CFG->debugpageinfo = 0;',
    '$CFG->debugdisplay = 0;',
  ].join('\n');
  const config = template.replace(setup, `${ours}\n\n${setup}`);
  inCodeVolume(v, 'cat > /code/config.php', config);
}

function waitForDatabase(v) {
  for (let i = 0; i < 60; i++) {
    const ready = spawnSync('docker', ['exec', `${v.project}-db-1`, 'pg_isready', '-U', 'moodle']);
    if (ready.status === 0) return;
    spawnSync(process.execPath, ['-e', 'setTimeout(() => {}, 2000)']);
  }
  throw new Error('The Moodle database did not start.');
}

function installed(v) {
  const probe = spawnSync(
    'docker',
    ['exec', `${v.project}-webserver-1`, 'php', 'admin/cli/cfg.php', '--name=release'],
    { encoding: 'utf8' },
  );
  return probe.status === 0 && probe.stdout.trim() !== '';
}

function up(name) {
  const v = version(name);
  get();
  for (const other of Object.keys(VERSIONS).filter((n) => n !== name)) stop(other, true);
  // Compose makes the code volume; it is filled before the web server starts.
  compose(v, ['create', 'webserver']);
  cloneCode(v);
  writeConfig(v);
  installCmi5Plugin(v);
  compose(v, ['up', '-d', 'webserver', 'catapult-player']);
  waitForDatabase(v);
  if (!installed(v)) {
    php(v, [
      'admin/cli/install_database.php',
      '--agree-license',
      '--fullname=Haoua test Moodle',
      '--shortname=haoua',
      '--summary=Local test site for Haoua Studio packages',
      '--adminpass=test',
      '--adminemail=admin@example.com',
    ]);
  }
  // A plugin added since the site was installed (the cmi5 plugin) is installed here.
  php(v, ['admin/cli/upgrade.php', '--non-interactive']);
  if (![PACKAGE, PACKAGE_12, PACKAGE_CMI5, ...EXTRA].every((file) => existsSync(file))) {
    packageSample();
  }
  waitForPlayer();
  const fileName = (file) => file.split(/[\\/]/).pop();
  php(v, [
    '/haoua/setup.php',
    `--package=/haoua-package/${fileName(PACKAGE)}`,
    `--package12=/haoua-package/${fileName(PACKAGE_12)}`,
    ...(existsSync(STORYLINE) ? [`--storyline=/haoua-private/${fileName(STORYLINE)}`] : []),
    `--cmi5=/haoua-package/${fileName(PACKAGE_CMI5)}`,
    ...(extraPackages().length
      ? [
          `--extra=${extraPackages()
            .map((file) => `/haoua-package/${file}`)
            .join(',')}`,
        ]
      : []),
  ]);
  console.log(`Moodle ${name} is ready at http://localhost:${v.port}/ (admin / test).`);
}

/**
 * ADL's cmi5 Launch Link plugin in the version's code volume, at its fixed commit. Moodle 5.1 and
 * later keep plugins under public/.
 */
function installCmi5Plugin(v) {
  const folder = v.public ? '/code/public/mod/cmi5launch' : '/code/mod/cmi5launch';
  inCodeVolume(
    v,
    [
      `if [ ! -d ${folder}/.git ]; then git clone --quiet ${CMI5_PLUGIN} ${folder}; fi`,
      `cd ${folder} && git fetch --quiet origin ${CMI5_PLUGIN_COMMIT} 2>/dev/null; git checkout --quiet ${CMI5_PLUGIN_COMMIT}`,
    ].join(' && '),
  );
}

/** Waits until ADL's cmi5 player answers (it asks for its key: 401). */
function waitForPlayer() {
  for (let i = 0; i < 60; i++) {
    const probe = spawnSync(process.execPath, [
      '-e',
      `fetch('${CMI5_PLAYER}/').then((r) => process.exit(r.status === 401 || r.status === 200 ? 0 : 1), () => process.exit(1))`,
    ]);
    if (probe.status === 0) return;
    spawnSync(process.execPath, ['-e', 'setTimeout(() => {}, 2000)']);
  }
  throw new Error('The cmi5 player did not start.');
}

/** The sample's other builds in out/, each made into an activity of its own. */
function extraPackages() {
  const out = join(ROOT, 'out');
  return existsSync(out)
    ? readdirSync(out).filter((file) =>
        new RegExp(`^(${EXTRA_BUILDS.join('|')})-(2004|12)\\.zip$`).test(file),
      )
    : [];
}

function stop(name, quiet = false) {
  if (!existsSync(DOCKER)) return;
  compose(version(name), ['stop'], quiet ? { quiet: true } : {});
}

/** Removes the containers, the database and the code volume of one version. */
function down(name) {
  if (!existsSync(DOCKER)) return;
  compose(version(name), ['down', '--volumes']);
}

function report(name, activity = 'haoua-main') {
  const out = php(version(name), ['/haoua/report.php', `--activity=${activity}`], {
    stdio: 'pipe',
  });
  process.stdout.write(out);
}

/** The sample, published both ways (decision 37), for the admins to compare. */
function packageSample() {
  run('pnpm', ['package:sample'], { cwd: ROOT, shell: true });
  run('pnpm', ['package:sample12'], { cwd: ROOT, shell: true });
  const sample = JSON.parse(readFileSync(join(ROOT, SAMPLE_COURSE), 'utf8'));
  // The same course, expired on 1 January 2020 (ADR 0025).
  const expired = structuredClone(sample);
  expired.settings.expiresOn = '2020-01-01';
  pack('expired', expired);
  pack('quiz', quizCourse(sample));
  pack('video', videoCourse(sample), videoAssets());
  pack('lrs', lrsCourse(sample));
  pack('phase5', phase5Course(sample));
  pack('limits', limitsCourse(sample));
  packCmi5(sample);
}

/**
 * The sample with "Also send detailed tracking to an LRS" (stage 4E), to the SQL LRS next to
 * Moodle, as Publish would write it: what Moodle's SCORM player gives the course as the learner
 * ID is what the LRS gets (24 Nov). The LMS address is the one an author would type, the same
 * for 4.5 and 5.3.
 */
function lrsCourse(sample) {
  const course = structuredClone(sample);
  course.tracking = {
    courseIri: `https://moodle.haoua.test/xapi/courses/${course.id}`,
    level: 'standard',
    lrs: {
      endpoint: 'http://127.0.0.1:63380/xapi/',
      authorization: `Basic ${Buffer.from('haoua-key:haoua-secret').toString('base64')}`,
      homePage: 'https://moodle.haoua.test',
    },
  };
  return course;
}

/** The sample as cmi5 (stage 4B), with the tracking section Publish would write. */
function packCmi5(sample) {
  const course = structuredClone(sample);
  course.tracking = {
    courseIri: `https://moodle.haoua.test/xapi/courses/${course.id}`,
    level: 'standard',
    cmi5: { moveOn: 'CompletedAndPassed', masteryScore: 0.8, launchMethod: 'AnyWindow' },
  };
  const json = join(ROOT, 'out', 'cmi5-course.json');
  writeFileSync(json, JSON.stringify(course));
  run(
    'cargo',
    [
      ...['run', '-q', '-p', 'haoua-packager', '--bin', 'haoua-pack', '--'],
      ...['--course', json, '--assets', 'samples/assets', '--player', 'packages/player/dist'],
      ...['--fonts', 'packages/player/fonts', '--standard', 'cmi5', '--out', PACKAGE_CMI5],
    ],
    { cwd: ROOT },
  );
}

/** Writes a build of the sample to out/ and packages it in both standards. */
function pack(build, course, assets = 'samples/assets') {
  const json = join(ROOT, 'out', `${build}-course.json`);
  writeFileSync(json, JSON.stringify(course));
  for (const [standard, name] of [
    ['2004', '2004'],
    ['1.2', '12'],
  ]) {
    run(
      'cargo',
      [
        ...['run', '-q', '-p', 'haoua-packager', '--bin', 'haoua-pack', '--'],
        ...['--course', json, '--assets', assets, '--player', 'packages/player/dist'],
        ...['--fonts', 'packages/player/fonts', '--standard', standard],
        ...['--out', join(ROOT, 'out', `${build}-${name}.zip`)],
      ],
      { cwd: ROOT },
    );
  }
}

/**
 * The sample with stage V's quiz (ADR 0026): "Three warning signs" graded (right when the
 * learner has opened the sender's sign, reported as Q02), and after the multiple choice question
 * a multiple response one (Q03, "which should you not do": A, B and D are right),
 * all scored by the one result slide.
 */
function quizCourse(sample) {
  const course = structuredClone(sample);
  const signs = course.slides.find((slide) => slide.title.en === 'Three warning signs');
  const hotspot = signs.base.objects.find((object) => object.type === 'hotspot');
  signs.kind = 'question';
  signs.question = {
    reportingId: 'Q02',
    type: 'graded',
    prompt: { ...signs.title },
    choices: [],
    correctChoiceId: null,
    correctWhen: {
      match: 'all',
      conditions: [{ kind: 'state', objectId: hotspot.id, is: true, state: 'visited' }],
    },
    shuffle: false,
    points: 1,
    showResultOnChoices: true,
    feedback: { correctLayerId: null, incorrectLayerId: null },
  };
  for (const trigger of signs.base.triggers) {
    if (trigger.event.type === 'click' && trigger.event.target.kind === 'player') {
      trigger.actions = [{ type: 'submitAnswer' }, ...trigger.actions];
    }
  }
  const at = course.slides.findIndex((slide) => slide.question?.type === 'multipleChoice');
  // A copy of the question with its own IDs: s0… becomes m0…, Q01 becomes Q03.
  const several = JSON.parse(
    JSON.stringify(course.slides[at]).replaceAll('"s0', '"m0').replaceAll('Q01', 'Q03'),
  );
  several.question.type = 'multipleResponse';
  several.question.prompt = {
    en: 'Which of these should you NOT do with a phishing email?',
    ar: 'أيّ مما يلي يجب ألّا تفعله مع رسالة تصيّد احتيالي؟',
  };
  const [a, b, , d] = several.question.choices.map((choice) => choice.id);
  several.question.correctChoiceId = null;
  several.question.correctChoiceIds = [a, b, d];
  course.slides.splice(at + 1, 0, several);
  return course;
}

/** The sample's pictures and the end-to-end tests' generated video, for the video build. */
function videoAssets() {
  const folder = join(ROOT, 'out', 'video-assets');
  rmSync(folder, { recursive: true, force: true });
  mkdirSync(folder, { recursive: true });
  for (const file of readdirSync(join(ROOT, 'samples', 'assets'))) {
    writeFileSync(join(folder, file), readFileSync(join(ROOT, 'samples', 'assets', file)));
  }
  // e2e/test-video.ts holds the clip as base64 strings (scripts/make-test-video.mjs).
  const source = readFileSync(join(ROOT, 'e2e', 'test-video.ts'), 'utf8');
  const list = source.slice(source.indexOf('TEST_VIDEO_BASE64 = ['));
  const base64 = [...list.slice(0, list.indexOf(']')).matchAll(/'([A-Za-z0-9+/=]+)'/g)]
    .map((match) => match[1])
    .join('');
  writeFileSync(join(folder, 'welcome.mp4'), Buffer.from(base64, 'base64'));
  return folder;
}

/**
 * The sample with a video (stage Y, ADR 0030): the generated three-second clip on its second
 * slide, playing with the slide, captioned in both languages; when it finishes, the course goes
 * to the next slide (the user's common pattern, 15 Nov).
 */
function videoCourse(sample) {
  const course = structuredClone(sample);
  const slide = course.slides.find((candidate) => candidate.title.en === 'Spot the phishing email');
  const model = slide.base.objects[0];
  course.assets.push({
    key: 'welcome.mp4',
    sha256: 'welcome',
    ext: 'mp4',
    mime: 'video/mp4',
    bytes: 42_000,
    name: 'Welcome.mp4',
    width: 160,
    height: 90,
    durationMs: 3000,
  });
  slide.durationMs = 20_000;
  slide.base.objects.push({
    ...structuredClone(model),
    id: 'video0000001',
    name: 'Welcome',
    type: 'video',
    geometry: { base: { x: 800, y: 420, width: 320, height: 180, rotation: 0 } },
    altText: { en: 'A bar moves across the screen', ar: 'شريط يتحرك عبر الشاشة' },
    timeline: { startMs: 0, endMs: null },
    animations: [],
    hiddenAtStart: false,
    media: { base: 'welcome.mp4' },
    poster: { base: null },
    fit: 'contain',
    start: 'timeline',
    muted: false,
    captions: {
      en: [
        { atMs: 0, endMs: 1400, lines: ['Welcome to the course.'] },
        { atMs: 1400, endMs: 3000, lines: ['Let us begin.'] },
      ],
      ar: [
        { atMs: 0, endMs: 1400, lines: ['مرحباً بك في الدورة.'] },
        { atMs: 1400, endMs: 3000, lines: ['لنبدأ.'] },
      ],
    },
  });
  for (const key of ['content', 'textDirection', 'style', 'states'])
    delete slide.base.objects.at(-1)[key];
  slide.base.triggers.push({
    id: 'trigger0ended',
    enabled: true,
    event: { type: 'mediaEnd', objectId: 'video0000001' },
    conditions: [],
    actions: [{ type: 'jumpToSlide', target: { kind: 'next' } }],
  });
  return course;
}

function test(names) {
  packageSample();
  let failed = false;
  for (const name of names) {
    up(name);
    const result = spawnSync(
      'pnpm',
      ['exec', 'playwright', 'test', '--config', 'playwright.moodle.config.ts'],
      { cwd: ROOT, stdio: 'inherit', shell: true, env: { ...process.env, HAOUA_MOODLE: name } },
    );
    if (result.status !== 0) failed = true;
    stop(name);
  }
  if (failed) process.exit(1);
}

function remove() {
  for (const name of Object.keys(VERSIONS)) down(name);
  spawnSync('docker', ['image', 'rm', ...IMAGES], { stdio: 'inherit' });
  rmSync(HOME, { recursive: true, force: true });
  console.log('Removed the local Moodle sites, their images and private/moodle.');
}

const all = (arg) => (!arg || arg === 'all' ? Object.keys(VERSIONS) : [arg]);
const [command, arg, extra] = process.argv.slice(2);
const commands = {
  get,
  up: () => up(arg),
  test: () => test(all(arg)),
  report: () => report(arg, extra),
  stop: () => stop(arg),
  down: () => down(arg),
  remove,
};
if (!commands[command]) {
  console.error(
    readFileSync(new URL(import.meta.url), 'utf8')
      .split('\n')
      .slice(0, 12)
      .join('\n'),
  );
  process.exit(1);
}
try {
  // Everything but cloning moodle-docker needs the Docker engine.
  if (command !== 'get') requireDocker();
  commands[command]();
} catch (error) {
  // A known failure is said plainly; anything else keeps its message, without a stack trace.
  console.error(
    error instanceof StepFailed ? error.message : `The Moodle script stopped: ${error.message}`,
  );
  process.exit(1);
}

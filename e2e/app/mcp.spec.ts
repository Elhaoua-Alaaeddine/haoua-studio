import { type Browser, expect, test } from '@playwright/test';
import { command, connectToApp, editorWindow } from './app';

// Stage P (ADR 0037): our own MCP test client. It starts `haoua-editor.exe --mcp` as an AI app
// would, speaks MCP over its standard input and output, and reaches the running app through
// the named pipe. The settings folder and the pipe are this test run's own (see
// playwright.app.config.ts), so an installed Haoua or the author's settings are never touched.

/** Node's modules, typed by hand: the e2e sources have no Node types. */
interface Child {
  pid?: number;
  stdin: { write(text: string): void; end(): void };
  stdout: unknown;
}
const host = (
  globalThis as unknown as {
    process: { env: Record<string, string | undefined>; getBuiltinModule(name: string): unknown };
  }
).process;
const { spawn, execFileSync } = host.getBuiltinModule('node:child_process') as {
  spawn(
    command: string,
    args: string[],
    options: { env: Record<string, string | undefined> },
  ): Child;
  execFileSync(
    command: string,
    args: string[],
    options: { encoding?: 'utf8'; stdio?: 'ignore' },
  ): string;
};
const { readFileSync } = host.getBuiltinModule('node:fs') as {
  readFileSync(path: string, encoding: 'utf8'): string;
};
const { createInterface } = host.getBuiltinModule('node:readline') as {
  createInterface(options: { input: unknown }): {
    on(event: 'line', listener: (line: string) => void): void;
  };
};
const { join } = host.getBuiltinModule('node:path') as { join(...parts: string[]): string };

/**
 * Built by `tauri dev`, which the app tests start; paths are from the repository's root. `pnpm
 * verify --fresh` keeps the Rust build folder outside the clone (CARGO_TARGET_DIR).
 */
const EXE = join(host.env.CARGO_TARGET_DIR ?? 'target', 'debug', 'haoua-editor.exe');

/** A minimal MCP client over a child process's standard input and output. */
class TestClient {
  private next = 0;
  private readonly waiting = new Map<number, (message: Record<string, unknown>) => void>();
  readonly process: Child;

  constructor() {
    this.process = spawn(EXE, ['--mcp'], { env: host.env });
    createInterface({ input: this.process.stdout }).on('line', (line) => {
      const message = JSON.parse(line) as Record<string, unknown>;
      this.waiting.get(message.id as number)?.(message);
    });
  }

  send(method: string, params: Record<string, unknown> = {}): Promise<Record<string, unknown>> {
    this.next += 1;
    const id = this.next;
    return new Promise((done) => {
      this.waiting.set(id, done);
      this.process.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
    });
  }

  async call(tool: string, args: Record<string, unknown> = {}) {
    const reply = await this.send('tools/call', { name: tool, arguments: args });
    const result = reply.result as { isError: boolean; content: Array<{ text: string }> };
    return { error: result.isError, text: result.content[0]?.text ?? '' };
  }

  stop() {
    this.process.stdin.end();
    // The process this test started, by its ID only.
    if (this.process.pid)
      execFileSync('taskkill', ['/PID', String(this.process.pid), '/T', '/F'], { stdio: 'ignore' });
  }
}

let browser: Browser;
test.beforeAll(async () => {
  browser = await connectToApp();
});
test.afterAll(async () => {
  await browser?.close();
});

test('an AI app reaches the open window through --mcp, only as the author allows', async () => {
  const editor = await editorWindow(browser);
  const client = new TestClient();
  try {
    const hello = await client.send('initialize', {
      protocolVersion: '2025-06-18',
      capabilities: {},
      clientInfo: { name: 'Test client', version: '1.0' },
    });
    expect((hello.result as { serverInfo: { name: string } }).serverInfo.name).toBe('haoua-studio');
    const tools = (await client.send('tools/list')).result as { tools: Array<{ name: string }> };
    expect(tools.tools.map((tool) => tool.name)).toEqual([
      'get_authoring_guide',
      'get_course_outline',
      'check_outline',
      'import_outline',
      'new_project_from_outline',
    ]);

    // Off until the author turns it on.
    expect((await client.call('get_authoring_guide')).text).toContain("doesn't let AI apps use it");
    expect((await command(editor, 'ai_set_enabled', { enabled: true })).ok).toBe(true);

    // A new app: the real window asks the author, by the name the app reports.
    const asked = client.call('check_outline', {
      outline: '{"format":"haoua-outline","version":1,"slides":[{"layout":"titleAndBody"}]}',
    });
    const ask = editor.getByRole('dialog', { name: 'Allow “Test client” to use Haoua Studio?' });
    await ask.getByRole('button', { name: 'Allow', exact: true }).click();
    const checked = await asked;
    expect(checked.error).toBe(false);
    // With or without an open project, the check says the slide has no id.
    expect(checked.text).toContain("Haoua can't tell which slide of the script this is");
    const settings = JSON.parse(
      readFileSync(join(host.env.HAOUA_AI_DIR ?? '', 'ai-assistants.json'), 'utf8'),
    );
    expect(settings).toMatchObject({ enabled: true, apps: { 'Test client': true } });

    // No network port: the --mcp process listens on nothing.
    const listening = execFileSync(
      'powershell',
      [
        '-NoProfile',
        '-Command',
        `@(Get-NetTCPConnection -State Listen -OwningProcess ${client.process.pid} -ErrorAction SilentlyContinue).Count`,
      ],
      { encoding: 'utf8' },
    ).trim();
    expect(listening).toBe('0');

    // Refused, then turned off: the app is told, and nothing reaches the window.
    expect(
      (await command(editor, 'ai_decide', { appName: 'Test client', allowed: false })).ok,
    ).toBe(true);
    expect((await client.call('get_course_outline')).text).toContain("hasn't allowed Test client");
    expect((await command(editor, 'ai_set_enabled', { enabled: false })).ok).toBe(true);
    expect((await client.call('get_course_outline')).text).toContain("doesn't let AI apps use it");
  } finally {
    client.stop();
    await command(editor, 'ai_set_enabled', { enabled: false });
  }
});

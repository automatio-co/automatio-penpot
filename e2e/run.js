// Opens the plugin in a real Penpot at localhost:9001 and works through it. automatio.ai is played by this script.
import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { chromium } from '@playwright/test';

const PENPOT = 'http://localhost:9001';
const PLUGIN = 'http://localhost:4400';
const LOGIN = { email: 'test@example.com', password: 'test-only-123' };
const TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', png: 'image/png' };
const PICTURE = 'https://raw.githubusercontent.com/automatio-co/automatio-wox/v1.0.0/docs/tasks.png';
const GERMAN = `[
"Aufstehen, wann Sie wollen",
"Ein Tisch, der in 15 Sekunden von 62 auf 127 cm fährt und sich vier Höhen merkt.",
"Größe wählen"
]`;
const REVIEWS = 'Solid at full height.\nQuiet motor.\nEasy to put together.';

const files = createServer(async ({ url = '/' }, response) => {
  const name = new URL(url, PLUGIN).pathname.slice(1).replace(/^(?!sample\/)/, '../plugin/');
  try {
    const content = await readFile(`e2e/${name}`);
    const type = TYPES[/** @type {keyof typeof TYPES} */ (name.split('.').pop())];
    response.writeHead(200, { 'Content-Type': type, 'Access-Control-Allow-Origin': '*' }).end(content);
  } catch {
    response.writeHead(404).end();
  }
}).listen(4400);

await mkdir('pictures', { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1390, height: 724 }, deviceScaleFactor: 2, locale: 'en-US' });
page.setDefaultTimeout(30_000);
/** @type {string[]} */
const log = [];
page.on('console', (line) => log.push(`${line.type()}: ${line.text()}`));
page.on('pageerror', (error) => log.push(`page error: ${error.stack}`));
let shots = 0;
const picture = (/** @type {string} */ name) => page.screenshot({ path: `pictures/${++shots}-${name}.png` });

/** @type {string[]} */
const goals = [];
await page.route('https://automatio.ai/api/**', async (route) => {
  const request = route.request();
  const answer = (/** @type {object} */ body, status = 200) =>
    route.fulfill({ status, json: body, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type, Authorization' } });
  if (request.method() === 'OPTIONS') return answer({});
  if (request.headers().authorization !== 'Bearer good-key') return answer({ error: 'Invalid API key' }, 401);
  if (request.url().endsWith('/me')) return answer({ balance: 1000 });
  if (request.url().endsWith('/web_screenshot')) return answer({ data: { screenshotUrl: PICTURE, title: 'Example page' } });
  if (request.method() === 'POST') {
    goals.push(request.postDataJSON().goal);
    return answer({ jobId: `job-${goals.length}`, status: 'running' });
  }
  await new Promise((resolve) => setTimeout(resolve, 1500));
  const isTexts = goals.at(-1)?.includes('JSON array');
  return answer({ status: 'completed', result: isTexts ? GERMAN : `I have the facts. Here is the text:\n\n=== TEXT ===\n\n${REVIEWS}` });
});

/** @returns {Promise<any>} */
async function rpc(/** @type {string} */ name, /** @type {object} */ data = {}) {
  const response = await page.request.post(`${PENPOT}/api/main/methods/${name}`, { data, headers: { Accept: 'application/json' } });
  assert(response.ok(), `${name}: ${response.status()} ${await response.text()}`);
  return response.json();
}

async function openPlugin(/** @type {string} */ manifest) {
  await page.keyboard.press('Control+Alt+KeyP');
  await page.getByPlaceholder(/plugin URL/i).fill(`${PLUGIN}/${manifest}`);
  await page.getByRole('button', { name: 'Install' }).click();
  await page.getByRole('button', { name: 'Allow' }).click();
  await page.getByRole('button', { name: 'Open' }).first().click();
}

try {
  const profile = await rpc('login-with-password', LOGIN);
  const file = await rpc('create-file', { name: 'Desk shop', projectId: profile.defaultProjectId });
  await page.goto(`${PENPOT}/#/workspace?team-id=${profile.defaultTeamId}&file-id=${file.id}`);
  await page.getByTestId('viewport').waitFor();
  await picture('open');

  await openPlugin('sample/manifest.json');
  await page.getByText('Product card').first().waitFor();
  await openPlugin('manifest.json');

  const panel = page.frameLocator('iframe[src*="localhost:4400"]');
  await panel.getByLabel('API key').fill('bad-key');
  await panel.getByRole('button', { name: 'Save key' }).click();
  await panel.getByText('Invalid API key').waitFor();
  await panel.getByLabel('API key').fill('good-key');
  await picture('key');
  await panel.getByRole('button', { name: 'Save key' }).click();
  await panel.getByText('Your key works').waitFor();

  await page.getByText('Product card').first().click();
  await panel.getByText('What should change in the 3 selected texts?').waitFor();
  await panel.getByLabel(/What should change/).fill('Translate into German');
  await panel.getByRole('button', { name: 'Write new texts' }).click();
  await panel.getByRole('button', { name: 'Put into the design' }).waitFor();
  assert(goals.at(-1)?.includes('Stand up when you want to'), goals.at(-1));
  await picture('new-texts');
  await panel.getByRole('button', { name: 'Put into the design' }).click();
  await panel.getByText('The new texts are in the design.').waitFor();
  await page.waitForTimeout(1500);
  await picture('written');
  await page.keyboard.press('Control+z');

  await panel.getByRole('tab', { name: 'Ask' }).click();
  await panel.getByLabel('What do you need?').fill('Three short reviews of a standing desk, one per line');
  await panel.getByRole('button', { name: 'Ask' }).click();
  await panel.getByLabel('Answer').waitFor();
  assert.equal(await panel.getByLabel('Answer').inputValue(), REVIEWS);
  await panel.getByRole('button', { name: 'Add to the design' }).click();
  await panel.getByText('The answer is in the design.').waitFor();
  await page.waitForTimeout(1500);
  await picture('answer');

  await panel.getByRole('tab', { name: 'Web page' }).click();
  await panel.getByLabel('Web address').fill('example.com');
  await panel.getByRole('button', { name: 'Add a picture of the page' }).click();
  await panel.getByText('The picture is in the design.').waitFor();
  await page.waitForTimeout(3000);
  await picture('page');
  await page.getByText('Example page').first().waitFor();
  console.log('ALL STEPS PASSED');
} catch (error) {
  await picture('stopped-here');
  console.log(await page.locator('body').ariaSnapshot().catch(String));
  console.log(log.join('\n'));
  throw error;
} finally {
  await browser.close();
  files.close();
}

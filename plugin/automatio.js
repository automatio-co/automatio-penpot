// The part that talks to automatio.ai. No Penpot and no page in here, so that the tests can run it in Node.

export const SITE = 'https://automatio.ai';
/** The API takes 25,000 characters; the instructions around the texts need some of them. */
const LONGEST_GOAL = 24_000;
const REQUEST_TIMEOUT_MS = 90_000;
const LONGEST_PAUSE_MS = 60_000;

/** @typedef {{ jobId: string, status: 'running' | 'awaiting_input' | 'completed' | 'failed' | 'cancelled', result?: string | null, resultWithheld?: string }} Job */

export class AutomatioError extends Error {
  /** @param {string} message @param {number} [status] no status: there was no answer */
  constructor(message, status) {
    super(message);
    this.status = status;
  }

  /** True when the same call can work a moment later. */
  get isPassing() {
    return this.status === undefined || this.status === 429 || this.status >= 500;
  }
}

export const taskUrl = (/** @type {string} */ jobId) => `${SITE}/chat/${encodeURIComponent(jobId)}`;

/**
 * @param {string} key
 * @param {string} path
 * @param {object} [body]
 * @returns {Promise<any>}
 */
export async function call(key, path, body) {
  let response;
  let text;
  try {
    response = await fetch(`${SITE}${path}`, {
      method: body ? 'POST' : 'GET',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    text = await response.text();
  } catch (error) {
    const isSlow = error instanceof Error && error.name === 'TimeoutError';
    throw new AutomatioError(isSlow ? 'Automatio took too long to answer. Try again.' : 'Could not reach Automatio. Check your internet connection.');
  }

  let answer;
  try {
    answer = JSON.parse(text);
  } catch {
    answer = undefined;
  }
  if (!response.ok) {
    const said = typeof answer?.error === 'string' ? answer.error : `Automatio answered with status ${response.status}.`;
    const action = answer?.remedy?.action;
    throw new AutomatioError(typeof action === 'string' ? `${said.replace(/[.!]?$/, '.')} ${action}` : said, response.status);
  }
  if (!answer || typeof answer !== 'object') throw new AutomatioError('Automatio sent an answer that could not be read. Try again.', 502);
  return answer;
}

/**
 * Starts a task. The same `requestId` again returns the first task, never a second one.
 * @returns {Promise<Job>}
 */
export async function startTask(/** @type {string} */ key, /** @type {string} */ goal, /** @type {string} */ requestId) {
  if (goal.length > LONGEST_GOAL) throw new AutomatioError('This is too much text for one task. Select fewer layers.', 400);
  const start = () => call(key, '/api/v1/agent', { goal, idempotencyKey: requestId });
  try {
    return await start();
  } catch (error) {
    if (error instanceof AutomatioError && error.isPassing) return start();
    throw error;
  }
}

/**
 * Asks until the task is over.
 * @returns {Promise<string>} the result
 */
export async function resultOf(/** @type {string} */ key, /** @type {string} */ jobId, pollMs = 3_000) {
  for (let failures = 0; ; ) {
    try {
      /** @type {Job} */
      const job = await call(key, `/api/v1/agent/${encodeURIComponent(jobId)}`);
      failures = 0;
      const result = job.result?.trim();
      if (job.resultWithheld) throw new AutomatioError('Automatio does not hand this result to other apps.', 403);
      if (job.status === 'awaiting_input') throw new AutomatioError('The agent needs an answer from you.', 409);
      if (job.status === 'completed' && result) return result;
      if (job.status !== 'running') throw new AutomatioError(job.status === 'cancelled' ? 'The task was stopped.' : 'The task ended without a result.', 409);
    } catch (error) {
      if (!(error instanceof AutomatioError && error.isPassing)) throw error;
      failures++;
    }
    await new Promise((resolve) => setTimeout(resolve, Math.min(pollMs * 2 ** failures, LONGEST_PAUSE_MS)));
  }
}

/** The task that changes the texts of layers. */
export const textsGoal = (/** @type {string} */ instruction, /** @type {string[]} */ texts) => `${instruction}

Do this for each text in the list below. The texts come from a user interface design, from top to bottom.
Answer with only a JSON array of ${texts.length} strings in the same order, without a code fence and without remarks.
Leave a text as it is when nothing has to change, and keep its line breaks.

${JSON.stringify(texts, null, 1)}`;

/**
 * Reads the answer to `textsGoal`.
 * @returns {string[]}
 */
export function readTexts(/** @type {string} */ result, /** @type {number} */ count) {
  let texts;
  try {
    texts = JSON.parse(result.slice(result.indexOf('['), result.lastIndexOf(']') + 1));
  } catch {
    texts = undefined;
  }
  if (!Array.isArray(texts) || texts.length !== count || texts.some((text) => typeof text !== 'string')) {
    throw new AutomatioError('The agent did not answer with one text for each layer. Try again, or say it in other words.', 422);
  }
  return texts;
}

const RULE = 'Write a line that holds only === TEXT === directly before the answer. What stands above that line is not used.';
/** An agent can begin with a remark about its work. The line separates that from the text. */
const LINE = /^[ \t*`]*={3,}[ \t]*TEXT[ \t]*={3,}[ \t*`]*$/im;
export function textOnly(/** @type {string} */ answer) {
  const line = LINE.exec(/** @type {string} */ answer);
  if (!line) return answer.trim();
  return answer.slice(line.index + line[0].length).trim() || answer.slice(0, line.index).trim();
}

export const questionGoal = (/** @type {string} */ question) =>
  `${question}\n\nThe answer goes into a text box of a design: write plain text without Markdown, and only the answer itself. ${RULE}`;

/** @returns {string | undefined} a full web address from what the user typed */
export function toWebAddress(/** @type {string} */ typed) {
  const text = typed.trim();
  if (!text || /\s/.test(text)) return undefined;
  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(text) ? text : `https://${text}`);
    return /^https?:$/.test(url.protocol) && url.hostname.includes('.') ? url.href : undefined;
  } catch {
    return undefined;
  }
}

/** @returns {Promise<{ title: string, url: string }>} the address of the picture */
export async function pictureOf(/** @type {string} */ key, /** @type {string} */ url, /** @type {boolean} */ isWholePage) {
  const { data, error } = await call(key, '/api/v1/tools/web_screenshot', { url, fullPage: isWholePage });
  if (!data?.screenshotUrl) throw new AutomatioError(typeof error === 'string' ? error : 'Automatio returned no picture.', 502);
  return { title: data.title || url, url: data.screenshotUrl };
}

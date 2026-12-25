/**
 * Prompts Utility
 * Interactive user input helpers
 */

import Enquirer from 'enquirer';
const { prompt } = Enquirer as unknown as { prompt: typeof Enquirer.prompt };

type Question = Parameters<typeof prompt>[0];

let assumeYes = false;

export function setAssumeYes(value: boolean): void {
  assumeYes = value;
}

export function isAssumeYes(): boolean {
  return assumeYes || process.env.COSMIC_YES === '1';
}

// Time for keys that arrived just before the end of the input to be handled.
const INPUT_END_GRACE_MS = 500;

const NO_ANSWER = Symbol('no answer');

/**
 * Ask a question. In a terminal this waits for the user. Otherwise it reads
 * piped input, and resolves to NO_ANSWER when the input ends first. Without
 * that, the prompt never settles and the command exits without doing anything.
 */
async function ask<T>(question: Question): Promise<T | typeof NO_ANSWER> {
  const { stdin } = process;
  if (stdin.isTTY) return (await prompt<{ value: T }>(question)).value;
  if (stdin.readableEnded || stdin.destroyed) return NO_ANSWER;

  let timer: ReturnType<typeof setTimeout> | undefined;
  let onEnd: () => void = () => {};
  const ended = new Promise<typeof NO_ANSWER>((resolve) => {
    onEnd = () => {
      timer = setTimeout(() => {
        // Move off the line the unanswered prompt is on.
        process.stdout.write('\n');
        resolve(NO_ANSWER);
      }, INPUT_END_GRACE_MS);
    };
    stdin.once('end', onEnd);
  });

  try {
    return await Promise.race([
      prompt<{ value: T }>(question).then((response) => response.value),
      ended,
    ]);
  } finally {
    stdin.off('end', onEnd);
    clearTimeout(timer);
  }
}

async function askRequired<T>(message: string, question: Question): Promise<T> {
  const answer = await ask<T>(question);
  if (answer === NO_ANSWER) {
    throw new Error(
      `No answer for "${message}". Pass it as a flag, pipe it in, or re-run in a terminal.`
    );
  }
  return answer as T;
}

/**
 * Prompt for text input
 */
export async function text(options: {
  message: string;
  initial?: string;
  required?: boolean;
}): Promise<string> {
  const question = {
    type: 'input' as const,
    name: 'value',
    message: options.message,
    initial: options.initial,
    validate: options.required
      ? (value: string) => (value.trim() ? true : 'This field is required')
      : undefined,
  };
  if (options.required) return askRequired<string>(options.message, question);

  const answer = await ask<string>(question);
  return answer === NO_ANSWER ? (options.initial ?? '') : answer;
}

/**
 * Prompt for password input
 */
export async function password(options: {
  message: string;
  required?: boolean;
}): Promise<string> {
  return askRequired<string>(options.message, {
    type: 'password',
    name: 'value',
    message: options.message,
    validate: options.required
      ? (value: string) => (value.trim() ? true : 'This field is required')
      : undefined,
  } as Question);
}

/**
 * Prompt for confirmation of the action the user asked for. `--yes` approves it.
 */
export async function confirm(options: {
  message: string;
  initial?: boolean;
}): Promise<boolean> {
  if (isAssumeYes()) return true;
  const answer = await ask<boolean>({
    type: 'confirm',
    name: 'value',
    message: options.message,
    initial: options.initial ?? false,
  });
  if (answer === NO_ANSWER) {
    throw new Error(`"${options.message}" needs an answer. Re-run with --yes to approve it.`);
  }
  return answer;
}

/**
 * Offer something the user didn't ask for, such as starting a chat or replacing
 * a file. `--yes` and input that ends without an answer both decline it.
 */
export async function offer(options: {
  message: string;
  initial?: boolean;
}): Promise<boolean> {
  if (isAssumeYes()) return false;
  const answer = await ask<boolean>({
    type: 'confirm',
    name: 'value',
    message: options.message,
    initial: options.initial ?? false,
  });
  return answer === NO_ANSWER ? false : answer;
}

/**
 * Prompt for selection from a list
 */
export async function select<T extends string>(options: {
  message: string;
  choices: Array<{ name: T; message?: string; hint?: string } | T>;
  initial?: number;
}): Promise<T> {
  return askRequired<T>(options.message, {
    type: 'select',
    name: 'value',
    message: options.message,
    choices: options.choices.map((choice) =>
      typeof choice === 'string' ? { name: choice, message: choice } : choice
    ),
    initial: options.initial,
  } as Question);
}

/**
 * Prompt for multiple selections from a list
 */
export async function multiselect<T extends string>(options: {
  message: string;
  choices: Array<{ name: T; message?: string; hint?: string } | T>;
  initial?: number[];
}): Promise<T[]> {
  return askRequired<T[]>(options.message, {
    type: 'multiselect',
    name: 'value',
    message: options.message,
    choices: options.choices.map((choice) =>
      typeof choice === 'string' ? { name: choice, message: choice } : choice
    ),
    initial: options.initial,
  } as Question);
}

/**
 * Prompt for number input
 */
export async function number(options: {
  message: string;
  initial?: number;
  min?: number;
  max?: number;
}): Promise<number> {
  return askRequired<number>(options.message, {
    type: 'numeral',
    name: 'value',
    message: options.message,
    initial: options.initial,
    min: options.min,
    max: options.max,
  } as Question);
}

/**
 * Prompt for autocomplete selection
 */
export async function autocomplete<T extends string>(options: {
  message: string;
  choices: Array<{ name: T; message?: string } | T>;
  limit?: number;
}): Promise<T> {
  return askRequired<T>(options.message, {
    type: 'autocomplete',
    name: 'value',
    message: options.message,
    choices: options.choices.map((choice) =>
      typeof choice === 'string' ? { name: choice, message: choice } : choice
    ),
    limit: options.limit || 10,
  } as Question);
}

/**
 * Prompt for form input (multiple fields)
 */
export async function form<T extends Record<string, string>>(options: {
  message: string;
  choices: Array<{
    name: keyof T;
    message: string;
    initial?: string;
  }>;
}): Promise<T> {
  return askRequired<T>(options.message, {
    type: 'form',
    name: 'value',
    message: options.message,
    choices: options.choices,
  } as Question);
}

export default {
  text,
  password,
  confirm,
  offer,
  select,
  multiselect,
  number,
  autocomplete,
  form,
};

/** Checks a contact message. The browser and the server both use this file. */
import { topics, type Topic } from '../config/topics.ts';

export const limits = { name: 100, company: 150, email: 254, message: 5000 } as const;

export interface ContactMessage {
  name: string;
  company: string;
  email: string;
  topic: Topic;
  message: string;
}
export type Field = keyof ContactMessage;
export type Problem = 'required' | 'invalid' | 'tooLong';
export type Result =
  | { ok: true; message: ContactMessage }
  | { ok: false; problems: Partial<Record<Field, Problem>> };

export const isTopic = (value: unknown): value is Topic =>
  (topics as readonly unknown[]).includes(value);

const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
/** One line only, so a name can never add extra email headers. */
const line = (value: unknown) => text(value).replace(/[\s\p{Cc}]+/gu, ' ');

export function validate(input: Record<string, unknown>): Result {
  const name = line(input.name);
  const company = line(input.company);
  const email = text(input.email);
  const message = text(input.message);
  const problems: Partial<Record<Field, Problem>> = {};

  if (!name) problems.name = 'required';
  else if (name.length > limits.name) problems.name = 'tooLong';

  if (company.length > limits.company) problems.company = 'tooLong';

  if (!email) problems.email = 'required';
  else if (email.length > limits.email) problems.email = 'tooLong';
  else if (!/^[^\s@<>(),;:"\\]+@[^\s@<>(),;:"\\]+\.[^\s@<>(),;:"\\.]{2,}$/.test(email))
    problems.email = 'invalid';

  if (!message) problems.message = 'required';
  else if (message.length > limits.message) problems.message = 'tooLong';

  const { topic } = input;
  if (!isTopic(topic)) return { ok: false, problems: { ...problems, topic: 'invalid' } };
  if (Object.keys(problems).length > 0) return { ok: false, problems };
  return { ok: true, message: { name, company, email, topic, message } };
}

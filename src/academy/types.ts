/** The parts of Cloudflare's D1 database and Stream that this site uses. */
export interface Statement {
  bind(...values: (string | number | null)[]): Statement;
  first<T>(): Promise<T | null>;
  all<T>(): Promise<{ results: T[] }>;
  run(): Promise<{ meta: { changes: number; last_row_id: number } }>;
}
export interface Db {
  prepare(sql: string): Statement;
  batch(statements: Statement[]): Promise<{ meta: { changes: number } }[]>;
}
export interface StreamVideo {
  details(): Promise<{ preview?: string; readyToStream?: boolean }>;
  update(change: { requireSignedURLs: boolean }): Promise<unknown>;
  generateToken(options: { expiresAt: number }): Promise<string>;
}
export interface Stream {
  video(id: string): StreamVideo;
}

export interface User {
  id: number;
  email: string;
  name: string;
  phone: string;
  role: 'student' | 'admin';
}
export interface Course {
  id: number;
  slug: string;
  title: string;
  summary: string;
  sessions: string;
  length: string;
  note: string;
  kind: 'course' | 'tutorial';
  free: 0 | 1;
  price_egp: number | null;
  published: 0 | 1;
  position: number;
}
export interface CourseDate {
  id: number;
  course_id: number;
  /** Cairo local time, for example 2027-01-31T18:00. */
  starts_on: string;
  mode: 'online' | 'offline';
  place: string;
  join_link: string;
  seats: number;
  open: 0 | 1;
  /** Seats already booked or held. */
  taken: number;
}
export interface Lesson {
  id: number;
  course_id: number;
  title: string;
  provider: 'youtube' | 'stream';
  video_id: string;
  free: 0 | 1;
  published: 0 | 1;
  position: number;
}
export type OrderStatus = 'waiting' | 'reported' | 'confirmed' | 'rejected' | 'cancelled';
export interface Order {
  id: number;
  code: string;
  user_id: number;
  course_id: number;
  date_id: number | null;
  amount_egp: number;
  status: OrderStatus;
  payment_ref: string;
  created_at: number;
  hold_until: number;
  decided_at: number | null;
}

export type Value = string | number | null | Buffer;
export interface Statement {
  bind(...values: Value[]): Statement;
  first<T>(): Promise<T | null>;
  all<T>(): Promise<{ results: T[] }>;
  /** `changes` counts the rows that matched, `id` is the number of a new row. */
  run(): Promise<{ changes: number; id: number }>;
}
export interface Queries {
  prepare(sql: string): Statement;
}
export interface Db extends Queries {
  /** Saves everything in `work`, or nothing when it throws. */
  transaction<T>(work: (db: Queries) => Promise<T>): Promise<T>;
}
/** The parts of Cloudflare Stream that this site uses. */
export interface StreamVideo {
  details(): Promise<{ preview?: string; readyToStream?: boolean }>;
  /** `allowedOrigins` are the sites where the player may be shown. */
  update(change: { requireSignedURLs: boolean; allowedOrigins?: string[] }): Promise<unknown>;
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

import type { Lesson, Stream } from './types.ts';

/** Long enough for a lesson with pauses. After that the student reloads the page. */
const passLength = 4 * 60 * 60;

/** Call this only after canWatch said yes. Returns null when the video cannot be played. */
export async function playerAddress(stream: Stream, lesson: Lesson): Promise<string | null> {
  if (lesson.provider === 'youtube') return `https://www.youtube-nocookie.com/embed/${lesson.video_id}`;
  try {
    const video = stream.video(lesson.video_id);
    const { preview } = await video.details();
    if (!preview) return null;
    const pass = await video.generateToken({ expiresAt: Math.floor(Date.now() / 1000) + passLength });
    return `${new URL(preview).origin}/${pass}/iframe`;
  } catch {
    return null;
  }
}

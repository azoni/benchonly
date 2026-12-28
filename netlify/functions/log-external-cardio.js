import { createHash, timingSafeEqual } from 'node:crypto';
import { admin } from './utils/auth.js';

// Rows from Row Crew, as cardio workouts for the person with the same e-mail
// address.
//
// Row Crew's server calls this (its row-saved function) once it has checked who
// is signed in and has read the saved row. Both sites have the same
// CROSS_APP_SYNC_SECRET in their settings; without it here, nothing is accepted.
//
// Body: { secret, rowId, email, meters, time, calories, date }, the time in
// seconds. time, calories and date may be missing.

const hash = (value) => createHash('sha256').update(value).digest();

function keyIsRight(key) {
  const expected = process.env.CROSS_APP_SYNC_SECRET;
  return Boolean(expected) && typeof key === 'string' && timingSafeEqual(hash(key), hash(expected));
}

const inRange = (value, min, max) => (typeof value === 'number' && value >= min && value <= max ? value : null);

const reply = (statusCode, body) => ({
  statusCode,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

export const handler = async (event) => {
  if (event.httpMethod !== 'POST') return reply(405, { error: 'POST only' });

  try {
    const body = JSON.parse(event.body || '{}') || {};
    if (!keyIsRight(body.secret)) return reply(403, { error: 'Invalid secret' });

    const { rowId, email } = body;
    const meters = inRange(body.meters, 1, 100_000);
    if (typeof rowId !== 'string' || !/^[\w-]{1,100}$/.test(rowId) || typeof email !== 'string' || !email.includes('@') || !meters) {
      return reply(400, { error: 'rowId, email and meters required' });
    }
    const time = inRange(body.time, 1, 86_400);
    const calories = inRange(body.calories, 1, 20_000);
    const date = new Date(body.date);

    // Only an address that its owner has confirmed counts as the same person.
    const account = await admin.auth().getUserByEmail(email).catch((error) => {
      if (error.code === 'auth/user-not-found' || error.code === 'auth/invalid-email') return null;
      throw error;
    });
    if (!account?.emailVerified) return reply(200, { ok: true, synced: false, reason: 'User not found on BenchOnly' });

    // Calculate duration in minutes from time in seconds
    const durationMinutes = time ? Math.round(time / 60) : Math.round(meters / 100); // estimate ~100m/min if no time

    // Calculate calories — use provided or estimate from MET value for rowing (7.0 MET)
    const estimatedCalories = calories || Math.round(durationMinutes * 7.0 * 1.1); // rough estimate

    // The row's id is part of the workout's, so a row that arrives twice is added once.
    const now = admin.firestore.FieldValue.serverTimestamp();
    try {
      await admin.firestore().collection('workouts').doc(`rowcrew_${rowId}`).create({
        userId: account.uid,
        workoutType: 'cardio',
        name: 'Rowing Machine',
        activityType: 'rowing_machine',
        duration: durationMinutes,
        distance: meters,
        estimatedCalories,
        notes: `Synced from Row Crew — ${meters.toLocaleString('en-US')}m${time ? ` in ${Math.floor(time / 60)}:${String(Math.floor(time % 60)).padStart(2, '0')}` : ''}`,
        date: Number.isNaN(date.getTime()) ? new Date() : date,
        status: 'completed',
        completedAt: now,
        createdAt: now,
        updatedAt: now,
        syncSource: 'rowcrew',
      });
    } catch (error) {
      if (error.code === 6) return reply(200, { ok: true, synced: false, reason: 'Already synced' }); // ALREADY_EXISTS
      throw error;
    }

    return reply(200, { ok: true, synced: true });
  } catch (error) {
    console.error('External cardio log error:', error);
    return reply(error instanceof SyntaxError ? 400 : 500, { error: 'Could not add the row' });
  }
};

import { MongoClient } from 'mongodb';
import { readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/gss-quiz';

// CSC 308 ("Operating System") — Chapter One reading contributed by
// bissongthankgod@gmail.com, handed over as raw chapter text. Seeded
// as his pending contribution (no existing readings for the course)
// so it waits in the reviewer queue like any other submission.
// Idempotent: re-running updates content but preserves the review
// status once a reviewer has decided (approved/rejected stays put).
const AUTHOR = 'bissongthankgod@gmail.com';

async function seed() {
  const docs = JSON.parse(readFileSync(join(__dirname, '..', 'seed-data', 'csc308-os-chapter2.json'), 'utf8'));
  // Atlas free clusters can take a while to wake — fail slow, not fast.
  const c = new MongoClient(URI, { connectTimeoutMS: 30000, serverSelectionTimeoutMS: 90000, heartbeatFrequencyMS: 5000 });
  await c.connect();
  const db = c.db();
  console.log('Connected.');

  const col = db.collection('readings');
  const now = new Date().toISOString();
  for (const d of docs) {
    const filter = { courseCode: d.courseCode, title: d.title, authorEmail: AUTHOR };
    const existing = await col.findOne(filter);
    const doc = {
      courseCode: d.courseCode,
      title: d.title,
      order: d.order ?? 1,
      content: d.content,
      // New submissions wait in the review queue; re-runs keep an
      // existing verdict instead of resetting it to pending.
      status: existing?.status || 'pending',
      reviewedBy: existing?.reviewedBy ?? null,
      reviewedAt: existing?.reviewedAt ?? null,
      changeNote: null,
      references: [],
      versions: existing?.versions?.length ? existing.versions : [{ v: 1, at: now, by: AUTHOR, note: 'Submitted for review' }],
      source: 'contributor',
      authorEmail: AUTHOR,
      updatedAt: now,
    };
    if (existing) {
      if (existing.status === 'approved') { delete doc.status; delete doc.reviewedBy; delete doc.reviewedAt }
      await col.updateOne({ _id: existing._id }, { $set: doc });
      console.log(`Updated: ${d.courseCode} — ${d.title} (status: ${existing.status})`);
    } else {
      await col.insertOne({ ...doc, createdAt: now });
      console.log(`Inserted: ${d.courseCode} — ${d.title} (status: pending)`);
    }
  }

  await c.close();
  console.log('Done.');
}

seed().catch(e => { console.error('Seed failed:', e.message); process.exit(1); });

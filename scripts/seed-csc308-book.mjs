import { MongoClient } from 'mongodb';
import { readFileSync, existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));

// CSC 308 ("Operating System") — compile Bissong's chapter readings
// (Chapters One–Nine, approved) into ONE book document so it is
// findable in Search/Browse as a single item under his name:
// "Operating Systems: A Simplified Approach".
// Built from the live approved chapter readings in the DB (single
// source of truth — reviewer edits included). Idempotent: re-running
// rebuilds the compilation from current chapters and upserts.
const AUTHOR = 'bissongthankgod@gmail.com';
const APPROVER = 'davidnwachukwum@gmail.com';
const COURSE = 'CSC 308';
const BOOK_TITLE = 'Operating Systems: A Simplified Approach — Complete Book (Chapters 1–9)';

async function seed() {
  const URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/gss-quiz';
  const client = new MongoClient(URI, { connectTimeoutMS: 30000, serverSelectionTimeoutMS: 90000, heartbeatFrequencyMS: 5000 });
  await client.connect();
  const db = client.db();
  console.log('Connected.');

  const chapters = await db.collection('readings').find({
    courseCode: COURSE,
    authorEmail: AUTHOR,
    status: { $nin: ['pending', 'rejected', 'revoked'] },
    order: { $gte: 1, $lte: 9 },
  }).sort({ order: 1 }).toArray();

  if (!chapters.length) throw new Error('No approved CSC 308 chapters found to compile');
  console.log(`Compiling ${chapters.length} chapter(s):`);
  for (const c of chapters) console.log(`  ${c.order}. ${c.title} (${(c.content || '').length} chars)`);

  const head = `<h2>Operating Systems: A Simplified Approach</h2>`
    + `<p><strong>Complete book — Chapters One to Nine.</strong> Compiled from the CSC 308 chapter readings by <strong>${AUTHOR}</strong> (Chapters One–Nine: Introduction, OS Structures, Process Management, CPU Scheduling, Memory Management I &amp; II, Input/Output, Protection &amp; Security, File Systems).</p>`;
  const content = [head, ...chapters.map(c => c.content || '')].join('<hr/>');
  const words = content.replace(/<[^>]+>/g, ' ').split(/\s+/).filter(Boolean).length;
  console.log(`Book: ~${words} words / ${content.length} chars`);

  const col = db.collection('readings');
  const now = new Date().toISOString();
  const filter = { courseCode: COURSE, title: BOOK_TITLE, authorEmail: AUTHOR };
  const existing = await col.findOne(filter);
  // Cover page: env override > seed-data/csc308-book-cover.txt >
  // previously set cover > the designed default in public/covers.
  let fileCover = '';
  try {
    const cf = join(__dirname, '..', 'seed-data', 'csc308-book-cover.txt');
    if (existsSync(cf)) fileCover = readFileSync(cf, 'utf8').trim();
  } catch {}
  const coverUrl = (process.env.CSC308_BOOK_COVER_URL || '').trim() || fileCover || existing?.coverUrl || '/covers/csc308-book-cover.svg';
  const doc = {
    courseCode: COURSE,
    title: BOOK_TITLE,
    order: 0, // sits first on the course page, before Chapter One
    content,
    status: 'approved',
    reviewedBy: existing?.reviewedBy || APPROVER,
    reviewedAt: existing?.reviewedAt || now,
    changeNote: null,
    references: [],
    versions: existing?.versions?.length ? existing.versions : [{ v: 1, at: now, by: AUTHOR, note: 'Compiled book from Chapters 1-9' }],
    source: 'book',
    authorEmail: AUTHOR,
    coverUrl,
    isPublic: true,
    updatedAt: now,
  };
  if (existing) {
    await col.updateOne({ _id: existing._id }, { $set: doc });
    console.log(`Updated book: ${BOOK_TITLE}`);
  } else {
    await col.insertOne({ ...doc, createdAt: now });
    console.log(`Inserted book: ${BOOK_TITLE} (status: approved)`);
  }

  await client.close();
  console.log('Done.');
}

seed().catch(e => { console.error('Seed failed:', e.message); process.exit(1); });

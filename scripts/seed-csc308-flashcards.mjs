import { MongoClient } from 'mongodb';
import { readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/gss-quiz';

// CSC 308 flashcard decks, generated from Bissong's chapter notes
// (seed-data/csc308-ch1-flashcards.json, csc308-ch2-flashcards.json).
// Flashcards in this app are theory_references docs (question front,
// referenceAnswer back) served by /api/theory/references?withAnswer=true.
// Idempotent: upserts by (courseCode, id).
// Usage: node scripts/seed-csc308-flashcards.mjs [deck.json]  (default: ch1)
const COURSE = 'CSC 308';
// Decks are generated from Bissong's chapter notes — he is the card
// author and earns the small per-card creation credit (2 pts each).
const AUTHOR = 'bissongthankgod@gmail.com';
const DECK = process.argv[2] ? process.argv[2].split(/[\\/]/).pop() : 'csc308-ch1-flashcards.json';

async function seed() {
  const cards = JSON.parse(readFileSync(join(__dirname, '..', 'seed-data', DECK), 'utf8'));
  // Atlas free clusters can take a while to wake — fail slow, not fast.
  const c = new MongoClient(URI, { connectTimeoutMS: 30000, serverSelectionTimeoutMS: 90000, heartbeatFrequencyMS: 5000 });
  await c.connect();
  const db = c.db();
  console.log('Connected.');

  const col = db.collection('theory_references');
  const now = new Date().toISOString();
  let inserted = 0, updated = 0;
  for (const card of cards) {
    const filter = { courseCode: COURSE, id: card.id };
    const doc = {
      courseCode: COURSE,
      section: card.section || 'General',
      id: card.id,
      question: card.question,
      keywords: card.keywords || [],
      mainConcepts: card.mainConcepts || [],
      referenceAnswer: card.referenceAnswer,
      difficulty: card.difficulty || 'medium',
      maxPoints: card.maxPoints || 10,
      authorEmail: AUTHOR,
      kind: 'flashcard',
      source: 'csc308-chapter1-flashcards',
      updatedAt: now,
    };
    const existing = await col.findOne(filter);
    if (existing) {
      await col.updateOne({ _id: existing._id }, { $set: doc });
      updated++;
    } else {
      await col.insertOne({ ...doc, createdAt: now });
      inserted++;
    }
  }
  console.log(`Done. inserted=${inserted} updated=${updated} total=${cards.length}`);
  await c.close();
}

seed().catch(e => { console.error('Seed failed:', e.message); process.exit(1); });

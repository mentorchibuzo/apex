import { MongoClient } from 'mongodb'

const uri = process.env.MONGODB_URI || 'mongodb://localhost:27017/gss-quiz'
// Bounded timeouts: the driver default waits 30s for server selection, so
// one Atlas wobble hangs EVERY api route (auth included) until Vercel kills
// the function. Fail fast instead so callers return a clean error.
const options = {
  serverSelectionTimeoutMS: 8000,
  connectTimeoutMS: 8000,
  socketTimeoutMS: 30000,
  maxPoolSize: 10,
}

let client
let clientPromise

function newClientPromise() {
  client = new MongoClient(uri, options)
  return client.connect()
}

if (process.env.NODE_ENV === 'development') {
  if (!global._mongoClientPromise) {
    global._mongoClientPromise = newClientPromise()
  }
  clientPromise = global._mongoClientPromise
} else {
  clientPromise = newClientPromise()
}

export async function getDB() {
  try {
    const c = await clientPromise
    return c.db()
  } catch (e) {
    // Don't let one failed connect poison the instance forever: reset so
    // the next request retries instead of crashing every call after.
    try { await client?.close().catch(() => {}) } catch {}
    clientPromise = newClientPromise()
    if (process.env.NODE_ENV === 'development') global._mongoClientPromise = clientPromise
    const c = await clientPromise
    return c.db()
  }
}

// Hot-path indexes, ensured once per isolate (fire-and-forget: if they
// already exist this is instant, if not they build in the background and
// later requests stop full-scanning). Without these, every auth lookup
// (users.email) and every points aggregation scans entire collections —
// a big part of why the console felt frozen.
const HOT_INDEXES = {
  users: [{ email: 1 }],
  user_materials: [{ ownerEmail: 1 }, { uploaderEmail: 1 }, { reviewedBy: 1 }, { courseCode: 1, status: 1 }],
  questions: [{ authorEmail: 1 }, { reviewedBy: 1 }, { courseCode: 1 }],
  readings: [{ authorEmail: 1 }, { reviewedBy: 1 }, { courseCode: 1 }],
  curriculum_topics: [{ courseCode: 1, order: 1 }],
  curriculum_courses: [{ programmeCode: 1, level: 1 }],
  completions: [{ email: 1 }],
  contributor_claims: [{ userEmail: 1 }],
  material_votes: [{ materialKey: 1, userEmail: 1 }, { materialKey: 1, vote: 1 }],
  material_comments: [{ materialKey: 1, createdAt: -1 }],
}
const ensuredIndexes = new Set()

export async function getCollection(name) {
  const db = await getDB()
  const col = db.collection(name)
  if (HOT_INDEXES[name] && !ensuredIndexes.has(name)) {
    ensuredIndexes.add(name)
    for (const ix of HOT_INDEXES[name]) col.createIndex(ix).catch(() => {})
  }
  return col
}

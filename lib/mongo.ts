import { MongoClient, type Db } from "mongodb"

declare global {
  // eslint-disable-next-line no-var
  var __mongoClientPromise__: Promise<MongoClient> | undefined
}

let client: MongoClient
let clientPromise: Promise<MongoClient>

const uri = process.env.MONGO_URI
if (!uri) {
  throw new Error("Missing MONGO_URI environment variable")
}

if (process.env.NODE_ENV === "development") {
  if (!global.__mongoClientPromise__) {
    client = new MongoClient(uri)
    global.__mongoClientPromise__ = client.connect()
  }
  clientPromise = global.__mongoClientPromise__
} else {
  client = new MongoClient(uri)
  clientPromise = client.connect()
}

export async function getDb(dbName = process.env.MONGO_DB || "project"): Promise<Db> {
  const c = await clientPromise
  return c.db(dbName)
}

require('dotenv').config();
const { MongoClient } = require('mongodb');

async function checkBreaksCollection() {
  try {
    const client = new MongoClient(process.env.MONGO_URI);
    await client.connect();
    const db = client.db(process.env.MONGO_DB || 'project');
    
    // Check the breaks collection
    const breaks = await db.collection('breaks').find({}).toArray();
    console.log('Breaks collection contents:', breaks);
    
    await client.close();
  } catch (error) {
    console.error('Error:', error);
  }
}

checkBreaksCollection();
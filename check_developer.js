require('dotenv').config();
const { MongoClient } = require('mongodb');

async function checkDeveloperCollection() {
  try {
    const client = new MongoClient(process.env.MONGO_URI);
    await client.connect();
    const db = client.db(process.env.MONGO_DB || 'project');
    
    // Check the developer collection
    const developer = await db.collection('developer').find({}).toArray();
    console.log('Developer collection contents:', developer);
    
    await client.close();
  } catch (error) {
    console.error('Error:', error);
  }
}

checkDeveloperCollection();
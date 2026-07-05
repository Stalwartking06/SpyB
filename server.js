const express = require('express');
const cors = require('cors');
const { MongoClient, ObjectId } = require('mongodb');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 5000;
const MONGODB_URI = process.env.MONGODB_URI;

app.use(cors());
app.use(express.json());

let db = null;
let client = null;

// Connect to MongoDB
async function connectDB() {
  try {
    console.log('Connecting to MongoDB...');
    client = new MongoClient(MONGODB_URI);
    await client.connect();
    db = client.db(); // This connects to the default db specified in URI ('chatapp')
    console.log('Connected to MongoDB successfully!');
    
    // Log available collections to verify
    const collections = await db.listCollections().toArray();
    console.log('Available collections:', collections.map(c => c.name));
  } catch (error) {
    console.error('Error connecting to MongoDB:', error);
    process.exit(1);
  }
}

// Health check endpoint
app.get('/api/status', (req, res) => {
  if (db) {
    res.json({ status: 'connected', database: db.databaseName });
  } else {
    res.status(500).json({ status: 'disconnected' });
  }
});

// Get all users
app.get('/api/users', async (req, res) => {
  try {
    if (!db) {
      return res.status(500).json({ error: 'Database not initialized' });
    }
    
    // We try to find users in 'users' collection
    const usersCollection = db.collection('users');
    const users = await usersCollection.find({}, { projection: { password: 0 } }).toArray();
    
    res.json(users);
  } catch (error) {
    console.error('Error fetching users:', error);
    res.status(500).json({ error: 'Failed to fetch users' });
  }
});

// Get messages between two users
app.get('/api/messages', async (req, res) => {
  try {
    if (!db) {
      return res.status(500).json({ error: 'Database not initialized' });
    }
    
    const { user1, user2 } = req.query;
    if (!user1 || !user2) {
      return res.status(400).json({ error: 'Both user1 and user2 query parameters are required' });
    }
    
    let u1Id, u2Id;
    try {
      u1Id = new ObjectId(user1);
      u2Id = new ObjectId(user2);
    } catch (e) {
      return res.status(400).json({ error: 'Invalid user ID format. Must be a 24-character hex string.' });
    }
    
    const messagesCollection = db.collection('messages');
    
    // Query messages supporting:
    // 1. Native ObjectIds
    // 2. Nested $oid object subdocuments (common in custom json dumps)
    // 3. Raw string fields
    const query = {
      $or: [
        // Native ObjectIds
        { sender: u1Id, receiver: u2Id },
        { sender: u2Id, receiver: u1Id },
        // Nested $oid objects
        { "sender.$oid": user1, "receiver.$oid": user2 },
        { "sender.$oid": user2, "receiver.$oid": user1 },
        // Raw hex strings
        { sender: user1, receiver: user2 },
        { sender: user2, receiver: user1 }
      ]
    };
    
    const messages = await messagesCollection.find(query).sort({ createdAt: 1 }).toArray();
    res.json(messages);
  } catch (error) {
    console.error('Error fetching messages:', error);
    res.status(500).json({ error: 'Failed to fetch messages' });
  }
});

// Serve frontend static assets
const path = require('path');
const frontendBuildPath = path.join(__dirname, '../frontend/dist');
app.use(express.static(frontendBuildPath));

// SPA fallback routing
app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api')) {
    return next();
  }
  res.sendFile(path.join(frontendBuildPath, 'index.html'), (err) => {
    if (err) {
      res.status(404).send('Vite frontend build files not found. Please compile frontend using "npm run build" first, or run in dev mode using Vite development server.');
    }
  });
});

// Start server
connectDB().then(() => {
  app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
  });
});

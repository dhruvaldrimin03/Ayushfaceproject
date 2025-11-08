// Simple test script to verify WebSocket connection
const WebSocket = require('ws');

// First, create a test session
fetch('http://localhost:8000/api/session/start', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
  },
  body: JSON.stringify({
    user_id: 'test-user',
    allowed_break_seconds: 1800
  })
})
.then(response => response.json())
.then(data => {
  console.log('Session created:', data);
  const sessionId = data.session_id;
  
  // Connect to WebSocket
  const ws = new WebSocket(`ws://localhost:8000/api/presence-stream?session_id=${sessionId}`);
  
  ws.on('open', function open() {
    console.log('WebSocket connected successfully');
    
    // Send a test frame
    const testData = {
      sequence_no: 1,
      image_base64: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==' // 1x1 transparent PNG
    };
    
    ws.send(JSON.stringify(testData));
  });
  
  ws.on('message', function incoming(data) {
    console.log('Received:', data);
  });
  
  ws.on('error', function error(err) {
    console.error('WebSocket error:', err);
  });
  
  ws.on('close', function close() {
    console.log('WebSocket disconnected');
  });
})
.catch(error => {
  console.error('Error creating session:', error);
});
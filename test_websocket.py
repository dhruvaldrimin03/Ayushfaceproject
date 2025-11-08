import asyncio
import base64
import json
import websockets
import aiohttp
import cv2
import numpy as np

async def test_websocket():
    # Create a session
    async with aiohttp.ClientSession() as session:
        # Create a test session
        session_data = {
            "user_id": "test-user",
            "allowed_break_seconds": 1800
        }
        
        async with session.post('http://localhost:8000/api/session/start', json=session_data) as resp:
            session_response = await resp.json()
            session_id = session_response['session_id']
            print(f"Session created: {session_id}")
            
            # Connect to WebSocket
            uri = f"ws://localhost:8000/api/presence-stream?session_id={session_id}"
            print(f"Connecting to: {uri}")
            
            try:
                async with websockets.connect(uri) as websocket:
                    print("WebSocket connected!")
                    
                    # Create a simple test image (10x10 black image)
                    img = np.zeros((10, 10, 3), dtype=np.uint8)
                    _, buffer = cv2.imencode('.jpg', img, [cv2.IMWRITE_JPEG_QUALITY, 50])
                    img_base64 = base64.b64encode(buffer).decode('utf-8')
                    
                    # Send test frame
                    test_data = {
                        "sequence_no": 1,
                        "image_base64": img_base64
                    }
                    
                    print(f"Sending test frame with base64 length: {len(img_base64)}")
                    await websocket.send(json.dumps(test_data))
                    
                    # Wait for response
                    try:
                        response = await asyncio.wait_for(websocket.recv(), timeout=5.0)
                        print(f"Received response: {response}")
                    except asyncio.TimeoutError:
                        print("Timeout waiting for response")
                        
            except websockets.exceptions.ConnectionClosed as e:
                print(f"WebSocket closed: {e.code} {e.reason}")
            except Exception as e:
                print(f"WebSocket error: {e}")
                import traceback
                traceback.print_exc()

if __name__ == "__main__":
    asyncio.run(test_websocket())
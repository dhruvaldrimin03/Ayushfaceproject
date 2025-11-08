import base64
import io
import os
from typing import Tuple, List, Optional
import cv2
import numpy as np

# Robustly import face recognition module
def get_lbph_face_recognizer():
    """Try to get LBPH face recognizer from different possible locations"""
    # Use getattr to avoid linter complaints
    face_module = getattr(cv2, 'face', None)
    if face_module is not None:
        creator_func = getattr(face_module, 'LBPHFaceRecognizer_create', None)
        if creator_func is not None:
            return creator_func()
    
    # Try alternative location
    creator_func = getattr(cv2, 'createLBPHFaceRecognizer', None)
    if creator_func is not None:
        return creator_func()
    
    # If neither works, return None
    return None

# Robustly get haarcascade path
def get_haarcascade_path():
    """Try to get haarcascade path from different possible locations"""
    # Use getattr to avoid linter complaints
    data_attr = getattr(cv2, 'data', None)
    if data_attr is not None:
        haarcascades_path = getattr(data_attr, 'haarcascades', None)
        if haarcascades_path is not None:
            full_path = os.path.join(haarcascades_path, "haarcascade_frontalface_default.xml")
            if os.path.exists(full_path):
                return full_path
    
    # Fallback to common installation paths
    possible_paths = [
        "haarcascade_frontalface_default.xml",
        os.path.join(os.path.dirname(cv2.__file__) if hasattr(cv2, '__file__') else '', "data", "haarcascade_frontalface_default.xml"),
        os.path.join(os.getcwd(), "haarcascade_frontalface_default.xml")
    ]
    
    for path in possible_paths:
        if os.path.exists(path):
            return path
    
    # If none found, return the default one (will cause error if not found)
    return "haarcascade_frontalface_default.xml"

class FaceDetector:
    """
    Simple CPU-friendly detector using OpenCV Haar cascade.
    For production, consider Mediapipe or RetinaFace for higher accuracy.
    """

    def __init__(self):
        # Load the cascade classifier
        cascade_path = get_haarcascade_path()
        self.cascade = cv2.CascadeClassifier(cascade_path)
        
        # Initialize face recognizer (LBPH - good for basic recognition)
        self.recognizer = get_lbph_face_recognizer()
        self.is_trained = False
        self.user_id = None

    def decode_image(self, image_base64: str) -> np.ndarray:
        """Decode base64 image to numpy array with improved error handling"""
        try:
            if not image_base64 or len(image_base64) < 10:
                print("[DEBUG] Empty or invalid image_base64 provided")
                # Return empty array instead of None
                return np.array([])
            
            # Remove whitespace and newlines
            image_base64 = image_base64.strip().replace('\n', '').replace('\r', '')
            
            # Handle both plain base64 and data URL format
            if "base64," in image_base64:
                # Data URL format: data:image/jpeg;base64,/9j/...
                header_end = image_base64.index("base64,") + 7
                base64_data = image_base64[header_end:]
            elif "," in image_base64 and image_base64.startswith("data:"):
                # Alternative data URL format
                base64_data = image_base64.split(",", 1)[1]
            else:
                # Plain base64
                base64_data = image_base64
            
            # Decode base64 to bytes
            try:
                raw = base64.b64decode(base64_data)
            except Exception as e:
                print(f"[DEBUG] Base64 decode error: {str(e)}")
                # Try with padding correction
                missing_padding = len(base64_data) % 4
                if missing_padding:
                    base64_data += '=' * (4 - missing_padding)
                raw = base64.b64decode(base64_data)
            
            # Convert to numpy array
            img_array = np.frombuffer(raw, np.uint8)
            
            # Decode image
            img = cv2.imdecode(img_array, cv2.IMREAD_COLOR)
            
            # Check if image was decoded successfully
            if img is None:
                print(f"[DEBUG] Failed to decode image - cv2.imdecode returned None. Array size: {len(img_array)}")
                # Return empty array instead of None
                return np.array([])
            
            print(f"[DEBUG] Successfully decoded image with shape: {img.shape}")
            return img
            
        except Exception as e:
            print(f"[DEBUG] Exception in decode_image: {str(e)}")
            import traceback
            print(traceback.format_exc())
            # Return empty array instead of None
            return np.array([])

    def detect(self, frame_bgr: np.ndarray) -> Tuple[bool, float, List[List[int]]]:
        """
        Detect faces in the frame with improved parameters.
        Returns (presence, confidence, bounding_boxes).
        """
        # Return empty list for bounding boxes instead of None
        bboxes: List[List[int]] = []
        
        if frame_bgr is None or frame_bgr.size == 0:
            print("[DEBUG] detect() received None or empty frame")
            return False, 0.0, bboxes

        try:
            # Convert to grayscale
            gray = cv2.cvtColor(frame_bgr, cv2.COLOR_BGR2GRAY)
            
            # Apply histogram equalization for better detection
            gray = cv2.equalizeHist(gray)
            
            # Detect faces with optimized parameters
            faces = self.cascade.detectMultiScale(
                gray,
                scaleFactor=1.1,
                minNeighbors=4,  # Reduced from 5 for better sensitivity
                minSize=(50, 50),  # Reduced from (60,60) for smaller faces
                flags=cv2.CASCADE_SCALE_IMAGE
            )

            num_faces = len(faces)
            print(f"[DEBUG] Detected {num_faces} face(s)")

            if num_faces > 0:
                # Convert faces to [x,y,w,h] ints and compute confidence from largest face
                for (x, y, w, h) in faces:
                    bboxes.append([int(x), int(y), int(w), int(h)])

                largest_face = max(faces, key=lambda f: f[2] * f[3])
                face_area = largest_face[2] * largest_face[3]
                frame_area = frame_bgr.shape[0] * frame_bgr.shape[1]
                confidence = min(1.0, face_area / (frame_area * 0.1))  # Normalize
                print(f"[DEBUG] Face detected with confidence: {confidence:.2f}")
                return True, confidence, bboxes

            return False, 0.0, bboxes
            
        except Exception as e:
            print(f"[DEBUG] Exception in detect(): {str(e)}")
            import traceback
            print(traceback.format_exc())
            # Return empty list for bounding boxes instead of None
            return False, 0.0, bboxes

    def train_recognizer(self, images: List[np.ndarray], user_id: str):
        """Train the face recognizer with images for a specific user"""
        if len(images) == 0:
            print("[DEBUG] No images provided for training")
            return False
        
        if self.recognizer is None:
            print("[DEBUG] Face recognizer not available")
            return False
        
        try:
            # Convert images to grayscale and extract faces
            gray_faces = []
            for idx, img in enumerate(images):
                if img is None or img.size == 0:
                    print(f"[DEBUG] Skipping None or empty image at index {idx}")
                    continue
                
                # Convert to grayscale if needed
                if len(img.shape) == 3:
                    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
                else:
                    gray = img
                
                # Detect face in training image
                faces = self.cascade.detectMultiScale(gray, scaleFactor=1.1, minNeighbors=5, minSize=(60, 60))
                
                if len(faces) > 0:
                    # Use the largest detected face
                    (x, y, w, h) = max(faces, key=lambda f: f[2] * f[3])
                    face_roi = gray[y:y+h, x:x+w]
                    # Resize to standard size for recognition
                    face_roi = cv2.resize(face_roi, (200, 200))
                    gray_faces.append(face_roi)
                    print(f"[DEBUG] Extracted face from training image {idx}")
                else:
                    print(f"[DEBUG] No face detected in training image {idx}")
            
            if len(gray_faces) == 0:
                print("[DEBUG] No faces detected in any training images")
                return False
            
            # Create labels (all same user)
            labels = [1] * len(gray_faces)
            
            # Train the recognizer
            self.recognizer.train(gray_faces, np.array(labels))
            self.is_trained = True
            self.user_id = user_id
            print(f"[DEBUG] Successfully trained recognizer with {len(gray_faces)} face samples")
            return True
            
        except Exception as e:
            print(f"[DEBUG] Exception in train_recognizer: {str(e)}")
            import traceback
            print(traceback.format_exc())
            return False

    def recognize_face(self, frame_bgr: np.ndarray) -> Tuple[bool, float]:
        """
        Recognize if the face in the frame belongs to the trained user
        Returns (is_recognized, confidence)
        """
        if not self.is_trained:
            print("[DEBUG] Recognizer not trained yet")
            return False, 0.0
            
        if self.recognizer is None:
            print("[DEBUG] Face recognizer not available")
            return False, 0.0
            
        if frame_bgr is None or frame_bgr.size == 0:
            print("[DEBUG] recognize_face() received None or empty frame")
            return False, 0.0

        try:
            gray = cv2.cvtColor(frame_bgr, cv2.COLOR_BGR2GRAY)
            gray = cv2.equalizeHist(gray)
            
            faces = self.cascade.detectMultiScale(
                gray, 
                scaleFactor=1.1, 
                minNeighbors=4, 
                minSize=(50, 50)
            )

            if len(faces) == 0:
                return False, 0.0

            # For each detected face, check if it matches the trained user
            best_confidence = 0.0
            recognized = False
            
            for (x, y, w, h) in faces:
                face_roi = gray[y:y+h, x:x+w]
                # Resize to match training size
                face_roi = cv2.resize(face_roi, (200, 200))
                
                # Predict the face
                label, confidence = self.recognizer.predict(face_roi)
                
                # Lower confidence value means better match in OpenCV LBPH
                # Typical range: 0-100+ where 0 is perfect match
                # Convert to percentage (higher is better)
                confidence_percent = max(0, min(100, 100 - (confidence / 2)))
                
                print(f"[DEBUG] Recognition: label={label}, raw_confidence={confidence:.2f}, confidence_percent={confidence_percent:.2f}")
                
                # If it's the trained user (label=1) and confidence is high enough
                if label == 1 and confidence < 100:  # Raw confidence < 100 is reasonable
                    recognized = True
                    best_confidence = max(best_confidence, confidence_percent / 100.0)

            return recognized, best_confidence
            
        except Exception as e:
            print(f"[DEBUG] Exception in recognize_face: {str(e)}")
            import traceback
            print(traceback.format_exc())
            return False, 0.0
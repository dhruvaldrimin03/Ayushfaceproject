# Face Tracking Project Deployment Guide

This guide will help you set up and run the Face Tracking project on your local machine or deploy it live.

## Prerequisites

Before you begin, ensure you have the following installed:
- Node.js (version 16 or higher)
- Python 3.9 or higher
- MongoDB database
- Git (optional, for cloning the repository)

## Project Structure

The project consists of two main parts:
1. **Frontend**: Built with Next.js (React framework)
2. **Backend**: Built with FastAPI (Python framework)

## Database Setup

### MongoDB Installation

1. Sign up for a free MongoDB Atlas account at [mongodb.com](https://www.mongodb.com/cloud/atlas)
2. Create a new cluster
3. Configure network access to allow connections from your IP address
4. Create a database user with read/write permissions
5. Get your connection string from the "Connect" button

### Local MongoDB (Alternative)

If you prefer to run MongoDB locally:

1. Download and install MongoDB Community Server from [mongodb.com](https://www.mongodb.com/try/download/community)
2. Start the MongoDB service
3. Your connection string will be: `mongodb://localhost:27017`

## Installation Steps

### 1. Backend Setup

1. Navigate to the backend directory:
   ```
   cd backend
   ```

2. Create a virtual environment:
   ```
   python -m venv venv
   ```

3. Activate the virtual environment:
   - On Windows:
     ```
     venv\Scripts\activate
     ```
   - On macOS/Linux:
     ```
     source venv/bin/activate
     ```

4. Install Python dependencies:
   ```
   pip install -r requirements.txt
   ```

5. Create a `.env` file in the backend directory with your MongoDB connection string:
   ```
   MONGODB_URL=your_mongodb_connection_string_here
   ```

### 2. Frontend Setup

1. Install pnpm globally (if not already installed):
   ```
   npm install -g pnpm
   ```

2. Install frontend dependencies:
   ```
   pnpm install
   ```

## Running the Application Locally

### Starting the Backend

1. Navigate to the backend directory:
   ```
   cd backend
   ```

2. Activate the virtual environment (if not already activated):
   - On Windows:
     ```
     venv\Scripts\activate
     ```
   - On macOS/Linux:
     ```
     source venv/bin/activate
     ```

3. Start the FastAPI server:
   ```
   uvicorn main:app --reload
   ```

The backend will be available at `http://localhost:8000`

### Starting the Frontend

1. In a new terminal window, navigate to the project root directory

2. Start the Next.js development server:
   ```
   pnpm dev
   ```

The frontend will be available at `http://localhost:3000`

## Live Deployment

### Backend Deployment Options

#### Option 1: Render.com
1. Create an account at [render.com](https://render.com)
2. Connect your GitHub repository
3. Set up a new Web Service with these settings:
   - Build Command: `pip install -r requirements.txt`
   - Start Command: `uvicorn main:app --host 0.0.0.0 --port $PORT`
   - Environment Variables: Add your `MONGODB_URL`

#### Option 2: Heroku
1. Install Heroku CLI
2. Create a new Heroku app
3. Set environment variables:
   ```
   heroku config:set MONGODB_URL=your_mongodb_connection_string
   ```
4. Deploy:
   ```
   git push heroku main
   ```

### Frontend Deployment Options

#### Option 1: Vercel (Recommended)
1. Create an account at [vercel.com](https://vercel.com)
2. Install Vercel CLI:
   ```
   npm install -g vercel
   ```
3. Deploy:
   ```
   vercel
   ```

#### Option 2: Netlify
1. Create an account at [netlify.com](https://netlify.com)
2. Build the project:
   ```
   pnpm build
   ```
3. Upload the `out` directory to Netlify

## Environment Variables

### Backend (.env file in backend directory)
```
MONGODB_URL=your_mongodb_connection_string
```

### Frontend (.env file in root directory)
```
NEXT_PUBLIC_BACKEND_URL=http://localhost:8000  # For local development
NEXT_PUBLIC_BACKEND_URL=https://your-backend-url.com  # For production
```

## Testing the Application

1. Ensure both frontend and backend servers are running
2. Open your browser and go to `http://localhost:3000`
3. You should see the sign-in page
4. Create a new employee account through the admin panel
5. Test the face tracking functionality

## Troubleshooting

### Common Issues

1. **Connection refused errors**: Make sure both frontend and backend servers are running
2. **MongoDB connection errors**: Check your connection string and network access rules
3. **Port already in use**: Change the port numbers in the startup commands
4. **Missing dependencies**: Run `pip install -r requirements.txt` and `pnpm install` again

### Checking Services

To verify that the backend is running correctly:
1. Visit `http://localhost:8000/docs` to see the API documentation
2. Test the `/api/test-connection` endpoint

To verify that the frontend is running:
1. Visit `http://localhost:3000`
2. Check the browser console for any errors

## Security Considerations

1. Never commit your `.env` files to version control
2. Use strong passwords for your MongoDB database
3. In production, always use HTTPS
4. Regularly update dependencies to patch security vulnerabilities

## Support

If you encounter any issues during setup or deployment, please check:
1. All prerequisites are installed and up to date
2. Environment variables are correctly configured
3. Network access rules for your database are properly set
4. Error logs in both frontend and backend consoles

For additional help, contact the project maintainer or check the project documentation.
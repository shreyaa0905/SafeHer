# SafeHer 🛡️

SafeHer is a full-stack women's safety application built using the MERN stack. It includes an SOS system, trusted contacts, live location sharing, a community danger map, Safe Journey tracking, a fake call feature, and an AI safety chatbot.

## Features

### 🚨 SOS Emergency System

* One-tap SOS with a 5-second countdown and cancel option
* Sends SMS alerts to trusted contacts using Twilio
* Shares the user's current location through a Google Maps link
* Alerts nearby SafeHer users within a 5km radius using Socket.io

### 📍 Live Location Sharing

* Shares the user's location in real time using Socket.io
* Location sharing continues until the user selects "I'm Safe"
* Trusted contacts can receive location updates without using the app

### 👥 Trusted Contacts

* Add contacts with their name and phone number
* Automatically alert trusted contacts when an SOS is triggered
* Add or remove contacts from the app

### 🗺️ Community Danger Map

* Interactive map using Leaflet.js
* Users can report unsafe areas
* Reports can be categorized and filtered
* Users can upvote reports
* Shows reported areas and related statistics

### 🚗 Safe Journey

* Set a destination and estimated arrival time before travelling
* Uses a 4-digit PIN to confirm arrival
* Sends an SMS reminder if the user has not confirmed arrival by the ETA
* Triggers an SOS after a 5-minute grace period if arrival is not confirmed
* PIN is stored in hashed form

### 📞 Fake Call

* Simulates an incoming phone call
* Set the caller name and delay before the call
* Includes a call screen with answer and decline options
* Can be used to leave uncomfortable situations

### 🤖 AI Safety Chatbot

* Uses Google Gemini AI
* Answers safety-related questions
* Provides safety tips based on the situation
* Can find nearby police stations and hospitals
* Provides basic emergency guidance

### ⚙️ Privacy Settings

* Enable or disable nearby user alerts
* Control who receives SOS alerts
* Quick access to emergency numbers

---

## Tech Stack

### Backend

* Node.js + Express
* MongoDB Atlas + Mongoose
* Socket.io
* JWT + bcrypt
* Twilio
* Google Gemini AI

### Frontend

* React.js
* React Router
* Axios
* Leaflet.js
* Socket.io Client
* React Icons

---

## Getting Started

### Prerequisites

* Node.js
* MongoDB Atlas account
* Twilio account
* Google Gemini API key

### 1. Clone the repository

```bash
git clone https://github.com/shreyaa0905/safeher.git

cd safeher
```

### 2. Setup the Backend

```bash
cd server

npm install
```

Create a `.env` file inside the `server` folder:

```env
PORT=5000

MONGO_URI=your_mongodb_connection_string

JWT_SECRET=your_jwt_secret

TWILIO_ACCOUNT_SID=your_twilio_sid

TWILIO_AUTH_TOKEN=your_twilio_token

TWILIO_PHONE_NUMBER=your_twilio_number

GEMINI_API_KEY=your_gemini_key
```

Run the backend:

```bash
npm run dev
```

### 3. Setup the Frontend

```bash
cd client

npm install
```

Create a `.env` file inside the `client` folder:

```env
REACT_APP_API_URL=http://localhost:5000/api
```

Run the frontend:

```bash
npm start
```

### 4. Open the app

```text
http://localhost:3000
```

---

## Project Structure

```text
safeher/
│
├── client/
│   ├── src/
│   │   ├── components/
│   │   │   └── EmergencyBar.js
│   │   ├── context/
│   │   │   └── AuthContext.js
│   │   ├── pages/
│   │   │   ├── Login.js
│   │   │   ├── Register.js
│   │   │   ├── Home.js
│   │   │   ├── Contacts.js
│   │   │   ├── DangerMap.js
│   │   │   ├── SafeJourney.js
│   │   │   ├── FakeCall.js
│   │   │   ├── Chatbot.js
│   │   │   └── Settings.js
│   │   ├── services/
│   │   │   └── api.js
│   │   └── utils/
│   └── package.json
│
└── server/
    ├── config/
    │   └── smsService.js
    ├── controllers/
    │   ├── authController.js
    │   ├── contactController.js
    │   ├── sosController.js
    │   ├── dangerController.js
    │   ├── journeyController.js
    │   ├── fakeCallController.js
    │   ├── chatController.js
    │   └── settingsController.js
    ├── middleware/
    │   └── authMiddleware.js
    ├── models/
    │   ├── User.js
    │   └── DangerReport.js
    ├── routes/
    │   ├── authRoutes.js
    │   ├── contactRoutes.js
    │   ├── sosRoutes.js
    │   ├── dangerRoutes.js
    │   ├── journeyRoutes.js
    │   ├── fakeCallRoutes.js
    │   ├── chatRoutes.js
    │   └── settingsRoutes.js
    ├── utils/
    │   └── distance.js
    └── server.js
```

---

## Key Technical Decisions

### Socket.io for Live Location

Socket.io provides a persistent bidirectional connection, which makes it suitable for sending real-time location updates without repeatedly polling the server.

### bcrypt for PIN Hashing

The Safe Journey PIN is hashed using bcrypt before being stored. This prevents the original PIN from being directly read if the database is compromised.

### Haversine Formula for Distance

The Haversine formula is used to calculate the distance between two geographical coordinates. This is used for detecting SafeHer users within the 5km SOS alert radius.

### Community Upvoting

Users can upvote danger reports so that reports with more community confirmation can be identified more easily.

---

## Author

**Shreya Choudhary**

[GitHub](https://github.com/shreyaa0905)

---

## License

MIT License — feel free to use this project for learning purposes.

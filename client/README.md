# SafeHer 🛡️

SafeHer is a full-stack women's safety application built using the MERN stack. It includes an SOS system, trusted contacts, a community danger map, Safe Journey tracking, a fake call feature, and an AI safety chatbot.

> SafeHer does not replace emergency services. Text messages can be delayed or fail. In danger, call **112**.

## Features

### 🚨 SOS Emergency System

* One-tap SOS with a 5-second countdown and cancel option, which keeps running when you change page
* Sends SMS alerts to trusted contacts using Twilio, retries failures, and reports how many were accepted and confirmed delivered
* Includes a Google Maps link to the location when the SOS was sent, or the last known location with its time
* Calling off an SOS needs a safety PIN or the account password, and contacts are told
* If the server cannot be reached, shows 112 and ready-made texts sent from the phone itself
* Optional: alerts SafeHer users within 5km who have the app open, with an approximate location

Contacts receive a location link, not a continuously updating live position.

### 👥 Trusted Contacts

* Add contacts with their name and phone number
* Automatically alert trusted contacts when an SOS is triggered
* Add or remove contacts from the app

### 🗺️ Community Danger Map

* Interactive map using Leaflet.js
* Users can report unsafe areas
* Reports can be categorized and filtered
* Users can upvote reports
* Reports are anonymous, and each user can upvote a report once

### 🚗 Safe Journey

* Set a destination and estimated arrival time before travelling
* Uses a 4-digit PIN to confirm arrival
* Sends an SMS reminder if the user has not confirmed arrival by the ETA
* Triggers an SOS after a 5-minute grace period if arrival is not confirmed
* Deadlines are stored in MongoDB, so they survive server restarts
* The PIN is stored in hashed form and is also needed to cancel

### 📞 Fake Call

* Simulates an incoming phone call
* Set the caller name and delay before the call
* Includes a call screen with answer and decline options
* Can be used to leave uncomfortable situations

### 🤖 AI Safety Chatbot

* Uses Google Gemini AI
* Answers safety-related questions
* Provides safety tips based on the situation
* Finds nearby police stations and hospitals with OpenStreetMap data (not AI)
* Provides basic emergency guidance

### ⚙️ Privacy Settings

* Enable or disable nearby user alerts
* Set a safety PIN and see recent SOS alerts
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

* Node.js 22 or newer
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

Copy `server/.env.example` to `server/.env` and fill in the values.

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
REACT_APP_API_URL=http://localhost:5000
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

## Tests

```bash
cd server && npm test        # real temporary MongoDB, simulated Twilio and Gemini
cd client && npm test -- --watchAll=false
```

The tests never send messages and never read `.env`.

To check the real services with the values in `server/.env`, run `npm run check` in `server`. It is read-only: it sends no SMS and changes no data.

---

## Deployment

**Render (backend, root directory `server`)**

* Build `npm ci --omit=dev`, start `npm start`, health check path `/health`
* Set every variable from `server/.env.example` except `PORT`, which Render provides, with `NODE_ENV=production`
* Set `NODE_VERSION=22`
* Use an instance that never sleeps. Safe Journey alerts cannot be sent while the server is asleep.
* Point an uptime monitor at `/health/ready`. It checks the database and the alert scheduler.

**Vercel (frontend, root directory `client`)**

* Set `REACT_APP_API_URL` to the backend address, without `/api`
* If the backend address changes, also update `connect-src` in `client/vercel.json`

---

**Before relying on it**

* A Twilio **trial** account can only text phone numbers verified in the Twilio console. Other trusted contacts are never reached until the account is upgraded.
* A free MongoDB Atlas cluster pauses after a period without connections. Its hostname then stops resolving until it is resumed in Atlas.

---

## Project Structure

```text
safeher/
├── client/src/
│   ├── components/   SOS overlay, PIN prompt, offline fallback, safe Markdown
│   ├── context/      AuthContext (session), SosContext (countdown, sending, status)
│   ├── pages/
│   ├── services/     api.js
│   └── utils/
└── server/
    ├── server.js     start-up and shutdown
    ├── app.js        Express app
    ├── socket.js     authenticated Socket.io
    ├── config/       environment, database, SMS
    ├── middleware/   login, validation, rate limits, errors
    ├── models/       User, Incident, Journey, DangerReport, ChatSession
    ├── routes/  controllers/
    ├── services/     SOS, journeys, scheduler, PIN checks, AI, places
    └── test/
```

---

## Key Technical Decisions

### Socket.io for Nearby Alerts

Socket.io pushes alerts to users who have the app open. Each connection is authenticated, the server decides which events a user receives, and no events are accepted from clients.

### Database-backed Scheduling

Journey deadlines and unsent alerts are stored in MongoDB and claimed atomically, so a restart does not lose them.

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

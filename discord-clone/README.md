# Discord Clone

A complete beginner-friendly full-stack Discord-style chat app. Users can register, log in, join channels, send real-time messages, and see previous messages saved in MongoDB.

## Tech Stack

- ReactJS with Vite
- ExpressJS
- MongoDB with Mongoose
- Socket.io
- Axios
- JWT Authentication
- bcryptjs
- Pure CSS

## Features

- Create an account
- Log in with email and password
- Stay authenticated with a JWT stored in `localStorage`
- Protected chat page
- View default chat channels
- Create extra channels
- Load old messages when opening a channel
- Send messages in a selected channel
- Receive messages instantly with Socket.io
- Save messages to MongoDB
- Log out
- Responsive Discord-style layout

## Environment Variables

Create a `.env` file inside `backend/` using `backend/.env.example` as a guide.

```env
PORT=5000
MONGO_URI=mongodb://127.0.0.1:27017/discord_clone
JWT_SECRET=change_this_to_a_long_random_secret
FRONTEND_URL=http://localhost:5173
```

## How To Run The Backend

```bash
cd backend
npm install
cp .env.example .env
npm run dev
```

On Windows PowerShell, use this instead of `cp`:

```powershell
Copy-Item .env.example .env
```

The backend runs on:

```text
http://localhost:5000
```

Make sure MongoDB is running locally, or replace `MONGO_URI` with your MongoDB Atlas connection string.

## How To Run The Frontend

Open a second terminal:

```bash
cd frontend
npm install
npm run dev
```

The frontend runs on:

```text
http://localhost:5173
```

## API Routes

### Auth

- `POST /api/auth/register`
- `POST /api/auth/login`
- `GET /api/auth/me`

### Channels

- `GET /api/channels`
- `POST /api/channels`

Default channels are seeded automatically if none exist:

- `general`
- `gaming`
- `study`
- `random`

### Messages

- `GET /api/messages/:channelId`
- `POST /api/messages`

## Socket Events

- `connection`
- `join_channel`
- `send_message`
- `receive_message`
- `disconnect`

## Demo Video

Demo video placeholder: `https://example.com/demo-video`

## GitHub Repository

GitHub repo placeholder: `https://github.com/your-username/discord-clone`

## Skills

ReactJS, ExpressJS, MongoDB, Mongoose, Socket.io, Axios, JWT Authentication, bcryptjs, REST API, Real-time Chat, Channel-based Messaging, Pure CSS, Full-stack Web Development.

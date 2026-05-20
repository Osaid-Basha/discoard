require("dotenv").config();

const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");
const http = require("http");
const jwt = require("jsonwebtoken");
const { Server } = require("socket.io");

const authRoutes = require("./routes/authRoutes");
const channelRoutes = require("./routes/channelRoutes");
const messageRoutes = require("./routes/messageRoutes");
const Message = require("./models/Message");
const Channel = require("./models/Channel");

const app = express();
const server = http.createServer(app);

const PORT = process.env.PORT || 5000;
const FRONTEND_URL = process.env.FRONTEND_URL || "http://localhost:5173";

app.use(cors({ origin: FRONTEND_URL, credentials: true }));
app.use(express.json());

app.use("/api/auth", authRoutes);
app.use("/api/channels", channelRoutes);
app.use("/api/messages", messageRoutes);

app.get("/", (req, res) => {
  res.send("Discord clone backend is running");
});

const io = new Server(server, {
  cors: {
    origin: FRONTEND_URL,
    methods: ["GET", "POST"],
    credentials: true
  }
});

const callRooms = new Map();

const getCallRoomName = (channelId) => `call:${channelId}`;

const leaveCallRoom = (socket) => {
  const channelId = socket.data.currentCallChannel;

  if (!channelId) {
    return;
  }

  const roomName = getCallRoomName(channelId);
  const room = callRooms.get(channelId);

  if (room) {
    room.delete(socket.id);

    if (room.size === 0) {
      callRooms.delete(channelId);
    }
  }

  socket.leave(roomName);
  socket.to(roomName).emit("call_user_left", {
    channelId,
    socketId: socket.id
  });
  socket.data.currentCallChannel = null;
};

io.use((socket, next) => {
  try {
    const token = socket.handshake.auth && socket.handshake.auth.token;

    if (!token) {
      return next(new Error("Authentication token is required"));
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    socket.user = decoded;
    next();
  } catch (error) {
    next(new Error("Invalid authentication token"));
  }
});

io.on("connection", (socket) => {
  console.log(`Socket connected: ${socket.id}`);

  socket.on("join_channel", (channelId) => {
    if (!channelId) {
      return;
    }

    if (socket.data.currentChannel) {
      socket.leave(socket.data.currentChannel);
    }

    socket.join(channelId);
    socket.data.currentChannel = channelId;
  });

  socket.on("send_message", async (data) => {
    try {
      const { content, channelId } = data;

      if (!content || !content.trim() || !channelId) {
        return;
      }

      const channel = await Channel.findById(channelId);

      if (!channel) {
        socket.emit("message_error", { message: "Channel not found" });
        return;
      }

      const message = await Message.create({
        content: content.trim(),
        channelId,
        senderId: socket.user.id,
        senderUsername: socket.user.username
      });

      io.to(channelId).emit("receive_message", message);
    } catch (error) {
      socket.emit("message_error", { message: "Message could not be sent" });
    }
  });

  socket.on("join_call", async (channelId) => {
    try {
      if (!channelId) {
        return;
      }

      const channel = await Channel.findById(channelId);

      if (!channel) {
        socket.emit("call_error", { message: "Channel not found" });
        return;
      }

      if (socket.data.currentCallChannel && socket.data.currentCallChannel !== channelId) {
        leaveCallRoom(socket);
      }

      const roomName = getCallRoomName(channelId);
      const room = callRooms.get(channelId) || new Map();
      const existingParticipants = Array.from(room.values()).filter(
        (participant) => participant.socketId !== socket.id
      );
      const participant = {
        socketId: socket.id,
        userId: socket.user.id,
        username: socket.user.username
      };

      callRooms.set(channelId, room);
      room.set(socket.id, participant);
      socket.join(roomName);
      socket.data.currentCallChannel = channelId;

      socket.emit("call_joined", {
        channelId,
        participants: existingParticipants
      });

      socket.to(roomName).emit("call_user_joined", {
        channelId,
        participant
      });
    } catch (error) {
      socket.emit("call_error", { message: "Could not join call" });
    }
  });

  socket.on("call_signal", (data) => {
    const { to, channelId, signal } = data;

    if (!to || !signal) {
      return;
    }

    io.to(to).emit("call_signal", {
      from: socket.id,
      channelId,
      signal,
      username: socket.user.username
    });
  });

  socket.on("leave_call", () => {
    leaveCallRoom(socket);
  });

  socket.on("disconnect", () => {
    leaveCallRoom(socket);
    console.log(`Socket disconnected: ${socket.id}`);
  });
});

const connectToDatabase = async () => {
  try {
    await mongoose.connect(process.env.MONGO_URI);
    console.log("MongoDB connected");

    server.listen(PORT, () => {
      console.log(`Server running on http://localhost:${PORT}`);
    });
  } catch (error) {
    console.error("MongoDB connection failed:", error.message);
    process.exit(1);
  }
};

connectToDatabase();

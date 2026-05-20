const express = require("express");
const Message = require("../models/Message");
const Channel = require("../models/Channel");
const authMiddleware = require("../middleware/authMiddleware");

const router = express.Router();

router.get("/:channelId", authMiddleware, async (req, res) => {
  try {
    const { channelId } = req.params;
    const channel = await Channel.findById(channelId);

    if (!channel) {
      return res.status(404).json({ message: "Channel not found" });
    }

    const messages = await Message.find({ channelId })
      .sort({ createdAt: 1 })
      .limit(100);

    res.json(messages);
  } catch (error) {
    res.status(500).json({ message: "Could not load messages" });
  }
});

router.post("/", authMiddleware, async (req, res) => {
  try {
    const { content, channelId } = req.body;

    if (!content || !content.trim() || !channelId) {
      return res.status(400).json({ message: "Message content and channel are required" });
    }

    const channel = await Channel.findById(channelId);

    if (!channel) {
      return res.status(404).json({ message: "Channel not found" });
    }

    const message = await Message.create({
      content: content.trim(),
      channelId,
      senderId: req.user.id,
      senderUsername: req.user.username
    });

    res.status(201).json(message);
  } catch (error) {
    res.status(500).json({ message: "Could not send message" });
  }
});

module.exports = router;

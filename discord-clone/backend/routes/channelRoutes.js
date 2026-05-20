const express = require("express");
const Channel = require("../models/Channel");
const authMiddleware = require("../middleware/authMiddleware");

const router = express.Router();

const defaultChannels = [
  { name: "general", description: "General conversation for everyone." },
  { name: "gaming", description: "Talk about games, streams, and squads." },
  { name: "study", description: "Share notes, questions, and study plans." },
  { name: "random", description: "Off-topic chat and casual updates." }
];

const seedDefaultChannels = async () => {
  const channelCount = await Channel.countDocuments();

  if (channelCount === 0) {
    await Channel.insertMany(defaultChannels);
  }
};

router.get("/", authMiddleware, async (req, res) => {
  try {
    await seedDefaultChannels();
    const channels = await Channel.find().sort({ createdAt: 1 });
    res.json(channels);
  } catch (error) {
    res.status(500).json({ message: "Could not load channels" });
  }
});

router.post("/", authMiddleware, async (req, res) => {
  try {
    const { name, description } = req.body;

    if (!name || !name.trim()) {
      return res.status(400).json({ message: "Channel name is required" });
    }

    const normalizedName = name.trim().toLowerCase();
    const existingChannel = await Channel.findOne({ name: normalizedName });

    if (existingChannel) {
      return res.status(409).json({ message: "Channel already exists" });
    }

    const channel = await Channel.create({
      name: normalizedName,
      description: description || ""
    });

    res.status(201).json(channel);
  } catch (error) {
    res.status(500).json({ message: "Could not create channel" });
  }
});

module.exports = router;

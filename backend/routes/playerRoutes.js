const express = require("express");
const router = express.Router();
const { requireAdmin } = require("../middleware/authMiddleware");
const { getPlayers, addPlayer, updatePlayer, deletePlayer } = require("../controllers/playerController");

router.use(requireAdmin);
router.get("/", getPlayers);
router.post("/", addPlayer);
router.put("/:id", updatePlayer);
router.delete("/:id", deletePlayer);

module.exports = router;

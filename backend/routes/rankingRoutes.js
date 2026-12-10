const express = require("express");
const router = express.Router();
const { requireAdmin } = require("../middleware/authMiddleware");
const { getRankings } = require("../controllers/rankingController");

router.use(requireAdmin);
router.get("/", getRankings);

module.exports = router;

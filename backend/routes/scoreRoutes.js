const express = require("express");
const router = express.Router();
const { requireAdmin } = require("../middleware/authMiddleware");
const { getAdminScores, updateMatchScore } = require("../controllers/scoreController");

router.use(requireAdmin);
router.get("/", getAdminScores);
router.put("/:matchId", updateMatchScore);

module.exports = router;

const express = require("express");
const router = express.Router();
const { requireAdmin } = require("../middleware/authMiddleware");
const { getApprovedTeams } = require("../controllers/teamController");

router.use(requireAdmin);
router.get("/", getApprovedTeams);

module.exports = router;

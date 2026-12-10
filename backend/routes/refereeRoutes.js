const express = require("express");
const router = express.Router();
const { requireAdmin } = require("../middleware/authMiddleware");
const {
    getReferees,
    createReferee,
    updateReferee,
    deleteReferee,
    getMatchByToken,
    submitRefereeScore
} = require("../controllers/refereeController");

// Public token-authenticated referee endpoints (no admin session)
router.get("/public/match", getMatchByToken);
router.post("/public/submit", submitRefereeScore);

// Admin referee management endpoints
router.get("/admin", requireAdmin, getReferees);
router.post("/admin", requireAdmin, createReferee);
router.put("/admin/:id", requireAdmin, updateReferee);
router.delete("/admin/:id", requireAdmin, deleteReferee);

module.exports = router;

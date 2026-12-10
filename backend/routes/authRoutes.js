const express = require("express");
const router = express.Router();
const { login, logout, getMe } = require("../controllers/authController");
const { requireAdmin } = require("../middleware/authMiddleware");

router.post("/login", login);
router.post("/logout", logout);
router.get("/me", requireAdmin, getMe);

module.exports = router;

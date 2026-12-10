const express = require("express");
const router = express.Router();
const { requireAdmin } = require("../middleware/authMiddleware");
const {
    getRegistrations,
    getRegistrationDetails,
    approveRegistration,
    rejectRegistration
} = require("../controllers/registrationController");

router.use(requireAdmin);
router.get("/", getRegistrations);
router.get("/:id", getRegistrationDetails);
router.patch("/:id/approve", approveRegistration);
router.patch("/:id/reject", rejectRegistration);

module.exports = router;

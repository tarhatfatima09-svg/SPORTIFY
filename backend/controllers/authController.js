const supabase = require("../supabase");
const { verifyPassword, signSessionToken } = require("../utils/security");
const { ADMIN_COOKIE_NAME } = require("../middleware/authMiddleware");

async function login(req, res) {
    try {
        const { username, password } = req.body;
        if (!username || !password) {
            return res.status(400).json({ error: "Username and password are required." });
        }

        const { data: admin, error } = await supabase
            .from("admins")
            .select("id, username, password_hash")
            .eq("username", String(username).trim())
            .maybeSingle();

        if (error) {
            return res.status(500).json({ error: error.message });
        }

        if (!admin || !verifyPassword(password, admin.password_hash)) {
            return res.status(401).json({ error: "Invalid admin username or password." });
        }

        const sessionToken = signSessionToken({
            admin_id: admin.id,
            username: admin.username,
            exp: Date.now() + 12 * 60 * 60 * 1000
        });

        res.cookie(ADMIN_COOKIE_NAME, sessionToken, {
            httpOnly: true,
            secure: process.env.NODE_ENV === "production",
            sameSite: "lax",
            maxAge: 12 * 60 * 60 * 1000,
            path: "/"
        });

        res.json({
            message: "Admin login successful.",
            admin: { admin_id: admin.id, username: admin.username }
        });
    } catch (err) {
        console.error("Admin login error:", err);
        res.status(500).json({ error: "Unable to authenticate admin." });
    }
}

function logout(req, res) {
    res.clearCookie(ADMIN_COOKIE_NAME, { path: "/", secure: process.env.NODE_ENV === "production" });
    res.json({ message: "Logged out successfully." });
}

function getMe(req, res) {
    res.json({ admin: req.admin });
}

module.exports = { login, logout, getMe };

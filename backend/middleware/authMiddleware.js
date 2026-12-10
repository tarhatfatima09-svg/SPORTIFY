const supabase = require("../supabase");
const { parseCookies, verifySessionToken } = require("../utils/security");

const ADMIN_COOKIE_NAME = "sportify_admin_session";

async function requireAdmin(req, res, next) {
    try {
        const cookies = parseCookies(req.headers.cookie);
        const session = verifySessionToken(cookies[ADMIN_COOKIE_NAME]);

        if (!session || !session.admin_id) {
            return res.status(401).json({ error: "Admin authentication required." });
        }

        const { data: admin, error } = await supabase
            .from("admins")
            .select("id, username")
            .eq("id", session.admin_id)
            .maybeSingle();

        if (error || !admin) {
            return res.status(401).json({ error: "Invalid admin session." });
        }

        req.admin = { admin_id: admin.id, username: admin.username };
        next();
    } catch (err) {
        console.error("Admin auth middleware error:", err);
        res.status(500).json({ error: "Unable to verify admin session." });
    }
}

module.exports = { requireAdmin, ADMIN_COOKIE_NAME };

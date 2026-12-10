const express = require("express");
const cors = require("cors");
const path = require("path");
require("dotenv").config();

if (process.env.VERCEL && (!process.env.SESSION_SECRET || !process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY)) {
    throw new Error("Production requires SESSION_SECRET, SUPABASE_URL, and SUPABASE_SERVICE_ROLE_KEY environment variables.");
}

const supabase = require("./supabase");
const { parseCookies, verifySessionToken } = require("./utils/security");
const { ADMIN_COOKIE_NAME } = require("./middleware/authMiddleware");
const { TEAM_COOKIE_NAME } = require("./middleware/teamAuthMiddleware");

const publicRoutes = require("./routes/publicRoutes");
const authRoutes = require("./routes/authRoutes");
const teamLeaderRoutes = require("./routes/teamLeaderRoutes");
const tournamentRoutes = require("./routes/tournamentRoutes");
const registrationRoutes = require("./routes/registrationRoutes");
const teamRoutes = require("./routes/teamRoutes");
const playerRoutes = require("./routes/playerRoutes");
const refereeRoutes = require("./routes/refereeRoutes");
const fixtureRoutes = require("./routes/fixtureRoutes");
const scoreRoutes = require("./routes/scoreRoutes");
const rankingRoutes = require("./routes/rankingRoutes");
const athleteRoutes = require("./routes/athleteRoutes");
const recoveryRoutes = require("./routes/recoveryRoutes");
const hypotheticalDemoRoutes = require("./routes/hypotheticalDemoRoutes");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Protect admin HTML pages server-side before serving static files
app.use("/admin", (req, res, next) => {
    const cookies = parseCookies(req.headers.cookie);
    const session = verifySessionToken(cookies[ADMIN_COOKIE_NAME]);
    if (!session || !session.admin_id) {
        return res.redirect("/admin-login.html");
    }
    next();
});

// Protect Team Leader dashboard server-side before serving static files
app.get("/team-dashboard.html", (req, res, next) => {
    const cookies = parseCookies(req.headers.cookie);
    const session = verifySessionToken(cookies[TEAM_COOKIE_NAME]);
    if (!session || session.role !== "team_leader" || !session.team_id) {
        return res.redirect("/team-login.html");
    }
    next();
});

app.use(express.static(path.join(__dirname, "../public")));

app.get("/", (req, res) => {
    res.sendFile(path.join(__dirname, "../public/index.html"));
});

app.get("/login.html", (req, res) => {
    res.redirect("/admin-login.html");
});

app.get("/api/health", async (req, res) => {
    const { error } = await supabase.from("tournaments").select("id").limit(1);
    if (error && error.code !== "42501") {
        return res.status(500).json({ status: "error", database: "supabase", connected: false, error: error.message });
    }
    res.json({
        status: "ok",
        database: "supabase",
        connected: true,
        serviceRoleConfigured: Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY)
    });
});

// Section A: Public API
app.use("/api/public", publicRoutes);

// Team Leader Auth & Portal API
app.use("/api/team", teamLeaderRoutes);

// Section B: Admin Auth & Management APIs
app.use("/api/auth", authRoutes);
app.use("/api/admin", tournamentRoutes);
app.use("/api/admin/registrations", registrationRoutes);
app.use("/api/admin/teams", teamRoutes);
app.use("/api/admin/players", playerRoutes);
app.use("/api/admin/athletes", athleteRoutes);
app.use("/api/admin/recovery", recoveryRoutes);
app.use("/api/admin/demo", hypotheticalDemoRoutes);
app.use("/api/admin/referees", (req, res, next) => {
    req.url = "/admin" + req.url;
    refereeRoutes(req, res, next);
});
app.use("/api/admin/matches", fixtureRoutes);
app.use("/api/admin/scores", scoreRoutes);
app.use("/api/admin/rankings", rankingRoutes);

// Section C: Referee Token Score Entry API
app.use("/api/referee", (req, res, next) => {
    req.url = "/public" + req.url;
    refereeRoutes(req, res, next);
});

if (require.main === module) {
    app.listen(PORT, () => {
        console.log(`Sportify running at http://localhost:${PORT}`);
    });
}

module.exports = app;

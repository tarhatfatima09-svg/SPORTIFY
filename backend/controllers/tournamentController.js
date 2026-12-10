const supabase = require("../supabase");

function mapTournamentRow(t, approvedTeams = 0, pendingRegs = 0) {
    return {
        tournament_id: t.id,
        tournament_name: t.name,
        sport: t.sport,
        description: t.description || "",
        start_date: t.start_date,
        end_date: t.end_date,
        venue: t.location,
        registration_deadline: t.registration_deadline || t.start_date,
        max_teams: t.max_teams ?? 16,
        min_players: t.min_players ?? 3,
        max_players: t.max_players ?? 15,
        format: t.format || "League",
        win_points: t.win_points ?? 3,
        draw_points: t.draw_points ?? 1,
        loss_points: t.loss_points ?? 0,
        status: t.status,
        is_published: Boolean(t.is_published),
        approved_teams: approvedTeams,
        pending_registrations: pendingRegs
    };
}

async function getDashboardStats(req, res) {
    try {
        const [
            { data: tournaments, error: tErr },
            { data: regs, error: rErr },
            { data: referees, error: rfErr },
            { data: matches, error: mErr },
            { data: teams, error: tmErr }
        ] = await Promise.all([
            supabase.from("tournaments").select("id, name"),
            supabase.from("registrations").select("id, reference_number, tournament_id, team_id, registration_date, status").order("id", { ascending: false }),
            supabase.from("referees").select("id"),
            supabase.from("matches").select("*").order("match_date", { ascending: true }).order("match_time", { ascending: true }),
            supabase.from("teams").select("id, name, captain_name")
        ]);

        const firstErr = tErr || rErr || rfErr || mErr || tmErr;
        if (firstErr) return res.status(500).json({ error: firstErr.message });

        const tList = tournaments || [];
        const rList = regs || [];
        const mList = matches || [];
        const tMap = new Map(tList.map(t => [t.id, t.name]));
        const teamMap = new Map((teams || []).map(t => [t.id, t]));

        const summary = {
            total_tournaments: tList.length,
            approved_teams: rList.filter(r => r.status === "Approved").length,
            pending_registrations: rList.filter(r => r.status === "Pending").length,
            total_referees: (referees || []).length,
            total_matches: mList.length,
            upcoming_matches: mList.filter(m => m.status === "Scheduled").length,
            completed_matches: mList.filter(m => m.status === "Completed").length
        };

        const recentRegistrations = rList.slice(0, 5).map(r => ({
            registration_id: r.id,
            reference_number: r.reference_number,
            status: r.status,
            registration_date: r.registration_date,
            team_name: teamMap.get(r.team_id)?.name || "-",
            captain_name: teamMap.get(r.team_id)?.captain_name || "-",
            tournament_name: tMap.get(r.tournament_id) || "-"
        }));

        const upcomingMatches = mList
            .filter(m => m.status === "Scheduled")
            .slice(0, 5)
            .map(m => ({
                match_id: m.id,
                match_date: m.match_date,
                match_time: m.match_time,
                venue: m.venue,
                status: m.status,
                tournament_name: tMap.get(m.tournament_id) || "-",
                team_a_name: teamMap.get(m.team_a_id)?.name || "-",
                team_b_name: teamMap.get(m.team_b_id)?.name || "-"
            }));

        const recentResults = mList
            .filter(m => m.status === "Completed")
            .slice(-5)
            .reverse()
            .map(m => ({
                match_id: m.id,
                team_a_score: m.team_a_score,
                team_b_score: m.team_b_score,
                result: m.result,
                match_date: m.match_date,
                tournament_name: tMap.get(m.tournament_id) || "-",
                team_a_name: teamMap.get(m.team_a_id)?.name || "-",
                team_b_name: teamMap.get(m.team_b_id)?.name || "-"
            }));

        res.json({ summary, recentRegistrations, upcomingMatches, recentResults });
    } catch (err) {
        console.error("Admin dashboard error:", err);
        res.status(500).json({ error: "Failed to load admin dashboard." });
    }
}

async function getTournaments(req, res) {
    try {
        const [{ data: rows, error: tErr }, { data: regs, error: rErr }] = await Promise.all([
            supabase.from("tournaments").select("*").order("id", { ascending: false }),
            supabase.from("registrations").select("tournament_id, status")
        ]);
        if (tErr || rErr) return res.status(500).json({ error: (tErr || rErr).message });

        const approvedMap = new Map();
        const pendingMap = new Map();
        (regs || []).forEach(r => {
            if (r.status === "Approved") approvedMap.set(r.tournament_id, (approvedMap.get(r.tournament_id) || 0) + 1);
            if (r.status === "Pending") pendingMap.set(r.tournament_id, (pendingMap.get(r.tournament_id) || 0) + 1);
        });

        res.json((rows || []).map(t => mapTournamentRow(t, approvedMap.get(t.id) || 0, pendingMap.get(t.id) || 0)));
    } catch (err) {
        res.status(500).json({ error: "Failed to fetch tournaments." });
    }
}

function validateTournamentPayload(body) {
    const {
        tournament_name, sport, description, start_date, end_date, venue,
        registration_deadline, max_teams, min_players, max_players,
        format, win_points, draw_points, loss_points, status, is_published
    } = body;

    if (!tournament_name || !sport || !start_date || !end_date || !venue || !registration_deadline) {
        return { error: "Name, sport, start date, end date, venue, and registration deadline are required." };
    }
    if (start_date > end_date) {
        return { error: "Start date must not be after end date." };
    }
    if (registration_deadline > start_date) {
        return { error: "Registration deadline must not be after tournament start date." };
    }

    const maxT = Number(max_teams ?? 16);
    const minP = Number(min_players ?? 3);
    const maxP = Number(max_players ?? 15);
    if (!Number.isInteger(maxT) || maxT < 2) return { error: "Maximum teams must be at least 2." };
    if (!Number.isInteger(minP) || minP < 1 || !Number.isInteger(maxP) || maxP < minP) {
        return { error: "Invalid player limits: min_players >= 1 and max_players >= min_players." };
    }

    return {
        data: {
            name: String(tournament_name).trim(),
            sport: String(sport).trim(),
            description: String(description || "").trim(),
            start_date,
            end_date,
            location: String(venue).trim(),
            registration_deadline,
            max_teams: maxT,
            min_players: minP,
            max_players: maxP,
            format: String(format || "League").trim(),
            win_points: Number(win_points ?? 3),
            draw_points: Number(draw_points ?? 1),
            loss_points: Number(loss_points ?? 0),
            status: status || "Registration Open",
            is_published: Boolean(is_published)
        }
    };
}

async function createTournament(req, res) {
    try {
        const parsed = validateTournamentPayload(req.body);
        if (parsed.error) return res.status(400).json({ error: parsed.error });

        const { data, error } = await supabase
            .from("tournaments")
            .insert([parsed.data])
            .select()
            .single();

        if (error) return res.status(400).json({ error: error.message });
        res.status(201).json(mapTournamentRow(data));
    } catch (err) {
        res.status(500).json({ error: "Failed to create tournament." });
    }
}

async function updateTournament(req, res) {
    try {
        const id = Number(req.params.id);
        if (!id) return res.status(400).json({ error: "Invalid tournament ID." });

        const parsed = validateTournamentPayload(req.body);
        if (parsed.error) return res.status(400).json({ error: parsed.error });

        const { data, error } = await supabase
            .from("tournaments")
            .update(parsed.data)
            .eq("id", id)
            .select()
            .maybeSingle();

        if (error) return res.status(400).json({ error: error.message });
        if (!data) return res.status(404).json({ error: "Tournament not found." });
        res.json(mapTournamentRow(data));
    } catch (err) {
        res.status(500).json({ error: "Failed to update tournament." });
    }
}

async function togglePublishTournament(req, res) {
    try {
        const id = Number(req.params.id);
        const is_published = Boolean(req.body.is_published);

        const { data, error } = await supabase
            .from("tournaments")
            .update({ is_published })
            .eq("id", id)
            .select("id, is_published")
            .maybeSingle();

        if (error) return res.status(400).json({ error: error.message });
        if (!data) return res.status(404).json({ error: "Tournament not found." });
        res.json({ tournament_id: id, is_published: data.is_published });
    } catch (err) {
        res.status(500).json({ error: "Failed to update publication status." });
    }
}

async function updateTournamentStatus(req, res) {
    try {
        const id = Number(req.params.id);
        const { status } = req.body;
        const allowed = ["Registration Open", "Registration Closed", "Upcoming", "Ongoing", "Completed"];
        if (!allowed.includes(status)) return res.status(400).json({ error: "Invalid tournament status." });

        const { data, error } = await supabase
            .from("tournaments")
            .update({ status })
            .eq("id", id)
            .select("id, status")
            .maybeSingle();

        if (error) return res.status(400).json({ error: error.message });
        if (!data) return res.status(404).json({ error: "Tournament not found." });
        res.json({ tournament_id: id, status: data.status });
    } catch (err) {
        res.status(500).json({ error: "Failed to update tournament status." });
    }
}

async function deleteTournament(req, res) {
    try {
        const id = Number(req.params.id);
        if (!id) return res.status(400).json({ error: "Invalid tournament ID." });

        const [{ count: matchCount }, { count: approvedCount }] = await Promise.all([
            supabase.from("matches").select("id", { count: "exact", head: true }).eq("tournament_id", id),
            supabase.from("registrations").select("id", { count: "exact", head: true }).eq("tournament_id", id).eq("status", "Approved")
        ]);

        if ((matchCount || 0) > 0 || (approvedCount || 0) > 0) {
            return res.status(409).json({
                error: "Cannot delete tournament with approved teams or scheduled/completed matches. Unpublish or mark Completed instead."
            });
        }

        const { error } = await supabase.from("tournaments").delete().eq("id", id);
        if (error) return res.status(400).json({ error: error.message });
        res.json({ message: "Tournament deleted successfully." });
    } catch (err) {
        res.status(500).json({ error: "Failed to delete tournament." });
    }
}

module.exports = {
    getDashboardStats,
    getTournaments,
    createTournament,
    updateTournament,
    togglePublishTournament,
    updateTournamentStatus,
    deleteTournament
};

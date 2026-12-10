const supabase = require("../supabase");
const { calculateTournamentStandings } = require("../utils/standings");
const { normalizeAthleteCode, resolveOrCreateAthlete } = require("../services/athleteConflictService");

function mapPublicTournament(t, approvedCount) {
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
        approved_teams: approvedCount
    };
}

async function getHomeOverview(req, res) {
    try {
        const [
            { data: tournaments, error: tErr },
            { data: regs, error: rErr },
            { data: matches, error: mErr },
            { data: teams, error: tmErr }
        ] = await Promise.all([
            supabase.from("tournaments").select("*").eq("is_published", true).order("start_date", { ascending: true }).limit(6),
            supabase.from("registrations").select("tournament_id").eq("status", "Approved"),
            supabase.from("matches").select("*").order("match_date", { ascending: true }).order("match_time", { ascending: true }),
            supabase.from("teams").select("id, name")
        ]);

        const firstErr = tErr || rErr || mErr || tmErr;
        if (firstErr) return res.status(500).json({ error: firstErr.message });

        const regCounts = new Map();
        (regs || []).forEach(r => regCounts.set(r.tournament_id, (regCounts.get(r.tournament_id) || 0) + 1));

        const tMap = new Map((tournaments || []).map(t => [t.id, t]));
        const teamMap = new Map((teams || []).map(t => [t.id, t.name]));

        const pubTournaments = (tournaments || []).map(t => mapPublicTournament(t, regCounts.get(t.id) || 0));

        const upcomingMatches = (matches || [])
            .filter(m => tMap.has(m.tournament_id) && m.status === "Scheduled")
            .slice(0, 6)
            .map(m => ({
                match_id: m.id,
                tournament_id: m.tournament_id,
                tournament_name: tMap.get(m.tournament_id)?.name || "-",
                sport: tMap.get(m.tournament_id)?.sport || "-",
                team_a_name: teamMap.get(m.team_a_id) || "-",
                team_b_name: teamMap.get(m.team_b_id) || "-",
                match_date: m.match_date,
                match_time: m.match_time,
                venue: m.venue,
                status: m.status
            }));

        const recentResults = (matches || [])
            .filter(m => tMap.has(m.tournament_id) && m.status === "Completed")
            .slice(-6)
            .reverse()
            .map(m => ({
                match_id: m.id,
                tournament_id: m.tournament_id,
                tournament_name: tMap.get(m.tournament_id)?.name || "-",
                sport: tMap.get(m.tournament_id)?.sport || "-",
                team_a_name: teamMap.get(m.team_a_id) || "-",
                team_b_name: teamMap.get(m.team_b_id) || "-",
                team_a_score: m.team_a_score,
                team_b_score: m.team_b_score,
                result: m.result,
                match_date: m.match_date,
                status: m.status
            }));

        res.json({ tournaments: pubTournaments, upcomingMatches, recentResults });
    } catch (err) {
        console.error("Public home overview error:", err);
        res.status(500).json({ error: "Failed to load tournament overview." });
    }
}

async function listPublishedTournaments(req, res) {
    try {
        const { search, sport, status, openOnly } = req.query;
        let query = supabase
            .from("tournaments")
            .select("*")
            .eq("is_published", true)
            .order("start_date", { ascending: true });

        if (sport) query = query.eq("sport", sport);
        if (status) query = query.eq("status", status);

        const [{ data: rows, error: tErr }, { data: regs, error: rErr }] = await Promise.all([
            query,
            supabase.from("registrations").select("tournament_id").eq("status", "Approved")
        ]);
        if (tErr || rErr) return res.status(500).json({ error: (tErr || rErr).message });

        const regCounts = new Map();
        (regs || []).forEach(r => regCounts.set(r.tournament_id, (regCounts.get(r.tournament_id) || 0) + 1));

        const todayStr = new Date().toISOString().slice(0, 10);
        let results = (rows || []).map(t => mapPublicTournament(t, regCounts.get(t.id) || 0));

        if (openOnly === "1" || openOnly === "true") {
            results = results.filter(r =>
                r.status === "Registration Open" &&
                String(r.registration_deadline).slice(0, 10) >= todayStr
            );
        }

        if (search) {
            const q = String(search).toLowerCase();
            results = results.filter(r =>
                r.tournament_name.toLowerCase().includes(q) ||
                r.sport.toLowerCase().includes(q) ||
                r.venue.toLowerCase().includes(q)
            );
        }

        res.json(results);
    } catch (err) {
        res.status(500).json({ error: "Failed to load published tournaments." });
    }
}

async function getPublishedTournamentDetails(req, res) {
    try {
        const tournamentId = Number(req.params.id);
        if (!tournamentId) return res.status(400).json({ error: "Invalid tournament ID." });

        const { data: tournament, error: tErr } = await supabase
            .from("tournaments")
            .select("*")
            .eq("id", tournamentId)
            .eq("is_published", true)
            .maybeSingle();

        if (tErr) return res.status(500).json({ error: tErr.message });
        if (!tournament) return res.status(404).json({ error: "Tournament not found or not published." });

        const [{ data: regs }, { data: matches }, { data: allTeams }] = await Promise.all([
            supabase.from("registrations").select("team_id, teams(id, name)").eq("tournament_id", tournamentId).eq("status", "Approved"),
            supabase.from("matches").select("*").eq("tournament_id", tournamentId).order("match_date", { ascending: true }).order("match_time", { ascending: true }).order("id", { ascending: true }),
            supabase.from("teams").select("id, name")
        ]);

        const approvedTeamIds = (regs || []).map(r => r.team_id);
        let players = [];
        if (approvedTeamIds.length > 0) {
            const { data: pData } = await supabase
                .from("players")
                .select("id, team_id, name, player_identifier")
                .in("team_id", approvedTeamIds)
                .order("id", { ascending: true });
            players = pData || [];
        }

        const playersByTeam = new Map();
        players.forEach(p => {
            if (!playersByTeam.has(p.team_id)) playersByTeam.set(p.team_id, []);
            playersByTeam.get(p.team_id).push({
                player_name: p.name,
                player_identifier: p.player_identifier
            });
        });

        const publicTeams = (regs || [])
            .filter(r => r.teams)
            .map(r => {
                const roster = playersByTeam.get(r.teams.id) || [];
                return {
                    team_id: r.teams.id,
                    team_name: r.teams.name,
                    player_count: roster.length,
                    players: roster
                };
            })
            .sort((a, b) => a.team_name.localeCompare(b.team_name));

        const teamMap = new Map((allTeams || []).map(t => [t.id, t.name]));
        const numberedMatches = (matches || []).map((m, idx) => ({
            match_id: m.id,
            match_number: `Match ${String(idx + 1).padStart(2, "0")}`,
            match_date: m.match_date,
            match_time: m.match_time,
            venue: m.venue,
            status: m.status,
            team_a_score: m.team_a_score,
            team_b_score: m.team_b_score,
            result: m.result,
            team_a_name: teamMap.get(m.team_a_id) || "-",
            team_b_name: teamMap.get(m.team_b_id) || "-"
        }));

        const standingsData = await calculateTournamentStandings(tournamentId);
        const mapped = mapPublicTournament(tournament, publicTeams.length);
        const todayStr = new Date().toISOString().slice(0, 10);
        const registration_open =
            mapped.status === "Registration Open" &&
            String(mapped.registration_deadline).slice(0, 10) >= todayStr &&
            publicTeams.length < Number(mapped.max_teams);

        res.json({
            tournament: {
                ...mapped,
                approved_teams_count: publicTeams.length,
                registration_open
            },
            teams: publicTeams,
            upcoming_matches: numberedMatches.filter(m => m.status !== "Completed"),
            completed_matches: numberedMatches.filter(m => m.status === "Completed"),
            standings: standingsData ? standingsData.standings : []
        });
    } catch (err) {
        console.error("Public tournament details error:", err);
        res.status(500).json({ error: "Failed to load tournament details." });
    }
}

async function submitTeamRegistration(req, res) {
    try {
        const { tournament_id, team_name, captain_name, captain_phone, captain_email, players } = req.body;
        const tid = Number(tournament_id);

        if (!tid || !team_name || !captain_name || !captain_phone || !captain_email) {
            return res.status(400).json({ error: "Tournament, team name, and all captain details are required." });
        }

        const cleanTeamName = String(team_name).trim();
        const cleanCaptainName = String(captain_name).trim();
        const cleanPhone = String(captain_phone).trim();
        const cleanEmail = String(captain_email).trim();

        if (!/^[0-9+\-\s()]{7,20}$/.test(cleanPhone)) {
            return res.status(400).json({ error: "Please enter a valid captain phone number." });
        }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
            return res.status(400).json({ error: "Please enter a valid captain email address." });
        }

        const { data: tournament } = await supabase
            .from("tournaments")
            .select("*")
            .eq("id", tid)
            .eq("is_published", true)
            .maybeSingle();

        if (!tournament) return res.status(404).json({ error: "Selected tournament is not available." });

        const deadline = tournament.registration_deadline || tournament.start_date;
        const todayStr = new Date().toISOString().slice(0, 10);

        if (tournament.status !== "Registration Open") {
            return res.status(400).json({ error: "Registration is currently closed for this tournament." });
        }
        if (String(deadline).slice(0, 10) < todayStr) {
            return res.status(400).json({ error: "The registration deadline for this tournament has passed." });
        }

        const { data: existingRegs } = await supabase
            .from("registrations")
            .select("id, status, teams(name)")
            .eq("tournament_id", tid);

        const approvedCount = (existingRegs || []).filter(r => r.status === "Approved").length;
        if (approvedCount >= (tournament.max_teams ?? 16)) {
            return res.status(400).json({ error: "This tournament has already reached its maximum team capacity." });
        }

        const duplicate = (existingRegs || []).some(
            r => r.status !== "Rejected" && (r.teams?.name || "").toLowerCase() === cleanTeamName.toLowerCase()
        );
        if (duplicate) {
            return res.status(409).json({ error: `Team "${cleanTeamName}" is already registered for this tournament.` });
        }

        const minP = tournament.min_players ?? 3;
        const maxP = tournament.max_players ?? 15;
        const rawPlayers = Array.isArray(players)
            ? players
                  .map((p, idx) => ({
                      name: String(p?.player_name || "").trim(),
                  player_identifier: normalizeAthleteCode(p?.player_identifier),
                      jersey_number: idx + 1
                  }))
                  .filter(p => p.name.length > 0)
            : [];

        if (rawPlayers.length < minP || rawPlayers.length > maxP) {
            return res.status(400).json({
                error: `Please enter between ${minP} and ${maxP} players for ${tournament.name}.`
            });
        }

        if (rawPlayers.some(p => !p.player_identifier)) {
            return res.status(400).json({
                error: "Each player must include a unique Student / Athlete ID (e.g. STU-101)."
            });
        }

        const seenCodes = new Set();
        for (const p of rawPlayers) {
            if (seenCodes.has(p.player_identifier)) {
                return res.status(409).json({
                    error: `Duplicate athlete ID "${p.player_identifier}" within your team roster.`
                });
            }
            seenCodes.add(p.player_identifier);
        }

        // Resolve/validate common athlete identities before creating team
        const resolvedPlayers = [];
        for (const p of rawPlayers) {
            const athlete = await resolveOrCreateAthlete({
                player_name: p.name,
                player_identifier: p.player_identifier
            });
            resolvedPlayers.push({
                name: athlete.full_name,
                player_identifier: athlete.athlete_code,
                athlete_id: athlete.id,
                jersey_number: p.jersey_number
            });
        }

        const { data: createdTeam, error: tmErr } = await supabase
            .from("teams")
            .insert([{
                name: cleanTeamName,
                captain_name: cleanCaptainName,
                captain_phone: cleanPhone,
                captain_email: cleanEmail,
                tournament_id: tid,
                coach_name: cleanCaptainName,
                email: cleanEmail
            }])
            .select()
            .single();

        if (tmErr) return res.status(500).json({ error: tmErr.message });

        const playerRows = resolvedPlayers.map(p => ({ ...p, team_id: createdTeam.id }));
        const { error: pErr } = await supabase.from("players").insert(playerRows);
        if (pErr) {
            await supabase.from("teams").delete().eq("id", createdTeam.id);
            return res.status(500).json({ error: pErr.message });
        }

        const tempRef = `REG-TMP-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
        const { data: createdReg, error: regErr } = await supabase
            .from("registrations")
            .insert([{
                reference_number: tempRef,
                tournament_id: tid,
                team_id: createdTeam.id,
                status: "Pending"
            }])
            .select()
            .single();

        if (regErr) {
            await supabase.from("teams").delete().eq("id", createdTeam.id);
            return res.status(500).json({ error: regErr.message });
        }

        const referenceNumber = `REG-${1000 + createdReg.id}`;
        await supabase
            .from("registrations")
            .update({ reference_number: referenceNumber })
            .eq("id", createdReg.id);

        res.status(201).json({
            message: "Registration submitted successfully.",
            reference_number: referenceNumber,
            status: "Pending Approval",
            team_name: cleanTeamName,
            tournament_name: tournament.name
        });
    } catch (err) {
        console.error("Team registration error:", err);
        res.status(err.status || 500).json({ error: err.message || "Failed to submit team registration." });
    }
}

module.exports = {
    getHomeOverview,
    listPublishedTournaments,
    getPublishedTournamentDetails,
    submitTeamRegistration
};

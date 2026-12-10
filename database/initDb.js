const supabase = require("../backend/supabase");
const { hashPassword } = require("../backend/utils/security");
const { resolveOrCreateAthlete } = require("../backend/services/athleteConflictService");

async function initSupabaseData() {
    const defaultUsername = process.env.ADMIN_DEFAULT_USERNAME || "admin";
    const defaultPassword = process.env.ADMIN_DEFAULT_PASSWORD || "Admin@1234";

    // Check connection to admins table
    const { data: existingAdmin, error: adminErr } = await supabase
        .from("admins")
        .select("id, username")
        .eq("username", defaultUsername)
        .maybeSingle();

    if (adminErr) {
        throw new Error(
            `Supabase check failed (${adminErr.message}). Make sure you ran database/schema.sql in Supabase SQL Editor and set SUPABASE_SERVICE_ROLE_KEY in .env.`
        );
    }

    if (!existingAdmin) {
        const password_hash = hashPassword(defaultPassword);
        const { error: insErr } = await supabase
            .from("admins")
            .insert([{ username: defaultUsername, password_hash }]);
        if (insErr) throw new Error(insErr.message);
        console.log(`Created default admin user "${defaultUsername}".`);
    } else {
        console.log(`Admin user "${defaultUsername}" already exists.`);
    }

    if (process.argv.includes("--seed")) {
        await seedSampleTournament();
    }

    console.log("Supabase initialization complete.");
}

async function seedSampleTournament() {
    const { data: existingT } = await supabase
        .from("tournaments")
        .select("id")
        .eq("name", "College Football Tournament")
        .maybeSingle();

    if (existingT) {
        console.log("Sample College Football Tournament already exists; skipping seed.");
        return;
    }

    const addDays = (days) => new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);

    const { data: tourn, error: tErr } = await supabase
        .from("tournaments")
        .insert([{
            name: "College Football Tournament",
            sport: "Football",
            description: "Annual inter-departmental league-style college football championship held at the College Ground.",
            start_date: addDays(3),
            end_date: addDays(17),
            location: "College Ground",
            registration_deadline: addDays(2),
            max_teams: 8,
            min_players: 3,
            max_players: 15,
            format: "League",
            win_points: 3,
            draw_points: 1,
            loss_points: 0,
            status: "Registration Open",
            is_published: true
        }])
        .select()
        .single();

    if (tErr) throw new Error(tErr.message);

    const { error: refErr } = await supabase
        .from("referees")
        .insert([{
            name: "Arjun Mehta",
            phone: "9876501122",
            email: "arjun.ref@college.edu",
            expertise: "Football",
            availability: "Available"
        }]);
    if (refErr) throw new Error(refErr.message);

    const sampleTeams = [
        { name: "Eagles", captain_name: "Rohan Verma", captain_phone: "9811100001", captain_email: "rohan@eagles.edu" },
        { name: "Tigers", captain_name: "Karan Nair", captain_phone: "9811100002", captain_email: "karan@tigers.edu" },
        { name: "Lions", captain_name: "Siddharth Rao", captain_phone: "9811100003", captain_email: "sid@lions.edu" },
        { name: "Panthers", captain_name: "Vikram Joshi", captain_phone: "9811100004", captain_email: "vikram@panthers.edu" }
    ];

    for (const tm of sampleTeams) {
        const { data: createdTeam, error: tmErr } = await supabase
            .from("teams")
            .insert([{
                name: tm.name,
                captain_name: tm.captain_name,
                captain_phone: tm.captain_phone,
                captain_email: tm.captain_email,
                tournament_id: tourn.id,
                coach_name: tm.captain_name,
                email: tm.captain_email
            }])
            .select()
            .single();
        if (tmErr) throw new Error(tmErr.message);

        const prefix = tm.name.slice(0, 3).toUpperCase();
        const players = [];
        for (const n of [1, 2, 3]) {
            const pName = `${tm.name} Player ${n}`;
            const pCode = `${prefix}-0${n}`;
            let athleteId = null;
            try {
                const athlete = await resolveOrCreateAthlete({ player_name: pName, player_identifier: pCode });
                athleteId = athlete.id;
            } catch {
                // Skip athlete linking if 001 migration not yet run
            }
            players.push({
                team_id: createdTeam.id,
                name: pName,
                player_identifier: pCode,
                athlete_id: athleteId,
                jersey_number: n,
                player_role: n === 1 ? "Forward" : n === 2 ? "Midfielder" : "Defender"
            });
        }
        const { error: pErr } = await supabase.from("players").insert(players);
        if (pErr) throw new Error(pErr.message);

        const { error: rErr } = await supabase.from("registrations").insert([{
            reference_number: `REG-${1000 + createdTeam.id}`,
            tournament_id: tourn.id,
            team_id: createdTeam.id,
            status: "Approved"
        }]);
        if (rErr) throw new Error(rErr.message);
    }

    console.log("Seeded College Football Tournament (Eagles, Tigers, Lions, Panthers) + referee.");
}

initSupabaseData().catch(err => {
    console.error("Database initialization failed:", err.message);
    process.exit(1);
});

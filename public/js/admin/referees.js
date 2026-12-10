const panel = document.getElementById("refereePanel");
const form = document.getElementById("refereeForm");
const tableBody = document.getElementById("adminRefTable");
const searchInput = document.getElementById("refSearch");

let referees = [];
let editingId = null;

document.getElementById("newRefereeBtn").addEventListener("click", () => {
    editingId = null;
    form.reset();
    document.getElementById("refFormTitle").textContent = "Add Referee";
    panel.hidden = false;
});

document.getElementById("cancelRefBtn").addEventListener("click", () => {
    editingId = null;
    panel.hidden = true;
});

async function loadReferees() {
    try {
        referees = await window.sportify.api("/api/admin/referees");
        renderTable();
    } catch (err) {
        window.sportify.toast(err.message, "error");
    }
}

function renderTable() {
    const q = (searchInput.value || "").toLowerCase();
    const filtered = referees.filter(r =>
        r.referee_name.toLowerCase().includes(q) ||
        r.expertise.toLowerCase().includes(q)
    );

    tableBody.innerHTML = "";
    if (filtered.length === 0) {
        tableBody.innerHTML = `<tr><td colspan="6" class="empty-cell">No referees found.</td></tr>`;
        return;
    }

    filtered.forEach(r => {
        const tr = document.createElement("tr");

        const tdName = document.createElement("td");
        tdName.className = "cell-strong";
        tdName.textContent = r.referee_name;

        const tdContact = document.createElement("td");
        tdContact.innerHTML = `<div>${window.sportify.esc(r.phone)}</div>
            <div class="cell-sub">${window.sportify.esc(r.email || "No email")}</div>`;

        const tdExp = document.createElement("td");
        tdExp.textContent = r.expertise;

        const tdAvail = document.createElement("td");
        tdAvail.appendChild(window.sportify.badge(r.availability));

        const tdMatches = document.createElement("td");
        tdMatches.textContent = r.active_matches || 0;

        const tdAct = document.createElement("td");
        tdAct.className = "action-group";

        const editBtn = document.createElement("button");
        editBtn.type = "button";
        editBtn.className = "table-btn table-btn-edit";
        editBtn.textContent = "Edit";
        editBtn.addEventListener("click", () => openEdit(r));

        const delBtn = document.createElement("button");
        delBtn.type = "button";
        delBtn.className = "table-btn table-btn-delete";
        delBtn.textContent = "Delete";
        delBtn.addEventListener("click", () => deleteRef(r));

        tdAct.append(editBtn, delBtn);
        tr.append(tdName, tdContact, tdExp, tdAvail, tdMatches, tdAct);
        tableBody.appendChild(tr);
    });
}

function openEdit(r) {
    editingId = r.referee_id;
    document.getElementById("refFormTitle").textContent = `Edit Referee: ${r.referee_name}`;
    document.getElementById("rName").value = r.referee_name;
    document.getElementById("rPhone").value = r.phone;
    document.getElementById("rEmail").value = r.email || "";
    document.getElementById("rExpertise").value = r.expertise;
    document.getElementById("rAvailability").value = r.availability;
    panel.hidden = false;
    panel.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

async function deleteRef(r) {
    if (!confirm(`Delete referee "${r.referee_name}"?`)) return;
    try {
        await window.sportify.api(`/api/admin/referees/${r.referee_id}`, { method: "DELETE" });
        window.sportify.toast("Referee deleted.");
        await loadReferees();
    } catch (err) {
        window.sportify.toast(err.message, "error");
    }
}

form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const payload = {
        referee_name: document.getElementById("rName").value.trim(),
        phone: document.getElementById("rPhone").value.trim(),
        email: document.getElementById("rEmail").value.trim(),
        expertise: document.getElementById("rExpertise").value.trim(),
        availability: document.getElementById("rAvailability").value
    };

    try {
        if (editingId) {
            await window.sportify.api(`/api/admin/referees/${editingId}`, {
                method: "PUT",
                body: JSON.stringify(payload)
            });
            window.sportify.toast("Referee updated.");
        } else {
            await window.sportify.api("/api/admin/referees", {
                method: "POST",
                body: JSON.stringify(payload)
            });
            window.sportify.toast("Referee added.");
        }
        panel.hidden = true;
        editingId = null;
        await loadReferees();
    } catch (err) {
        window.sportify.toast(err.message, "error");
    }
});

searchInput.addEventListener("input", renderTable);

(async () => {
    if (await window.requireAdminSession()) await loadReferees();
})();

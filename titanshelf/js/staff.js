// =========================================================
// TitanShelf — Staff Directory & Status Management Logic
// =========================================================

document.addEventListener("DOMContentLoaded", async () => {
  const client = window.supabaseClient;
  if (!client) return;

  // Settings
  const BUCKET_NAME = "titanshelf-media";
  const MAX_MB = 0.5;
  const MAX_BYTES = MAX_MB * 1024 * 1024;
  const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp"];

  // Fallback avatar shown when a staff member has no uploaded photo
  const DEFAULT_STAFF_AVATAR =
    "data:image/svg+xml;utf8," +
    encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" width="88" height="88" viewBox="0 0 88 88"><rect width="88" height="88" rx="44" fill="#162440"/><circle cx="44" cy="34" r="14" fill="#60a5fa"/><path d="M20 74c2-14 12-22 24-22s22 8 24 22" fill="#60a5fa"/></svg>'
    );

  // Confirm active session (auth.js handles redirecting logged-out users)
  const { data: sessionData } = await client.auth.getSession();
  if (!sessionData.session) return;
  const currentUser = sessionData.session.user;

  // HTML elements
  const staffForm = document.getElementById("staffForm");
  const photoInput = document.getElementById("staffPhotoInput");
  const fileError = document.getElementById("staffFileError");
  const tableBody = document.getElementById("staffTableBody");

  let allStaff = [];

  // -------------------------------------------------------
  // Helper Functions
  // -------------------------------------------------------

  function escapeHtml(text) {
    const div = document.createElement("div");
    div.textContent = text ?? "";
    return div.innerHTML;
  }

  function formatPKR(amount) {
    const num = Number(amount) || 0;
    return "PKR " + num.toLocaleString("en-PK", { maximumFractionDigits: 0 });
  }

  // Bootstrap connection: show a floating Toast notification
  function showToast(message, isError = false) {
    const toastEl = document.getElementById("appToast");
    const toastBody = document.getElementById("appToastBody");
    if (!toastEl || !toastBody || !window.bootstrap) return;

    toastBody.textContent = message;
    toastEl.classList.remove("text-bg-success", "text-bg-danger");
    toastEl.classList.add(isError ? "text-bg-danger" : "text-bg-success");

    window.bootstrap.Toast.getOrCreateInstance(toastEl).show();
  }

  function findStaffById(id) {
    return allStaff.find((item) => String(item.id) === String(id));
  }

  function validateImageFile(file) {
    fileError.textContent = "";
    if (!file) return true;

    if (!ALLOWED_TYPES.includes(file.type)) {
      fileError.textContent = "Invalid file type. Please choose a JPG, PNG, or WebP image.";
      photoInput.value = "";
      return false;
    }

    if (file.size > MAX_BYTES) {
      const actualMB = (file.size / (1024 * 1024)).toFixed(2);
      fileError.textContent = `Image too large (${actualMB} MB). Max allowed is ${MAX_MB} MB.`;
      photoInput.value = "";
      return false;
    }

    return true;
  }

  async function uploadStaffPhoto(file) {
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
    const filePath = `${currentUser.id}/staff/${Date.now()}-${safeName}`;

    const { error } = await client.storage.from(BUCKET_NAME).upload(filePath, file);
    if (error) throw new Error(error.message);

    const { data } = client.storage.from(BUCKET_NAME).getPublicUrl(filePath);
    return data.publicUrl;
  }

  // -------------------------------------------------------
  // Render Staff Table
  // -------------------------------------------------------
  function renderStaff(list) {
    tableBody.innerHTML = "";

    if (list.length === 0) {
      tableBody.innerHTML = '<tr><td colspan="7" class="table-empty">No staff members added yet. Add your first team member above.</td></tr>';
      return;
    }

    for (let i = 0; i < list.length; i++) {
      const emp = list[i];
      const photoUrl = emp.photo_url || DEFAULT_STAFF_AVATAR;
      const isActive = emp.status === "Active";
      const toggleClass = isActive ? "badge badge-ok" : "badge badge-inactive";

      const row = document.createElement("tr");
      row.innerHTML = `
        <td>
          <img src="${escapeHtml(photoUrl)}" alt="${escapeHtml(emp.full_name)}" class="thumb-avatar" />
        </td>
        <td>
          <span class="cell-primary">${escapeHtml(emp.full_name)}</span>
        </td>
        <td>
          <span class="cell-primary">${escapeHtml(emp.role)}</span>
          <span class="cell-sub">${escapeHtml(emp.department)}</span>
        </td>
        <td>${escapeHtml(emp.phone)}</td>
        <td>${formatPKR(emp.salary)}</td>
        <td>
          <button
            type="button"
            class="${toggleClass} toggle-status-btn"
            data-id="${emp.id}"
            title="Click to toggle Active / Inactive"
          >${escapeHtml(emp.status)}</button>
        </td>
        <td>
          <button type="button" class="btn btn-danger btn-sm delete-staff-btn" data-id="${emp.id}">Delete</button>
        </td>
      `;
      tableBody.appendChild(row);
    }
  }

  // -------------------------------------------------------
  // Database Actions (Load, Toggle Status, Delete)
  // -------------------------------------------------------
  async function loadStaff() {
    tableBody.innerHTML = '<tr><td colspan="7" class="table-empty">Loading staff directory...</td></tr>';

    const { data, error } = await client
      .from("staff")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) {
      tableBody.innerHTML = `<tr><td colspan="7" class="table-empty">Error loading staff: ${escapeHtml(error.message)}</td></tr>`;
      return;
    }

    allStaff = data || [];
    renderStaff(allStaff);
  }

  async function toggleStaffStatus(staffId, btn) {
    const employee = findStaffById(staffId);
    if (!employee) return;

    const nextStatus = employee.status === "Active" ? "Inactive" : "Active";
    btn.disabled = true;

    const { error } = await client
      .from("staff")
      .update({ status: nextStatus })
      .eq("id", staffId);

    if (error) {
      showToast("Failed to update status: " + error.message, true);
      btn.disabled = false;
      return;
    }

    employee.status = nextStatus;
    renderStaff(allStaff);
    showToast(`${employee.full_name} is now ${nextStatus}.`);
  }

  async function deleteStaff(staffId, btn) {
    const employee = findStaffById(staffId);
    if (!employee) return;

    if (!confirm(`Remove "${employee.full_name}" from staff?`)) return;

    btn.disabled = true;
    btn.textContent = "...";

    const { error } = await client.from("staff").delete().eq("id", staffId);

    if (error) {
      showToast("Failed to delete employee: " + error.message, true);
      btn.disabled = false;
      btn.textContent = "Delete";
      return;
    }

    showToast("Employee removed.");
    await loadStaff();
  }

  // -------------------------------------------------------
  // Event Listeners
  // -------------------------------------------------------
  photoInput.addEventListener("change", () => {
    validateImageFile(photoInput.files[0]);
  });

  staffForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    fileError.textContent = "";

    const fullName = document.getElementById("staffName").value.trim();
    const role = document.getElementById("staffRole").value.trim();
    const department = document.getElementById("staffDept").value.trim();
    const phone = document.getElementById("staffPhone").value.trim();
    const salary = Number(document.getElementById("staffSalary").value);

    if (!fullName || !role || !department || !phone) {
      fileError.textContent = "Please fill in all staff details.";
      return;
    }

    if (isNaN(salary) || salary < 0) {
      fileError.textContent = "Salary must be 0 or greater.";
      return;
    }

    const selectedFile = photoInput.files[0];
    if (!validateImageFile(selectedFile)) return;

    const submitBtn = staffForm.querySelector('button[type="submit"]');
    submitBtn.disabled = true;
    submitBtn.textContent = "Adding...";

    try {
      let photoUrl = null;
      if (selectedFile) {
        photoUrl = await uploadStaffPhoto(selectedFile);
      }

      const newEmployee = {
        user_id: currentUser.id,
        full_name: fullName,
        role: role,
        department: department,
        phone: phone,
        salary: salary,
        status: "Active",
        photo_url: photoUrl
      };

      const { error } = await client.from("staff").insert(newEmployee);
      if (error) throw new Error(error.message);

      staffForm.reset();
      showToast("Employee added to directory!");
      await loadStaff();
    } catch (err) {
      fileError.textContent = "Could not add employee: " + err.message;
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = "Add Employee";
    }
  });

  tableBody.addEventListener("click", (event) => {
    const btn = event.target.closest("button");
    if (!btn) return;

    const staffId = btn.dataset.id;
    if (btn.classList.contains("toggle-status-btn")) {
      toggleStaffStatus(staffId, btn);
    } else if (btn.classList.contains("delete-staff-btn")) {
      deleteStaff(staffId, btn);
    }
  });

  await loadStaff();
});

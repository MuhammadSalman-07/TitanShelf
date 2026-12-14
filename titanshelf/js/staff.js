// =========================================================
// TitanShelf — Staff Directory & Status Management Logic
// =========================================================

document.addEventListener("DOMContentLoaded", async () => {
  const client = window.supabaseClient;

  // Configuration constants
  const BUCKET_NAME = "titanshelf-media";
  const MAX_MB = 0.5;
  const MAX_BYTES = MAX_MB * 1024 * 1024; // 524,288 bytes (0.5 MB)
  const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp", "image/jpg",];

  // Clean built-in SVG avatar used when no staff photo is uploaded
  const DEFAULT_STAFF_AVATAR =
    "data:image/svg+xml;utf8," +
    encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" width="88" height="88" viewBox="0 0 88 88">
        <rect width="88" height="88" rx="44" fill="#162440"/>
        <circle cx="44" cy="34" r="14" fill="#60a5fa"/>
        <path d="M20 74c2-14 12-22 24-22s22 8 24 22" fill="#60a5fa"/>
      </svg>`
    );

  // Confirm active session (auth.js handles redirecting logged-out users)
  const { data: sessionData } = await client.auth.getSession();
  if (!sessionData.session) {
    return;
  }
  const currentUser = sessionData.session.user;

  // Grab HTML elements by their exact IDs from staff.html
  const staffForm = document.getElementById("staffForm");
  const photoInput = document.getElementById("staffPhotoInput");
  const fileError = document.getElementById("staffFileError");
  const tableBody = document.getElementById("staffTableBody");

  // Local array storing all fetched staff records (like std::vector<Staff>)
  let allStaff = [];

  // -------------------------------------------------------
  // Helper Functions
  // -------------------------------------------------------

  function escapeHtml(text) {
    return String(text ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function formatPKR(amount) {
    const num = Number(amount) || 0;
    return "PKR " + num.toLocaleString("en-PK", { maximumFractionDigits: 0 });
  }

  // Validates file type and 0.5 MB maximum size
  function validateImageFile(file) {
    fileError.textContent = "";

    if (!file) {
      return true;
    }

    if (!ALLOWED_TYPES.includes(file.type)) {
      fileError.textContent =
        "Invalid file type. Please choose a JPG, PNG, or WebP image.";
      photoInput.value = "";
      return false;
    }

    if (file.size > MAX_BYTES) {
      const actualMB = (file.size / (1024 * 1024)).toFixed(2);
      fileError.textContent =
        `Image too large (${actualMB} MB). Maximum allowed size is ${MAX_MB} MB.`;
      photoInput.value = "";
      return false;
    }

    return true;
  }

  // Uploads a staff photo to Supabase Storage and returns its public URL
  async function uploadStaffPhoto(file) {
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
    const filePath = `${currentUser.id}/staff/${Date.now()}-${safeName}`;

    const { error: uploadError } = await client.storage
      .from(BUCKET_NAME)
      .upload(filePath, file);

    if (uploadError) {
      throw new Error(uploadError.message);
    }

    const { data: urlData } = client.storage
      .from(BUCKET_NAME)
      .getPublicUrl(filePath);

    return urlData.publicUrl;
  }

  // -------------------------------------------------------
  // 1. Live Photo Validation on File Pick
  // -------------------------------------------------------
  photoInput.addEventListener("change", () => {
    const file = photoInput.files[0];
    validateImageFile(file);
  });

  // -------------------------------------------------------
  // 2. Render Staff Members into the HTML Table
  // -------------------------------------------------------
  function renderStaff(list) {
    tableBody.innerHTML = "";

    if (list.length === 0) {
      tableBody.innerHTML = `
        <tr>
          <td colspan="7" class="table-empty">
            No staff members added yet. Add your first team member above.
          </td>
        </tr>
      `;
      return;
    }

    for (let i = 0; i < list.length; i++) {
      const emp = list[i];
      const photoUrl = emp.photo_url || DEFAULT_STAFF_AVATAR;
      const isActive = emp.status === "Active";

      // Style the toggle button green for Active, gray for Inactive
      const toggleClass = isActive ? "badge badge-ok" : "badge badge-inactive";

      const row = document.createElement("tr");
      row.innerHTML = `
        <td>
          <img
            src="${escapeHtml(photoUrl)}"
            alt="${escapeHtml(emp.full_name)}"
            class="thumb-avatar"
          />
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
            style="cursor: pointer;"
          >${escapeHtml(emp.status)}</button>
        </td>
        <td>
          <button
            type="button"
            class="btn btn-danger btn-sm delete-staff-btn"
            data-id="${emp.id}"
          >Delete</button>
        </td>
      `;

      tableBody.appendChild(row);
    }
  }

  // -------------------------------------------------------
  // 3. Fetch Staff from Supabase
  // -------------------------------------------------------
  async function loadStaff() {
    tableBody.innerHTML = `
      <tr>
        <td colspan="7" class="table-empty">Loading staff directory...</td>
      </tr>
    `;

    const { data, error } = await client
      .from("staff")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) {
      tableBody.innerHTML = `
        <tr>
          <td colspan="7" class="table-empty">Error loading staff: ${escapeHtml(error.message)}</td>
        </tr>
      `;
      return;
    }

    allStaff = data || [];
    renderStaff(allStaff);
  }

  // -------------------------------------------------------
  // 4. Add New Employee (Form Submit + Optional Photo Upload)
  // -------------------------------------------------------
  staffForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    fileError.textContent = "";

    const selectedFile = photoInput.files[0];
    if (!validateImageFile(selectedFile)) {
      return;
    }

    const submitBtn = staffForm.querySelector('button[type="submit"]');
    submitBtn.disabled = true;
    submitBtn.textContent = "Adding...";

    try {
      let photoUrl = DEFAULT_STAFF_AVATAR;
      if (selectedFile) {
        photoUrl = await uploadStaffPhoto(selectedFile);
      }

      const newEmployee = {
        user_id: currentUser.id,
        full_name: document.getElementById("staffName").value.trim(),
        role: document.getElementById("staffRole").value.trim(),
        department: document.getElementById("staffDept").value.trim(),
        phone: document.getElementById("staffPhone").value.trim(),
        salary: Number(document.getElementById("staffSalary").value),
        status: "Active",
        photo_url: photoUrl
      };

      const { error: insertError } = await client
        .from("staff")
        .insert(newEmployee);

      if (insertError) {
        throw new Error(insertError.message);
      }

      staffForm.reset();
      await loadStaff();
    } catch (err) {
      fileError.textContent = "Could not add employee: " + err.message;
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = "Add Employee";
    }
  });

  // -------------------------------------------------------
  // 5. Handle Status Toggle & Delete Button Clicks
  // -------------------------------------------------------
  tableBody.addEventListener("click", async (event) => {
    const clickedBtn = event.target.closest("button");
    if (!clickedBtn) return;

    const staffId = clickedBtn.dataset.id;
    const employee = allStaff.find((item) => item.id === staffId);
    if (!employee) return;

    // Case A: Toggle Active <-> Inactive
    if (clickedBtn.classList.contains("toggle-status-btn")) {
      const nextStatus = employee.status === "Active" ? "Inactive" : "Active";
      clickedBtn.disabled = true;

      const { error } = await client
        .from("staff")
        .update({ status: nextStatus })
        .eq("id", staffId);

      if (error) {
        alert("Failed to update status: " + error.message);
        clickedBtn.disabled = false;
        return;
      }

      employee.status = nextStatus;
      renderStaff(allStaff);
      return;
    }

    // Case B: Delete employee
    if (clickedBtn.classList.contains("delete-staff-btn")) {
      const confirmed = confirm(`Remove "${employee.full_name}" from staff?`);
      if (!confirmed) return;

      clickedBtn.disabled = true;
      clickedBtn.textContent = "...";

      const { error } = await client
        .from("staff")
        .delete()
        .eq("id", staffId);

      if (error) {
        alert("Failed to delete employee: " + error.message);
        clickedBtn.disabled = false;
        clickedBtn.textContent = "Delete";
        return;
      }

      await loadStaff();
    }
  });

  // Initial fetch on page load
  await loadStaff();
});
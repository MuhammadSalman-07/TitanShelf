// =========================================================
// TitanShelf — Products & Live Inventory Logic
// =========================================================

document.addEventListener("DOMContentLoaded", async () => {
  const client = window.supabaseClient;

  // Configuration constants (like C++ const values)
  const BUCKET_NAME = "titanshelf-media";
  const MAX_MB = 0.5;
  const MAX_BYTES = MAX_MB * 1024 * 1024; // 524,288 bytes (0.5 MB)
  const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp"];

  // Clean built-in SVG placeholder so items without a photo never show a broken image
  const DEFAULT_PRODUCT_IMAGE =
    "data:image/svg+xml;utf8," +
    encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" width="88" height="88" viewBox="0 0 88 88">
        <rect width="88" height="88" rx="12" fill="#162440"/>
        <path d="M24 34l20-10 20 10v24l-20 10-20-10V34z" fill="none" stroke="#60a5fa" stroke-width="3"/>
        <path d="M24 34l20 10 20-10M44 44v24" fill="none" stroke="#60a5fa" stroke-width="3"/>
      </svg>`
    );

  // Confirm active session (auth.js handles redirecting logged-out users)
  const { data: sessionData } = await client.auth.getSession();
  if (!sessionData.session) {
    return;
  }
  const currentUser = sessionData.session.user;

  // Grab HTML elements by their exact IDs from products.html
  const productForm = document.getElementById("productForm");
  const photoInput = document.getElementById("prodPhotoInput");
  const fileError = document.getElementById("prodFileError");
  const searchInput = document.getElementById("productSearch");
  const tableBody = document.getElementById("productTableBody");

  // Local array storing all fetched products (acts like a C++ std::vector<Product>)
  let allProducts = [];

  // -------------------------------------------------------
  // Helper Functions
  // -------------------------------------------------------

  // Prevents user text containing < or > from breaking the HTML table
  function escapeHtml(text) {
    return String(text ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  // Formats numbers as PKR with commas (e.g., "PKR 28,500")
  function formatPKR(amount) {
    const num = Number(amount) || 0;
    return "PKR " + num.toLocaleString("en-PK", { maximumFractionDigits: 2 });
  }

  // Validates a selected image file (returns true if valid, false if rejected)
  function validateImageFile(file) {
    fileError.textContent = "";

    // Photo is optional, so no file selected is valid
    if (!file) {
      return true;
    }

    // Check 1: Must be JPG, PNG, or WebP
    if (!ALLOWED_TYPES.includes(file.type)) {
      fileError.textContent =
        "Invalid file type. Please choose a JPG, PNG, or WebP image.";
      photoInput.value = ""; // Clear the rejected file
      return false;
    }

    // Check 2: Must not exceed 0.5 MB
    if (file.size > MAX_BYTES) {
      const actualMB = (file.size / (1024 * 1024)).toFixed(2);
      fileError.textContent =
        `Image too large (${actualMB} MB). Maximum allowed size is ${MAX_MB} MB.`;
      photoInput.value = ""; // Clear the rejected file
      return false;
    }

    return true;
  }

  // Uploads an image to Supabase Storage and returns its public URL
  async function uploadProductPhoto(file) {
    // Strip spaces/special characters and add a timestamp so every filename is unique
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
    const filePath = `${currentUser.id}/products/${Date.now()}-${safeName}`;

    const { error: uploadError } = await client.storage
      .from(BUCKET_NAME)
      .upload(filePath, file);

    if (uploadError) {
      throw new Error(uploadError.message);
    }

    // Retrieve the direct public URL for the uploaded image
    const { data: urlData } = client.storage
      .from(BUCKET_NAME)
      .getPublicUrl(filePath);

    return urlData.publicUrl;
  }

  // -------------------------------------------------------
  // 1. Live Photo Validation (runs immediately when user picks a file)
  // -------------------------------------------------------
  photoInput.addEventListener("change", () => {
    const file = photoInput.files[0];
    validateImageFile(file);
  });

  // -------------------------------------------------------
  // 2. Render Products into the HTML Table
  // -------------------------------------------------------
  function renderProducts(list) {
    // Clear existing rows before redrawing
    tableBody.innerHTML = "";

    if (list.length === 0) {
      tableBody.innerHTML = `
        <tr>
          <td colspan="7" class="table-empty">
            No products found. Add your first product above.
          </td>
        </tr>
      `;
      return;
    }

    // Standard C++-style loop over the product array
    for (let i = 0; i < list.length; i++) {
      const prod = list[i];
      const qty = Number(prod.stock_qty) || 0;
      const limit = Number(prod.low_stock_limit) || 0;
      const isLowStock = qty <= limit;
      const photoUrl = prod.image_url || DEFAULT_PRODUCT_IMAGE;

      // Choose red .badge-low or green .badge-ok
      const statusBadge = isLowStock
        ? `<span class="badge badge-low">Low Stock</span>`
        : `<span class="badge badge-ok">In Stock</span>`;

      const row = document.createElement("tr");
      row.innerHTML = `
        <td>
          <img
            src="${escapeHtml(photoUrl)}"
            alt="${escapeHtml(prod.name)}"
            class="thumb"
          />
        </td>
        <td>
          <span class="cell-primary">${escapeHtml(prod.name)}</span>
          <span class="cell-sub">SKU: ${escapeHtml(prod.sku)}</span>
        </td>
        <td>${escapeHtml(prod.category)}</td>
        <td>${formatPKR(prod.unit_price)}</td>
        <td>
          <div class="qty-controls">
            <button
              type="button"
              class="btn btn-secondary btn-sm qty-minus-btn"
              data-id="${prod.id}"
              aria-label="Decrease stock"
            >-</button>
            <span class="qty-value">${qty}</span>
            <button
              type="button"
              class="btn btn-secondary btn-sm qty-plus-btn"
              data-id="${prod.id}"
              aria-label="Increase stock"
            >+</button>
          </div>
        </td>
        <td>${statusBadge}</td>
        <td>
          <button
            type="button"
            class="btn btn-danger btn-sm delete-prod-btn"
            data-id="${prod.id}"
          >Delete</button>
        </td>
      `;

      tableBody.appendChild(row);
    }
  }

  // Filters allProducts in memory without making extra database calls
  function applySearchFilter() {
    const query = searchInput.value.trim().toLowerCase();

    if (query === "") {
      renderProducts(allProducts);
      return;
    }

    const filtered = [];
    for (let i = 0; i < allProducts.length; i++) {
      const item = allProducts[i];
      const nameMatch = item.name.toLowerCase().includes(query);
      const skuMatch = item.sku.toLowerCase().includes(query);

      if (nameMatch || skuMatch) {
        filtered.push(item);
      }
    }

    renderProducts(filtered);
  }

  // -------------------------------------------------------
  // 3. Fetch Products from Supabase
  // -------------------------------------------------------
  async function loadProducts() {
    tableBody.innerHTML = `
      <tr>
        <td colspan="7" class="table-empty">Loading inventory...</td>
      </tr>
    `;

    const { data, error } = await client
      .from("products")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) {
      tableBody.innerHTML = `
        <tr>
          <td colspan="7" class="table-empty">Error loading products: ${escapeHtml(error.message)}</td>
        </tr>
      `;
      return;
    }

    allProducts = data || [];
    applySearchFilter();
  }

  // -------------------------------------------------------
  // 4. Add New Product (Form Submit + Optional Photo Upload)
  // -------------------------------------------------------
  productForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    fileError.textContent = "";

    const selectedFile = photoInput.files[0];
    if (!validateImageFile(selectedFile)) {
      return; // Stop if the image failed validation
    }

    const submitBtn = productForm.querySelector('button[type="submit"]');
    submitBtn.disabled = true;
    submitBtn.textContent = "Saving...";

    try {
      // Upload photo if selected; otherwise fall back to the default placeholder
      let imageUrl = DEFAULT_PRODUCT_IMAGE;
      if (selectedFile) {
        imageUrl = await uploadProductPhoto(selectedFile);
      }

      // Build the product object (like populating a C++ struct)
      const newProduct = {
        user_id: currentUser.id,
        name: document.getElementById("prodName").value.trim(),
        sku: document.getElementById("prodSku").value.trim(),
        category: document.getElementById("prodCategory").value.trim(),
        unit_price: Number(document.getElementById("prodPrice").value),
        stock_qty: parseInt(document.getElementById("prodQty").value, 10),
        low_stock_limit: parseInt(document.getElementById("prodLowLimit").value, 10),
        image_url: imageUrl
      };

      const { error: insertError } = await client
        .from("products")
        .insert(newProduct);

      if (insertError) {
        throw new Error(insertError.message);
      }

      productForm.reset();
      document.getElementById("prodLowLimit").value = "5";
      await loadProducts();
    } catch (err) {
      fileError.textContent = "Could not save product: " + err.message;
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = "Save Product";
    }
  });

  // -------------------------------------------------------
  // 5. Handle +, -, and Delete Button Clicks in the Table
  // -------------------------------------------------------
  // Instead of attaching 100 listeners to 100 buttons, we listen once on <tbody>
  // and check which button was clicked.
  tableBody.addEventListener("click", async (event) => {
    const clickedBtn = event.target.closest("button");
    if (!clickedBtn) return;

    const productId = clickedBtn.dataset.id;

    // Find the matching product in our local array
    const product = allProducts.find((item) => item.id === productId);
    if (!product) return;

    // Case A: Increase or Decrease stock
    if (
      clickedBtn.classList.contains("qty-plus-btn") ||
      clickedBtn.classList.contains("qty-minus-btn")
    ) {
      const change = clickedBtn.classList.contains("qty-plus-btn") ? 1 : -1;
      const updatedQty = Math.max(0, Number(product.stock_qty) + change); // Never go below 0

      if (updatedQty === Number(product.stock_qty)) return;

      clickedBtn.disabled = true;

      const { error } = await client
        .from("products")
        .update({ stock_qty: updatedQty })
        .eq("id", productId);

      if (error) {
        alert("Failed to update stock: " + error.message);
        clickedBtn.disabled = false;
        return;
      }

      // Update local array and redraw immediately
      product.stock_qty = updatedQty;
      applySearchFilter();
      return;
    }

    // Case B: Delete product
    if (clickedBtn.classList.contains("delete-prod-btn")) {
      const confirmed = confirm(`Delete "${product.name}" from inventory?`);
      if (!confirmed) return;

      clickedBtn.disabled = true;
      clickedBtn.textContent = "...";

      const { error } = await client
        .from("products")
        .delete()
        .eq("id", productId);

      if (error) {
        alert("Failed to delete product: " + error.message);
        clickedBtn.disabled = false;
        clickedBtn.textContent = "Delete";
        return;
      }

      await loadProducts();
    }
  });

  // -------------------------------------------------------
  // 6. Wire Live Search Input & Run Initial Fetch
  // -------------------------------------------------------
  searchInput.addEventListener("input", applySearchFilter);

  await loadProducts();
});
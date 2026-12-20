// =========================================================
// TitanShelf — Products & Live Inventory Logic
// =========================================================

document.addEventListener("DOMContentLoaded", async () => {
  const client = window.supabaseClient;
  if (!client) return;

  // Settings
  const BUCKET_NAME = "titanshelf-media";
  const MAX_MB = 0.5;
  const MAX_BYTES = MAX_MB * 1024 * 1024;
  const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp"];

  // Fallback icon shown when a product has no uploaded photo
  const DEFAULT_PRODUCT_IMAGE =
    "data:image/svg+xml;utf8," +
    encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" width="88" height="88" viewBox="0 0 88 88"><rect width="88" height="88" rx="12" fill="#162440"/><path d="M24 34l20-10 20 10v24l-20 10-20-10V34z" fill="none" stroke="#60a5fa" stroke-width="3"/><path d="M24 34l20 10 20-10M44 44v24" fill="none" stroke="#60a5fa" stroke-width="3"/></svg>'
    );

  // Confirm active session (auth.js handles redirecting logged-out users)
  const { data: sessionData } = await client.auth.getSession();
  if (!sessionData.session) return;
  const currentUser = sessionData.session.user;

  // HTML elements
  const productForm = document.getElementById("productForm");
  const photoInput = document.getElementById("prodPhotoInput");
  const fileError = document.getElementById("prodFileError");
  const searchInput = document.getElementById("productSearch");
  const tableBody = document.getElementById("productTableBody");

  let allProducts = [];

  // -------------------------------------------------------
  // Helper Functions
  // -------------------------------------------------------

  // Escapes special HTML characters so user text stays safe in the table
  function escapeHtml(text) {
    const div = document.createElement("div");
    div.textContent = text ?? "";
    return div.innerHTML;
  }

  function formatPKR(amount) {
    const num = Number(amount) || 0;
    return "PKR " + num.toLocaleString("en-PK", { maximumFractionDigits: 2 });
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

  function findProductById(id) {
    return allProducts.find((item) => String(item.id) === String(id));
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

  async function uploadProductPhoto(file) {
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
    const filePath = `${currentUser.id}/products/${Date.now()}-${safeName}`;

    const { error } = await client.storage.from(BUCKET_NAME).upload(filePath, file);
    if (error) throw new Error(error.message);

    const { data } = client.storage.from(BUCKET_NAME).getPublicUrl(filePath);
    return data.publicUrl;
  }

  // -------------------------------------------------------
  // Render & Search
  // -------------------------------------------------------
  function renderProducts(list, isSearching = false) {
    tableBody.innerHTML = "";

    if (list.length === 0) {
      const emptyMsg = isSearching
        ? "No matching products found."
        : "No products found. Add your first product above.";
      tableBody.innerHTML = `<tr><td colspan="7" class="table-empty">${emptyMsg}</td></tr>`;
      return;
    }

    for (let i = 0; i < list.length; i++) {
      const prod = list[i];
      const qty = Number(prod.stock_qty) || 0;
      const limit = Number(prod.low_stock_limit) || 0;
      const photoUrl = prod.image_url || DEFAULT_PRODUCT_IMAGE;

      const statusBadge =
        qty <= limit
          ? '<span class="badge badge-low">Low Stock</span>'
          : '<span class="badge badge-ok">In Stock</span>';

      const row = document.createElement("tr");
      row.innerHTML = `
        <td>
          <img src="${escapeHtml(photoUrl)}" alt="${escapeHtml(prod.name)}" class="thumb" />
        </td>
        <td>
          <span class="cell-primary">${escapeHtml(prod.name)}</span>
          <span class="cell-sub">SKU: ${escapeHtml(prod.sku)}</span>
        </td>
        <td>${escapeHtml(prod.category)}</td>
        <td>${formatPKR(prod.unit_price)}</td>
        <td>
          <div class="qty-controls">
            <button type="button" class="btn btn-secondary btn-sm qty-minus-btn" data-id="${prod.id}">-</button>
            <span class="qty-value">${qty}</span>
            <button type="button" class="btn btn-secondary btn-sm qty-plus-btn" data-id="${prod.id}">+</button>
          </div>
        </td>
        <td>${statusBadge}</td>
        <td>
          <button type="button" class="btn btn-danger btn-sm delete-prod-btn" data-id="${prod.id}">Delete</button>
        </td>
      `;
      tableBody.appendChild(row);
    }
  }

  function applySearchFilter() {
    const query = searchInput.value.trim().toLowerCase();
    if (query === "") {
      renderProducts(allProducts, false);
      return;
    }

    const filtered = [];
    for (let i = 0; i < allProducts.length; i++) {
      const item = allProducts[i];
      const name = (item.name || "").toLowerCase();
      const sku = (item.sku || "").toLowerCase();

      if (name.includes(query) || sku.includes(query)) {
        filtered.push(item);
      }
    }

    renderProducts(filtered, true);
  }

  // -------------------------------------------------------
  // Database Actions (Load, Add, Update Stock, Delete)
  // -------------------------------------------------------
  async function loadProducts() {
    tableBody.innerHTML = '<tr><td colspan="7" class="table-empty">Loading inventory...</td></tr>';

    const { data, error } = await client
      .from("products")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) {
      tableBody.innerHTML = `<tr><td colspan="7" class="table-empty">Error loading products: ${escapeHtml(error.message)}</td></tr>`;
      return;
    }

    allProducts = data || [];
    applySearchFilter();
  }

  async function changeStock(productId, change, btn) {
    const product = findProductById(productId);
    if (!product) return;

    const currentQty = Number(product.stock_qty) || 0;
    const updatedQty = Math.max(0, currentQty + change);
    if (updatedQty === currentQty) return;

    btn.disabled = true;

    const { error } = await client
      .from("products")
      .update({ stock_qty: updatedQty })
      .eq("id", productId);

    if (error) {
      showToast("Failed to update stock: " + error.message, true);
      btn.disabled = false;
      return;
    }

    product.stock_qty = updatedQty;
    applySearchFilter();
    showToast(`Stock updated for ${product.name}.`);
  }

  async function deleteProduct(productId, btn) {
    const product = findProductById(productId);
    if (!product) return;

    if (!confirm(`Delete "${product.name}" from inventory?`)) return;

    btn.disabled = true;
    btn.textContent = "...";

    const { error } = await client.from("products").delete().eq("id", productId);

    if (error) {
      showToast("Failed to delete product: " + error.message, true);
      btn.disabled = false;
      btn.textContent = "Delete";
      return;
    }

    showToast("Product deleted.");
    await loadProducts();
  }

  // -------------------------------------------------------
  // Event Listeners
  // -------------------------------------------------------
  photoInput.addEventListener("change", () => {
    validateImageFile(photoInput.files[0]);
  });

  searchInput.addEventListener("input", applySearchFilter);

  productForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    fileError.textContent = "";

    const name = document.getElementById("prodName").value.trim();
    const sku = document.getElementById("prodSku").value.trim();
    const category = document.getElementById("prodCategory").value.trim();
    const unitPrice = Number(document.getElementById("prodPrice").value);
    const stockQty = parseInt(document.getElementById("prodQty").value, 10);
    const lowStockLimit = parseInt(document.getElementById("prodLowLimit").value, 10);

    if (!name || !sku || !category) {
      fileError.textContent = "Please enter valid product name, SKU, and category.";
      return;
    }

    if (isNaN(unitPrice) || unitPrice < 0 || isNaN(stockQty) || stockQty < 0 || isNaN(lowStockLimit) || lowStockLimit < 0) {
      fileError.textContent = "Price and stock numbers must be 0 or greater.";
      return;
    }

    const selectedFile = photoInput.files[0];
    if (!validateImageFile(selectedFile)) return;

    const submitBtn = productForm.querySelector('button[type="submit"]');
    submitBtn.disabled = true;
    submitBtn.textContent = "Saving...";

    try {
      let imageUrl = null;
      if (selectedFile) {
        imageUrl = await uploadProductPhoto(selectedFile);
      }

      const newProduct = {
        user_id: currentUser.id,
        name: name,
        sku: sku,
        category: category,
        unit_price: unitPrice,
        stock_qty: stockQty,
        low_stock_limit: lowStockLimit,
        image_url: imageUrl
      };

      const { error } = await client.from("products").insert(newProduct);
      if (error) throw new Error(error.message);

      productForm.reset();
      document.getElementById("prodLowLimit").value = "5";
      showToast("Product added to inventory!");
      await loadProducts();
    } catch (err) {
      fileError.textContent = "Could not save product: " + err.message;
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = "Save Product";
    }
  });

  tableBody.addEventListener("click", (event) => {
    const btn = event.target.closest("button");
    if (!btn) return;

    const productId = btn.dataset.id;
    if (btn.classList.contains("qty-plus-btn")) {
      changeStock(productId, 1, btn);
    } else if (btn.classList.contains("qty-minus-btn")) {
      changeStock(productId, -1, btn);
    } else if (btn.classList.contains("delete-prod-btn")) {
      deleteProduct(productId, btn);
    }
  });

  await loadProducts();
});

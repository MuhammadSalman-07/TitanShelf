// =========================================================
// TitanShelf — Executive Dashboard KPI Calculations
// =========================================================

document.addEventListener("DOMContentLoaded", async () => {
  const client = window.supabaseClient;
  if (!client) return;

  // Confirm there is an active user before fetching data
  // (auth.js handles redirecting logged-out users to index.html)
  const { data: sessionData } = await client.auth.getSession();
  if (!sessionData.session) return;

  const totalProductsEl = document.getElementById("totalProducts");
  const totalStaffEl = document.getElementById("totalStaff");
  const lowStockCountEl = document.getElementById("lowStockCount");
  const totalStockValueEl = document.getElementById("totalStockValue");
  const errorBanner = document.getElementById("dashboardError");

  // Helper to show a Bootstrap alert if Supabase fails to load data
  function showError(message) {
    if (!errorBanner) return;
    errorBanner.textContent = message;
    errorBanner.classList.remove("d-none");
  }

  // Fetch products and staff belonging to this workspace
  const { data: products, error: prodError } = await client
    .from("products")
    .select("unit_price, stock_qty, low_stock_limit");

  const { data: staff, error: staffError } = await client
    .from("staff")
    .select("id");

  if (prodError || staffError) {
    const errMsg = (prodError && prodError.message) || (staffError && staffError.message);
    console.error("Dashboard load error:", errMsg);
    showError("Could not load dashboard data: " + errMsg);
    return;
  }

  const productList = products || [];
  const staffList = staff || [];

  // Calculate total stock value and count low-stock items
  let lowStockCount = 0;
  let totalValuation = 0;

  for (let i = 0; i < productList.length; i++) {
    const item = productList[i];
    const price = Number(item.unit_price) || 0;
    const qty = Number(item.stock_qty) || 0;
    const limit = Number(item.low_stock_limit) || 0;

    totalValuation += price * qty;
    if (qty <= limit) {
      lowStockCount++;
    }
  }

  // Update the 4 KPI cards on the page
  if (totalProductsEl) totalProductsEl.textContent = productList.length;
  if (totalStaffEl) totalStaffEl.textContent = staffList.length;
  if (lowStockCountEl) lowStockCountEl.textContent = lowStockCount;
  if (totalStockValueEl) {
    totalStockValueEl.textContent =
      "PKR " + totalValuation.toLocaleString("en-PK", { maximumFractionDigits: 2 });
  }
});

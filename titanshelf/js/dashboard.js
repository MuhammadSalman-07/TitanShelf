// =========================================================
// TitanShelf — Executive Dashboard KPI Calculations
// =========================================================

document.addEventListener("DOMContentLoaded", async () => {
  const client = window.supabaseClient;

  // Confirm there is an active user before fetching data
  // (auth.js handles redirecting logged-out users to index.html)
  const { data: sessionData } = await client.auth.getSession();
  if (!sessionData.session) {
    return;
  }

  // Grab the four KPI display elements from dashboard.html
  const totalProductsEl = document.getElementById("totalProducts");
  const totalStaffEl = document.getElementById("totalStaff");
  const lowStockCountEl = document.getElementById("lowStockCount");
  const totalStockValueEl = document.getElementById("totalStockValue");

  // Fetch all products belonging to this CEO (RLS filters by user_id automatically)
  const { data: products, error: prodError } = await client
    .from("products")
    .select("unit_price, stock_qty, low_stock_limit");

  if (prodError) {
    console.error("Error loading products:", prodError.message);
  }

  // Fetch all staff rows belonging to this CEO
  const { data: staff, error: staffError } = await client
    .from("staff")
    .select("id");

  if (staffError) {
    console.error("Error loading staff:", staffError.message);
  }

  // Fallback to empty arrays [] if a query returns null (like an empty std::vector)
  const productList = products || [];
  const staffList = staff || [];

  // Standard C++-style loop to compute low-stock count and total valuation
  let lowStockCount = 0;
  let totalValuation = 0;

  for (let i = 0; i < productList.length; i++) {
    const item = productList[i];
    const price = Number(item.unit_price) || 0;
    const qty = Number(item.stock_qty) || 0;
    const limit = Number(item.low_stock_limit) || 0;

    // Multiply unit price by quantity and add to running total
    totalValuation += price * qty;

    // Count items at or below their low-stock threshold
    if (qty <= limit) {
      lowStockCount++;
    }
  }

  // Format total valuation in PKR with commas (e.g., "PKR 425,000")
  const formattedValuation =
    "PKR " +
    totalValuation.toLocaleString("en-PK", {
      maximumFractionDigits: 2
    });

  // Write calculated numbers onto the dashboard KPI cards
  if (totalProductsEl) totalProductsEl.textContent = productList.length;
  if (totalStaffEl) totalStaffEl.textContent = staffList.length;
  if (lowStockCountEl) lowStockCountEl.textContent = lowStockCount;
  if (totalStockValueEl) totalStockValueEl.textContent = formattedValuation;
});
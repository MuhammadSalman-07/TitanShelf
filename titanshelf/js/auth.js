// =========================================================
// TitanShelf — Authentication & Route Protection
// =========================================================

// DOMContentLoaded waits until all HTML tags exist on the page,
// acting like int main() for each webpage.
document.addEventListener("DOMContentLoaded", async () => {
  const client = window.supabaseClient;

  // Grab forms if we are on index.html (these return null on other pages)
  const loginForm = document.getElementById("loginForm");
  const signupForm = document.getElementById("signupForm");
  const authError = document.getElementById("authError");

  // Helper function to display or clear errors on index.html
  function showAuthError(message) {
    if (authError) {
      authError.textContent = message;
    }
  }

  // -------------------------------------------------------
  // CASE A: WE ARE ON index.html (Login / Sign-Up Page)
  // -------------------------------------------------------
  if (loginForm && signupForm) {
    // If the CEO is already logged in, send them straight to the dashboard
    const { data: sessionData } = await client.auth.getSession();
    if (sessionData.session) {
      window.location.href = "dashboard.html";
      return;
    }

    // 1. Handle Company Sign-Up
    signupForm.addEventListener("submit", async (event) => {
      // Stop the browser from refreshing the page on form submit
      event.preventDefault();
      showAuthError("");

      // Reading input.value is the web equivalent of C++ cin >> variable
      const companyName = document.getElementById("signupCompany").value.trim();
      const industry = document.getElementById("signupIndustry").value.trim();
      const email = document.getElementById("signupEmail").value.trim();
      const password = document.getElementById("signupPassword").value;

      const submitBtn = signupForm.querySelector('button[type="submit"]');
      submitBtn.disabled = true;
      submitBtn.textContent = "Creating Workspace...";

      // Step 1: Create login credentials in Supabase Auth.
      // "await" pauses this function until the cloud server replies.
      const { data, error } = await client.auth.signUp({
        email: email,
        password: password
      });

      if (error) {
        showAuthError(error.message);
        submitBtn.disabled = false;
        submitBtn.textContent = "Create Company Account";
        return;
      }

      // Guard check: if "Confirm email" is still ON in Supabase, there is no
      // active session yet, so inserting into "companies" would be blocked by RLS.
      if (!data.session) {
        showAuthError(
          "Account created, but email confirmation is enabled in Supabase. Turn OFF 'Confirm email' under Authentication > Providers > Email, or confirm your inbox before logging in."
        );
        submitBtn.disabled = false;
        submitBtn.textContent = "Create Company Account";
        return;
      }

      // Step 2: Save the company profile linked to this CEO's user_id.
      // The { key: value } block is a JS Object (similar to a C++ struct).
      const { error: companyError } = await client.from("companies").insert({
        user_id: data.user.id,
        company_name: companyName,
        industry: industry
      });

      if (companyError) {
        showAuthError("Account created, but failed to save company: " + companyError.message);
        submitBtn.disabled = false;
        submitBtn.textContent = "Create Company Account";
        return;
      }

      // Redirect to the Executive Dashboard
      window.location.href = "dashboard.html";
    });

    // 2. Handle Login
    loginForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      showAuthError("");

      const email = document.getElementById("loginEmail").value.trim();
      const password = document.getElementById("loginPassword").value;

      const submitBtn = loginForm.querySelector('button[type="submit"]');
      submitBtn.disabled = true;
      submitBtn.textContent = "Signing In...";

      const { error } = await client.auth.signInWithPassword({
        email: email,
        password: password
      });

      if (error) {
        showAuthError(error.message);
        submitBtn.disabled = false;
        submitBtn.textContent = "Sign In to Workspace";
        return;
      }

      window.location.href = "dashboard.html";
    });

    return; // Stop here so protected-page code below does not run on index.html
  }

  // -------------------------------------------------------
  // CASE B: WE ARE ON A PROTECTED PAGE
  // (dashboard.html, products.html, or staff.html)
  // -------------------------------------------------------
  const { data: sessionData, error: sessionError } = await client.auth.getSession();

  // Kick logged-out visitors back to the login screen
  if (sessionError || !sessionData.session) {
    window.location.href = "index.html";
    return;
  }

  const currentUser = sessionData.session.user;

  // Fetch the logged-in CEO's company name and display it in the top header
  const companyDisplay = document.getElementById("companyNameDisplay");
  if (companyDisplay) {
    const { data: company, error: companyError } = await client
      .from("companies")
      .select("company_name")
      .eq("user_id", currentUser.id)
      .maybeSingle();

    if (!companyError && company) {
      // Setting textContent is the web equivalent of C++ cout << company_name
      companyDisplay.textContent = company.company_name;
    } else {
      companyDisplay.textContent = currentUser.email;
    }
  }

  // Wire up the sidebar Logout button
  const logoutBtn = document.getElementById("logoutBtn");
  if (logoutBtn) {
    logoutBtn.addEventListener("click", async () => {
      logoutBtn.disabled = true;
      logoutBtn.textContent = "Logging out...";
      await client.auth.signOut();
      window.location.href = "index.html";
    });
  }
});
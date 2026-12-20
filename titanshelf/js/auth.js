// =========================================================
// TitanShelf — Authentication & Page Protection
// =========================================================

document.addEventListener("DOMContentLoaded", async () => {
  const client = window.supabaseClient;
  const authMessageBox = document.getElementById("authError");
  const loginForm = document.getElementById("loginForm");
  const signupForm = document.getElementById("signupForm");

  // Helper to show a Bootstrap alert box (red for errors, green for success)
  function showAuthMessage(message, isSuccess = false) {
    if (!authMessageBox) return;
    authMessageBox.textContent = message;
    authMessageBox.classList.remove("d-none", "alert-danger", "alert-success");
    authMessageBox.classList.add(isSuccess ? "alert-success" : "alert-danger");
  }

  function hideAuthMessage() {
    if (!authMessageBox) return;
    authMessageBox.textContent = "";
    authMessageBox.classList.add("d-none");
  }

  if (!client) {
    showAuthMessage("Could not connect to Supabase. Please check your internet and refresh.");
    return;
  }

  // Check if a user is currently logged in
  const { data: sessionData } = await client.auth.getSession();
  const session = sessionData.session;

  // -------------------------------------------------------
  // Case 1: We are on index.html (Login / Sign Up page)
  // -------------------------------------------------------
  if (loginForm && signupForm) {
    // If already logged in, go straight to the dashboard
    if (session) {
      window.location.href = "dashboard.html";
      return;
    }

    // Bootstrap connection: clear error alerts when switching between tabs
    const tabButtons = document.querySelectorAll('#authTab button[data-bs-toggle="pill"]');
    for (let i = 0; i < tabButtons.length; i++) {
      tabButtons[i].addEventListener("shown.bs.tab", () => {
        if (authMessageBox && authMessageBox.classList.contains("alert-danger")) {
          hideAuthMessage();
        }
      });
    }

    // Handle Sign In form
    loginForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      hideAuthMessage();

      const email = document.getElementById("loginEmail").value.trim();
      const password = document.getElementById("loginPassword").value;
      const submitBtn = loginForm.querySelector('button[type="submit"]');

      submitBtn.disabled = true;
      submitBtn.textContent = "Signing in...";

      const { error } = await client.auth.signInWithPassword({ email, password });

      if (error) {
        showAuthMessage(error.message);
        submitBtn.disabled = false;
        submitBtn.textContent = "Sign In to Workspace";
        return;
      }

      window.location.href = "dashboard.html";
    });

    // Handle Create Workspace (Sign Up) form
    signupForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      hideAuthMessage();

      const companyName = document.getElementById("signupCompany").value.trim();
      const industry = document.getElementById("signupIndustry").value.trim();
      const email = document.getElementById("signupEmail").value.trim();
      const password = document.getElementById("signupPassword").value;

      if (!companyName || !industry || !email) {
        showAuthMessage("Please fill in all fields.");
        return;
      }

      const submitBtn = signupForm.querySelector('button[type="submit"]');
      submitBtn.disabled = true;
      submitBtn.textContent = "Creating account...";

      const { data, error } = await client.auth.signUp({
        email,
        password,
        options: {
          data: {
            company_name: companyName,
            industry: industry
          }
        }
      });

      if (error) {
        showAuthMessage(error.message);
        submitBtn.disabled = false;
        submitBtn.textContent = "Create Company Account";
        return;
      }

      // If Supabase immediately returns a session, log the user in right away
      if (data.session) {
        window.location.href = "dashboard.html";
        return;
      }

      // Otherwise, email confirmation is enabled: switch to Sign In tab using Bootstrap Tab API
      signupForm.reset();
      submitBtn.disabled = false;
      submitBtn.textContent = "Create Company Account";

      const loginTabBtn = document.getElementById("login-tab");
      if (loginTabBtn && window.bootstrap) {
        window.bootstrap.Tab.getOrCreateInstance(loginTabBtn).show();
      }
      showAuthMessage("Workspace created! Check your email to confirm, then sign in.", true);
    });

    return;
  }

  // -------------------------------------------------------
  // Case 2: Protected pages (dashboard.html, products.html, staff.html)
  // -------------------------------------------------------
  if (!session) {
    window.location.href = "index.html";
    return;
  }

  // Show the company name in the top bar
  const companyNameEl = document.getElementById("companyNameDisplay");
  if (companyNameEl) {
    const companyName = session.user.user_metadata && session.user.user_metadata.company_name;
    companyNameEl.textContent = companyName || session.user.email || "My Workspace";
  }

  // Wire the Logout button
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

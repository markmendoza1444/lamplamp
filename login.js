document.addEventListener('DOMContentLoaded', () => {
    const loginForm = document.getElementById('loginForm');
    const signupForm = document.getElementById('signupForm');
    
    const showSignupBtn = document.getElementById('showSignup');
    const showLoginBtn = document.getElementById('showLogin');
    const lanInfo = document.getElementById('lanInfo');
    
    const formLogin = document.getElementById('formLogin');
    const formSignup = document.getElementById('formSignup');

    const togglePassword = document.getElementById('togglePassword');
    const loginPassword = document.getElementById('loginPassword');
    const autoLogin = document.getElementById('autoLogin');

    // Auto-login Check
    const storedUser = localStorage.getItem('currentUser') || sessionStorage.getItem('currentUser');
    if (storedUser) {
        window.location.href = 'index.html';
    }

    // Toggle Password Visibility
    if (togglePassword && loginPassword) {
        togglePassword.addEventListener('click', () => {
            const type = loginPassword.getAttribute('type') === 'password' ? 'text' : 'password';
            loginPassword.setAttribute('type', type);
            togglePassword.textContent = type === 'password' ? 'SHOW' : 'HIDE';
        });
    }

    // Error Modal Logic
    const errorModal = document.getElementById('errorModal');
    const errorOkBtn = document.getElementById('errorOkBtn');
    const errorMessageEl = document.getElementById('errorMessage');

    // LAN Info
    if (lanInfo) {
        fetch('/api/lan-info')
            .then(r => r.json())
            .then(d => {
                if (d && d.status === 'success' && Array.isArray(d.addresses) && d.addresses.length) {
                    lanInfo.textContent = `ESP connect URL: http://${d.addresses[0]}:8080`;
                } else {
                    lanInfo.textContent = '';
                }
            })
            .catch(() => {
                lanInfo.textContent = '';
            });
    }

    // Success Modal Logic
    const successModal = document.getElementById('successModal');
    const successOkBtn = document.getElementById('successOkBtn');
    const successMessageEl = document.getElementById('successMessage');

    function showError(message, title = "Access Denied") {
        if (errorModal) {
            if (errorMessageEl) errorMessageEl.textContent = message;
            const titleEl = errorModal.querySelector('h2');
            if (titleEl) titleEl.textContent = title;
            errorModal.classList.remove('hidden');
        } else {
            alert(message);
        }
    }

    function showSuccess(message, callback) {
        if (successModal) {
            if (successMessageEl) successMessageEl.textContent = message;
            successModal.classList.remove('hidden');
            if (successOkBtn) {
                // Remove old listeners to prevent multiple clicks
                const newBtn = successOkBtn.cloneNode(true);
                successOkBtn.parentNode.replaceChild(newBtn, successOkBtn);
                newBtn.addEventListener('click', () => {
                    successModal.classList.add('hidden');
                    if (callback) callback();
                });
            }
        } else {
            alert(message);
            if (callback) callback();
        }
    }

    if (errorOkBtn) {
        errorOkBtn.addEventListener('click', () => {
            if (errorModal) errorModal.classList.add('hidden');
        });
    }
    
    // Close modal when clicking outside
    window.addEventListener('click', (event) => {
        if (errorModal && event.target == errorModal) {
            errorModal.classList.add('hidden');
        }
        if (successModal && event.target == successModal) {
            // Optional: Prevent closing success modal by clicking outside to force clicking OK?
            // For now let's allow it but we need to handle the redirect if they click outside?
            // Better to NOT allow closing by background click for success to ensure they see it,
            // OR make background click also redirect.
            // Let's stick to button click for explicit action.
        }
    });

    // Toggle Views
    showSignupBtn.addEventListener('click', (e) => {
        e.preventDefault();
        loginForm.classList.add('hidden');
        signupForm.classList.remove('hidden');
    });

    showLoginBtn.addEventListener('click', (e) => {
        e.preventDefault();
        signupForm.classList.add('hidden');
        loginForm.classList.remove('hidden');
    });

    // Handle Login
    formLogin.addEventListener('submit', async (e) => {
        e.preventDefault();
        const email = document.getElementById('loginEmail').value;
        const password = document.getElementById('loginPassword').value;

        try {
            const response = await fetch('/api/login', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ email, password })
            });
            
            const data = await response.json();
            
            if (data.status === 'success') {
                showSuccess('Log In Successful', () => {
                    // Handle Auto-login Logic
                    if (autoLogin.checked) {
                        localStorage.setItem('currentUser', JSON.stringify(data.user));
                        sessionStorage.removeItem('currentUser'); // Clean up session if moving to local
                    } else {
                        sessionStorage.setItem('currentUser', JSON.stringify(data.user));
                        localStorage.removeItem('currentUser'); // Clean up local if switching to session only
                    }

                    window.location.href = 'index.html';
                });
            } else {
                showError('Incorrect email or password');
            }
        } catch (error) {
            console.error('Error:', error);
            showError('SYSTEM ERROR: UNABLE TO CONNECT TO SERVER.', 'System Error');
        }
    });

    // Handle Signup
    formSignup.addEventListener('submit', async (e) => {
        e.preventDefault();
        const name = document.getElementById('signupName').value;
        const email = document.getElementById('signupEmail').value;
        const password = document.getElementById('signupPassword').value;

        try {
            const response = await fetch('/api/register', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ username: name, email, password })
            });

            const data = await response.json();

            if (data.status === 'success') {
                showSuccess('Successfully Created', () => {
                    signupForm.classList.add('hidden');
                    loginForm.classList.remove('hidden');
                    document.getElementById('loginEmail').value = email;
                });
            } else {
                showError('REGISTRATION FAILED: ' + data.message, 'Registration Failed');
            }
        } catch (error) {
            console.error('Error:', error);
            alert('SYSTEM ERROR: UNABLE TO CONNECT TO SERVER.');
        }
    });
});

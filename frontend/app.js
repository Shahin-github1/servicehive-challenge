// --- GLOBAL STATE & API ---
const API_URL = 'http://127.0.0.1:5000';
let state = {
    token: localStorage.getItem('token'),
    user: JSON.parse(localStorage.getItem('user')),
    mySwappableSlots: [],
    modalData: {
        theirSlotId: null,
        mySlotId: null
    }
};

// --- NEW SOCKET.IO INITIALIZATION ---
// autoConnect: false means we'll connect manually when user is logged in
const socket = io(API_URL, { autoConnect: false });

// --- UTILITY & API FUNCTIONS ---

async function apiFetch(endpoint, method, body) {
    // ... (Your existing apiFetch function is unchanged) ...
    // (Copy it from your previous app.js)
    console.log(`[apiFetch] Called ${endpoint}. Token is: ${state.token}`);
    const headers = { 'Content-Type': 'application/json' };
    if (state.token) {
        headers['Authorization'] = `Bearer ${state.token}`;
    }
    const options = { method, headers };
    if (body) {
        options.body = JSON.stringify(body);
    }
    try {
        const response = await fetch(API_URL + endpoint, options);
        const data = await response.json();
        if (!response.ok) {
            throw new Error(data.msg || 'An error occurred');
        }
        return data;
    } catch (err) {
        console.error(`API Fetch Error (${method} ${endpoint}):`, err);
        throw err;
    }
}

function formatDate(dateString) {
    // ... (Your existing formatDate function is unchanged) ...
    // (Copy it from your previous app.js)
    return new Date(dateString).toLocaleString('en-US', {
        dateStyle: 'medium', timeStyle: 'short'
    });
}

// --- NEW TOAST NOTIFICATION FUNCTION ---
/**
 * Displays a pop-up notification
 * @param {string} message - The text to display
 */
function showToast(message) {
    const container = document.getElementById('toast-container');
    const toast = document.createElement('div');
    toast.className = 'toast-message';
    toast.textContent = message;
    container.appendChild(toast);
    
    // Animate out after 3 seconds
    setTimeout(() => {
        toast.classList.add('fading-out');
        // Remove from DOM after fade out
        setTimeout(() => toast.remove(), 500);
    }, 3000);
}


// --- CORE APP LOGIC ---

async function handleLogin(e) {
    // ... (Your existing handleLogin function is unchanged) ...
    // (Copy it from your previous app.js)
    e.preventDefault();
    const form = e.target;
    const formData = new FormData(form);
    const data = Object.fromEntries(formData.entries());
    const errorEl = document.getElementById('login-error');
    try {
        const res = await apiFetch('/auth/login', 'POST', data);
        console.log('[handleLogin] Login successful. Received token:', res.access_token);
        state.token = res.access_token;
        state.user = res.user;
        localStorage.setItem('token', state.token);
        localStorage.setItem('user', JSON.stringify(state.user));
        form.reset();
        errorEl.style.display = 'none';
        window.location.hash = 'page-dashboard';
        updateUI();
    } catch (err) {
        errorEl.textContent = err.message || 'Login failed';
        errorEl.style.display = 'block';
    }
}

async function handleSignup(e) {
    // ... (Your existing handleSignup function is unchanged) ...
    // (Copy it from your previous app.js)
    e.preventDefault();
    const form = e.target;
    const formData = new FormData(form);
    const data = Object.fromEntries(formData.entries());
    const errorEl = document.getElementById('signup-error');
    try {
        await apiFetch('/auth/register', 'POST', data);
        form.reset();
        errorEl.style.display = 'none';
        window.location.hash = 'page-login';
    } catch (err) {
        errorEl.textContent = err.message || 'Signup failed';
        errorEl.style.display = 'block';
    }
}

function handleLogout() {
    state.token = null;
    state.user = null;
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    
    window.location.hash = 'page-login';
    updateUI(); // This will trigger the socket.disconnect()
}

// ... (All your other functions: handleCreateEvent, handleEventStatusChange,
// openSwapModal, handleSubmitSwap, closeSwapModal, handleSwapResponse,
// loadDashboard, loadMarketplace, loadRequests) are UNCHANGED.
// Copy them all from your previous app.js ...
async function handleCreateEvent(e) {
    e.preventDefault();
    const form = e.target;
    const formData = new FormData(form);
    const data = Object.fromEntries(formData.entries());
    try {
        await apiFetch('/api/events', 'POST', {
         title: data.title, startTime: data.startTime, endTime: data.endTime,
        }); 
        form.reset();
        loadDashboard();
    } catch (err) {
        console.error('Failed to create event:', err);
        alert('Failed to create event: ' + err.message);
    }
}
async function handleEventStatusChange(eventId, newStatus) {
    try {
        await apiFetch(`/api/events/${eventId}`, 'PUT', { status: newStatus });
        loadDashboard();
    } catch (err) {
        console.error('Failed to update status:', err);
        alert('Failed to update status: ' + err.message);
    }
}
async function openSwapModal(theirSlotId, theirSlotDetails) {
    state.modalData.theirSlotId = theirSlotId;
    state.modalData.mySlotId = null; 
    document.getElementById('modal-their-slot-details').textContent = theirSlotDetails;
    const mySlotsList = document.getElementById('modal-my-slots-list');
    const modalError = document.getElementById('modal-swap-error');
    mySlotsList.innerHTML = 'Loading your slots...';
    modalError.style.display = 'none';
    try {
        const myEvents = await apiFetch('/api/my-events', 'GET');
        state.mySwappableSlots = myEvents.filter(e => e.status === 'SWAPPABLE');
        if (state.mySwappableSlots.length === 0) {
            mySlotsList.innerHTML = '<p>You have no swappable slots to offer.</p>';
        } else {
            mySlotsList.innerHTML = state.mySwappableSlots.map(slot => `
                <div class="my-slot-to-offer" data-slot-id="${slot.id}">
                    <strong>${slot.title}</strong> (${formatDate(slot.startTime)})
                </div>
            `).join('');
        }
    } catch (err) {
        mySlotsList.innerHTML = `<p class="error-message" style="display:block;">${err.message}</p>`;
    }
    document.getElementById('modal-swap').style.display = 'flex';
}
async function handleSubmitSwap() {
    const { mySlotId, theirSlotId } = state.modalData;
    const modalError = document.getElementById('modal-swap-error');
    if (!mySlotId) {
        modalError.textContent = 'Please select one of your slots to offer.';
        modalError.style.display = 'block';
        return;
    }
    modalError.style.display = 'none';
    try {
        await apiFetch('/api/swap-request', 'POST', {
            mySlotId: mySlotId, theirSlotId: theirSlotId
        });
        closeSwapModal();
        loadMarketplace();
    } catch (err) {
        modalError.textContent = err.message;
        modalError.style.display = 'block';
    }
}
function closeSwapModal() {
    document.getElementById('modal-swap').style.display = 'none';
}
async function handleSwapResponse(requestId, acceptance) {
    try {
        await apiFetch(`/api/swap-response/${requestId}`, 'POST', { acceptance });
        loadRequests();
    } catch (err) {
        console.error('Failed to respond to swap:', err);
        alert('Failed to respond: ' + err.message);
    }
}
async function loadDashboard() {
    const listEl = document.getElementById('my-events-list');
    try {
        const events = await apiFetch('/api/my-events', 'GET');
        if (events.length === 0) {
            listEl.innerHTML = '<p>You have no events. Create one above!</p>';
            return;
        }
        listEl.innerHTML = events.map(event => `
            <div class="event-card">
                <div class="event-card-header">
                    <h4>${event.title}</h4>
                    <span class="status-badge status-${event.status}">${event.status}</span>
                </div>
                <p>${formatDate(event.startTime)} - ${formatDate(event.endTime)}</p>
                <div>
                    ${event.status === 'BUSY'
                        ? `<button class="btn-make-swappable" data-id="${event.id}">Make Swappable</button>`
                        : event.status === 'SWAPPABLE'
                        ? `<button class="btn-make-busy" data-id="${event.id}">Make Busy</button>`
                        : `<button disabled>Pending Swap...</button>`
                    }
                </div>
            </div>
        `).join('');
    } catch (err) {
        listEl.innerHTML = `<p class="error-message" style="display:block;">${err.message}</p>`;
    }
}
async function loadMarketplace() {
    const listEl = document.getElementById('swappable-slots-list');
    try {
        const slots = await apiFetch('/api/swappable-slots', 'GET');
        if (slots.length === 0) {
            listEl.innerHTML = '<p>No swappable slots available right now.</p>';
            return;
        }
        listEl.innerHTML = slots.map(slot => {
            const details = `${slot.title} (${formatDate(slot.startTime)})`;
            return `
                <div class="slot-card">
                    <div class="slot-card-header">
                        <h4>${slot.title}</h4>
                        <span>Owner: ${slot.owner_name}</span>
                    </div>
                    <p>${formatDate(slot.startTime)} - ${formatDate(slot.endTime)}</p>
                    <button class="btn-request-swap" data-id="${slot.id}" data-details="${details}">
                        Request Swap
                    </button>
                </div>
            `;
        }).join('');
    } catch (err) {
        listEl.innerHTML = `<p class="error-message" style="display:block;">${err.message}</p>`;
    }
}
async function loadRequests() {
    const incomingListEl = document.getElementById('incoming-requests-list');
    const outgoingListEl = document.getElementById('outgoing-requests-list');
    try {
        const [incoming, outgoing] = await Promise.all([
            apiFetch('/api/swap-requests/incoming', 'GET'),
            apiFetch('/api/swap-requests/outgoing', 'GET')
        ]);
        if (incoming.length === 0) {
            incomingListEl.innerHTML = '<p>You have no pending incoming requests.</p>';
        } else {
            incomingListEl.innerHTML = incoming.map(req => `
                <div class="request-card">
                    <p><strong>${req.requester.name}</strong> wants to swap their slot:</p>
                    <div class="slot-preview"><strong>Their Slot:</strong> ${req.requester_slot.title} (${formatDate(req.requester_slot.startTime)})</div>
                    <div class="slot-preview"><strong>Your Slot:</strong> ${req.responder_slot.title} (${formatDate(req.responder_slot.startTime)})</div>
                    <div style="display: flex; gap: 1rem; margin-top: 1rem;">
                        <button class="btn-accept-swap" data-id="${req.id}">Accept</button>
                        <button class="btn-reject-swap" data-id="${req.id}" style="background: #c13515;">Reject</button>
                    </div>
                </div>
            `).join('');
        }
        if (outgoing.length === 0) {
            outgoingListEl.innerHTML = '<p>You have no pending outgoing requests.</p>';
        } else {
            outgoingListEl.innerHTML = outgoing.map(req => `
                <div class="request-card">
                    <p>You offered your slot to <strong>${req.responder.name}</strong> for their slot:</p>
                    <div class="slot-preview"><strong>Their Slot:</strong> ${req.responder_slot.title} (${formatDate(req.responder_slot.startTime)})</div>
                    <div class="slot-preview"><strong>Your Slot:</strong> ${req.requester_slot.title} (${formatDate(req.requester_slot.startTime)})</div>
                    <p>Status: <strong>PENDING</strong></p>
                </div>
            `).join('');
        }
    } catch (err) {
        incomingListEl.innerHTML = `<p class="error-message" style="display:block;">${err.message}</p>`;
        outgoingListEl.innerHTML = `<p class="error-message" style="display:block;">${err.message}</p>`;
    }
}
// --- ROUTING & UI UPDATES ---

function router() {
    // ... (Your existing router function is unchanged) ...
    // (Copy it from your previous app.js)
    const hash = window.location.hash || '#page-login';
    if (!state.token && hash !== '#page-login' && hash !== '#page-signup') {
        window.location.hash = '#page-login';
        return;
    }
    if (state.token && (hash === '#page-login' || hash === '#page-signup')) {
        window.location.hash = '#page-dashboard';
        return;
    }
    document.querySelectorAll('.page').forEach(page => page.classList.remove('visible'));
    const activePage = document.querySelector(hash);
    if (activePage) {
        activePage.classList.add('visible');
        switch(hash) {
            case '#page-dashboard': loadDashboard(); break;
            case '#page-marketplace': loadMarketplace(); break;
            case '#page-requests': loadRequests(); break;
        }
    } else {
        document.getElementById('page-login').classList.add('visible');
    }
}

/**
 * MODIFIED Updates the nav bar AND manages socket connection
 */
function updateUI() {
    if (state.token) {
        // User is LOGGED IN
        document.querySelectorAll('.nav-item-auth').forEach(item => item.style.display = 'list-item');
        document.querySelectorAll('.nav-item-guest').forEach(item => item.style.display = 'none');
        document.getElementById('nav-welcome').textContent = `Welcome, ${state.user.name}`;
        
        // --- NEW: Connect socket ---
        socket.connect();

    } else {
        // User is LOGGED OUT
        document.querySelectorAll('.nav-item-auth').forEach(item => item.style.display = 'none');
        document.querySelectorAll('.nav-item-guest').forEach(item => item.style.display = 'list-item');
        document.getElementById('nav-welcome').textContent = '';
        
        // --- NEW: Disconnect socket ---
        socket.disconnect();
    }
}

// --- INITIALIZATION ---

function main() {
    // 1. Add form submit listeners
    document.getElementById('login-form').addEventListener('submit', handleLogin);
    document.getElementById('signup-form').addEventListener('submit', handleSignup);
    document.getElementById('create-event-form').addEventListener('submit', handleCreateEvent);
    
    // 2. Add logout listener
    document.getElementById('logout-button').addEventListener('click', handleLogout);

    // 3. Add dynamic event listeners (using event delegation)
    // ... (Your existing 'click' event listener is unchanged) ...
    // (Copy it from your previous app.js)
    document.body.addEventListener('click', (e) => {
        if (e.target.classList.contains('btn-make-swappable')) {
            handleEventStatusChange(e.target.dataset.id, 'SWAPPABLE');
        }
        if (e.target.classList.contains('btn-make-busy')) {
            handleEventStatusChange(e.target.dataset.id, 'BUSY');
        }
        if (e.target.classList.contains('btn-request-swap')) {
            openSwapModal(e.target.dataset.id, e.target.dataset.details);
        }
        if (e.target.classList.contains('btn-accept-swap')) {
            handleSwapResponse(e.target.dataset.id, true);
        }
        if (e.target.classList.contains('btn-reject-swap')) {
            handleSwapResponse(e.g.target.dataset.id, false);
        }
        if (e.target.classList.contains('my-slot-to-offer')) {
            document.querySelectorAll('.my-slot-to-offer.selected').forEach(el => el.classList.remove('selected'));
            e.target.classList.add('selected');
            state.modalData.mySlotId = e.target.dataset.slotId;
        }
    });

    // 4. Modal control listeners
    document.getElementById('modal-cancel').addEventListener('click', closeSwapModal);
    document.getElementById('modal-submit-swap').addEventListener('click', handleSubmitSwap);

    // 5. Set up routing
    window.addEventListener('hashchange', router);
    router();

    // 6. Update UI (nav bar & socket)
    updateUI();
    
    // --- NEW: SOCKET.IO EVENT LISTENERS ---
    
    socket.on('connect', () => {
        console.log('Socket.IO connected successfully!');
        // On connect, authenticate with the server using our token
        if (state.token) {
            socket.emit('authenticate', { token: state.token });
        }
    });
    
    socket.on('disconnect', () => {
        console.log('Socket.IO disconnected.');
    });

    socket.on('new_request', (data) => {
        console.log('New swap request received!', data);
        showToast(`New swap request from ${data.requester.name}!`);
        
        // If we are on the requests page, refresh the list
        if (window.location.hash === '#page-requests') {
            loadRequests();
        }
    });
    
    socket.on('request_update', (data) => {
        console.log('Your swap request was updated!', data);
        showToast(`Your swap with ${data.responder.name} was ${data.status.toLowerCase()}!`);
        
        // If we are on the dashboard or requests page, refresh
        if (window.location.hash === '#page-dashboard') {
            loadDashboard();
        }
        if (window.location.hash === '#page-requests') {
            loadRequests();
        }
    });
}

// Start the app once the DOM is loaded
document.addEventListener('DOMContentLoaded', main);
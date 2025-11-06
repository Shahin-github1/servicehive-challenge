# SlotSwapper - Full Stack Technical Challenge

SlotSwapper is a peer-to-peer time-slot scheduling application built for the ServiceHive technical challenge. Users can post their own calendar slots as "swappable," browse other users' available slots, and send requests to swap in real-time.

## 🚀 Tech Stack

* **Backend:** **Python (Flask)** with **SQLAlchemy**
* **Database:** **MySQL** (configured for a local XAMPP environment)
* **Frontend:** **Vanilla JavaScript (ES6+)**, **HTML5**, and **CSS3**
* **Authentication:** **JWT (JSON Web Tokens)**
* **Real-time:** **Flask-SocketIO** and `gevent`
* **Testing:** **Pytest**

## ✨ Core Features

* **Full User Authentication:** Secure Sign Up and Log In using JWT for session management.
* **Event Management (CRUD):** Users can create, view, and manage their own calendar events.
* **Swapping System:** Users can set their events to `BUSY`, `SWAPPABLE`, or `SWAP_PENDING`.
* **Peer-to-Peer Marketplace:** A view to browse all `SWAPPABLE` slots from *other* users.
* **Transactional Swap Logic:** A robust, atomic swap system that locks slots, exchanges ownership on acceptance, and notifies users.

## 🌟 Bonus Features Implemented

1.  **Unit/Integration Tests:** The backend includes a `pytest` test suite. The most critical test, `test_swap_response_accept`, verifies the entire swap transaction logic by creating users, events, and a swap request, and then asserting that the owners are correctly exchanged in the database.
2.  **Real-time Notifications:** The application uses **WebSockets (Flask-SocketIO)** to send instant notifications.
    * When a user receives a new swap request, a toast notification pops up immediately.
    * When a user's swap request is accepted or rejected, they receive an instant notification.

---

## 📦 How to Set Up and Run Locally

This is a crucial part of the review process.

### Prerequisites

* **XAMPP:** The project is configured to use the default XAMPP MySQL (MariaDB) server.
* **Python 3.8+**
* A modern web browser (e.g., Chrome, Firefox).

### 1. Backend Setup

1.  **Clone the repository:**
    ```bash
    git clone [your-repo-link-here]
    cd slot_swapper_project/backend
    ```
2.  **Create and activate a virtual environment:**
    ```bash
    # On Windows
    python -m venv venv
    venv\Scripts\activate
    ```
3.  **Install all dependencies:**
    ```bash
    pip install -r requirements.txt
    ```
4.  **Set up the XAMPP Database:**
    * Open your XAMPP Control Panel and start **MySQL**.
    * Click the "Admin" button to open **phpMyAdmin**.
    * Click "New" and create a database named **`slot_swapper_db`**.
    * The `app.py` file is already configured to connect to this (user: `root`, password: `''`).
5.  **Run database migrations:**
    ```bash
    # On Windows
    set FLASK_APP=app.py
    flask db upgrade
    ```
    *(Note: If this is the first time, you may need to run `flask db init` and `flask db migrate -m "Initial schema"` first, but `flask db upgrade` should be all that's needed for a reviewer).*
6.  **Run the backend server:**
    ```bash
    python app.py
    ```
    The backend (a Socket.IO server) will be running at `http://127.0.0.1:5000`.

### 2. Frontend Setup

The frontend is built with vanilla HTML, CSS, and JS. **No build step is required.**

1.  Navigate to the `frontend` folder.
2.  **Right-click on `index.html`** and choose "Open with" your preferred browser.
3.  The application will run and connect to the backend automatically.

---

## 🧪 How to Run Tests

To run the integration tests for the backend:

1.  Open a terminal in the `backend` folder.
2.  Ensure your virtual environment is active.
3.  Run the `pytest` command:
    ```bash
    pytest
    ```
    You will see the test results, including the `test_swap_response_accept` test passing.

## 📝 API Endpoints

| Method | Endpoint | Protection | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/auth/register` | Public | Creates a new user. |
| `POST` | `/auth/login` | Public | Logs in a user, returns JWT. |
| `GET` | `/api/my-events` | JWT Required | Get all events for the logged-in user. |
| `POST` | `/api/events` | JWT Required | Create a new event for the user. |
| `PUT` | `/api/events/<id>` | JWT Required | Update an event's status (e.g., to `SWAPPABLE`). |
| `GET` | `/api/swappable-slots`| JWT Required | Get all `SWAPPABLE` slots not owned by user. |
| `POST` | `/api/swap-request` | JWT Required | Create a new swap request. |
| `POST` | `/api/swap-response/<id>`| JWT Required | Accept or reject an incoming swap request. |
| `GET` | `/api/swap-requests/incoming`| JWT Required | Get all pending requests for the user. |
| `GET` | `/api/swap-requests/outgoing`| JWT Required | Get all pending requests made by the user. |

## 🧠 Assumptions & Challenges

* **Database:** The app is configured for a default XAMPP (MySQL) setup. A reviewer may need to change the `SQLALCHEMY_DATABASE_URI` in `app.py` if their setup is different.
* **Security:** The app uses JWT for authentication, but does not implement refresh tokens for simplicity, as per the scope of a technical challenge.
* **Challenge:** The most complex part was implementing the `CORS` policy to work correctly for *both* standard HTTP requests (like `login`) and WebSocket connections (`socket.io`). This was solved by using `Flask-CORS` for HTTP and explicitly setting `cors_allowed_origins` in the `SocketIO` constructor.
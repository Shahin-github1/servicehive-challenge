import json
from app import db, User, Event, SwapRequest
from app import StatusEnum, SwapStatusEnum
from datetime import datetime, timedelta, UTC # <-- Import UTC here

# Helper function to get an auth token
def get_token(client, email, password):
    res = client.post('/auth/login', json={
        'email': email,
        'password': password
    })
    return res.json['access_token']

def test_swap_response_accept(client, app):
    """
    The main integration test:
    1. Creates User A and User B.
    2. Creates an event for each user.
    3. Creates a swap request from A to B.
    4. User B accepts the swap.
    5. Verifies that the event owners have been exchanged.
    """
    with app.app_context():
        # 1. Create User A and User B
        user_a = User(name="User A", email="a@test.com")
        user_a.set_password("pass123")
        
        user_b = User(name="User B", email="b@test.com")
        user_b.set_password("pass123")
        
        db.session.add_all([user_a, user_b])
        db.session.commit()

        # 2. Create Event A (owned by User A) and Event B (owned by User B)
        event_a = Event(
            title="Event A", 
            # --- FIX: Use .now(datetime.UTC) ---
            startTime=datetime.now(UTC) + timedelta(days=1),
            endTime=datetime.now(UTC) + timedelta(days=1, hours=1),
            status=StatusEnum.SWAPPABLE,
            user_id=user_a.id
        )
        event_b = Event(
            title="Event B", 
            # --- FIX: Use .now(datetime.UTC) ---
            startTime=datetime.now(UTC) + timedelta(days=2),
            endTime=datetime.now(UTC) + timedelta(days=2, hours=1),
            status=StatusEnum.SWAPPABLE,
            user_id=user_b.id
        )
        
        db.session.add_all([event_a, event_b])
        db.session.commit()

        # 3. Create a Swap Request (from A to B) and lock slots
        swap_request = SwapRequest(
            requester_id=user_a.id,
            requester_slot_id=event_a.id,
            responder_id=user_b.id,
            responder_slot_id=event_b.id,
            status=SwapStatusEnum.PENDING
        )
        event_a.status = StatusEnum.SWAP_PENDING
        event_b.status = StatusEnum.SWAP_PENDING
        
        db.session.add(swap_request)
        db.session.commit()
        
        # --- THE TEST ACTION ---
        
        # 4. User B logs in
        token_b = get_token(client, "b@test.com", "pass123")
        
        # 5. User B accepts the swap
        response = client.post(
            f'/api/swap-response/{swap_request.id}',
            headers={"Authorization": f"Bearer {token_b}"},
            json={"acceptance": True}
        )

        # --- THE ASSERTIONS ---
        
        # Check 1: The API call was successful
        assert response.status_code == 200
        assert response.json['status'] == 'ACCEPTED'
        
        # Check 2 (The most important): Verify the swap in the database
        
        # We must refresh the objects from the database session
        db.session.refresh(event_a)
        db.session.refresh(event_b)
        
        # Event A should now belong to User B
        assert event_a.user_id == user_b.id
        # Event B should now belong to User A
        assert event_b.user_id == user_a.id
        
        # Check 3: Both events should be set back to BUSY
        assert event_a.status == StatusEnum.BUSY
        assert event_b.status == StatusEnum.BUSY
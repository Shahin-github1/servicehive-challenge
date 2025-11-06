import os
import enum
from datetime import datetime, UTC
from flask import Flask, request, jsonify
from flask_sqlalchemy import SQLAlchemy
from flask_migrate import Migrate
from flask_jwt_extended import (
    JWTManager, create_access_token, get_jwt_identity, jwt_required,
    decode_token
)
from flask_bcrypt import Bcrypt
from flask_cors import CORS
from flask_socketio import SocketIO, emit, join_room

# --- App Configuration ---

app = Flask(__name__)
CORS(app) # <-- THIS LINE MUST BE PRESENT

# --- USE LOCAL XAMPP DATABASE ---
app.config['SQLALCHEMY_DATABASE_URI'] = 'mysql+pymysql://root:@localhost/slot_swapper_db'
app.config['SQLALCHEMY_TRACK_MODIFICATIONS'] = False
app.config['JWT_SECRET_KEY'] = 'your-local-super-secret-key' 

# --- Extensions Initialization ---
db = SQLAlchemy(app)
migrate = Migrate(app, db)
bcrypt = Bcrypt(app)
jwt = JWTManager(app)

# --- LOCAL SOCKET.IO INITIALIZATION ---
# This is the line you just suggested. It's correct.
socketio = SocketIO(app, async_mode='gevent', cors_allowed_origins="*")

# --- Enums ---
class StatusEnum(enum.Enum):
    BUSY = 'BUSY'
    SWAPPABLE = 'SWAPPABLE'
    SWAP_PENDING = 'SWAP_PENDING'

class SwapStatusEnum(enum.Enum):
    PENDING = 'PENDING'
    ACCEPTED = 'ACCEPTED'
    REJECTED = 'REJECTED'

# --- Database Models ---
class User(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(100), nullable=False)
    email = db.Column(db.String(120), unique=True, nullable=False)
    password_hash = db.Column(db.String(128), nullable=False)
    events = db.relationship('Event', back_populates='owner', lazy=True, cascade="all, delete-orphan")
    def set_password(self, password): self.password_hash = bcrypt.generate_password_hash(password).decode('utf-8')
    def check_password(self, password): return bcrypt.check_password_hash(self.password_hash, password)
    def to_dict(self): return {'id': self.id, 'name': self.name, 'email': self.email}

class Event(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    title = db.Column(db.String(200), nullable=False)
    startTime = db.Column(db.DateTime, nullable=False)
    endTime = db.Column(db.DateTime, nullable=False)
    status = db.Column(db.Enum(StatusEnum), default=StatusEnum.BUSY, nullable=False)
    user_id = db.Column(db.Integer, db.ForeignKey('user.id'), nullable=False)
    owner = db.relationship('User', back_populates='events')
    def to_dict(self):
        return {
            'id': self.id, 'title': self.title, 'startTime': self.startTime.isoformat(),
            'endTime': self.endTime.isoformat(), 'status': self.status.value, 'user_id': self.user_id,
            'owner_name': self.owner.name if self.owner else None
        }

class SwapRequest(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    status = db.Column(db.Enum(SwapStatusEnum), default=SwapStatusEnum.PENDING, nullable=False)
    requester_id = db.Column(db.Integer, db.ForeignKey('user.id'), nullable=False)
    requester_slot_id = db.Column(db.Integer, db.ForeignKey('event.id'), nullable=False)
    responder_id = db.Column(db.Integer, db.ForeignKey('user.id'), nullable=False)
    responder_slot_id = db.Column(db.Integer, db.ForeignKey('event.id'), nullable=False)
    requester = db.relationship('User', foreign_keys=[requester_id])
    responder = db.relationship('User', foreign_keys=[responder_id])
    requester_slot = db.relationship('Event', foreign_keys=[requester_slot_id])
    responder_slot = db.relationship('Event', foreign_keys=[responder_slot_id])
    def to_dict(self):
        return {
            'id': self.id, 'status': self.status.value,
            'requester': self.requester.to_dict() if self.requester else None,
            'requester_slot': self.requester_slot.to_dict() if self.requester_slot else None,
            'responder': self.responder.to_dict() if self.responder else None,
            'responder_slot': self.responder_slot.to_dict() if self.responder_slot else None
        }

# --- JWT User Loader ---
@jwt.user_lookup_loader
def user_lookup_callback(_jwt_header, jwt_data):
    identity = jwt_data["sub"]
    return db.session.get(User, int(identity))

# --- Authentication Endpoints ---
@app.route('/auth/register', methods=['POST'])
def register():
    data = request.get_json()
    if User.query.filter_by(email=data.get('email')).first():
        return jsonify({"msg": "Email already exists"}), 400
    new_user = User(name=data.get('name'), email=data.get('email'))
    new_user.set_password(data.get('password'))
    db.session.add(new_user)
    db.session.commit()
    return jsonify({"msg": "User created successfully"}), 201

@app.route('/auth/login', methods=['POST'])
def login():
    data = request.get_json()
    user = User.query.filter_by(email=data.get('email')).first()
    if user and user.check_password(data.get('password')):
        access_token = create_access_token(identity=str(user.id))
        return jsonify(access_token=access_token, user=user.to_dict()), 200
    return jsonify({"msg": "Bad email or password"}), 401

# --- Event CRUD Endpoints ---
@app.route('/api/my-events', methods=['GET'])
@jwt_required()
def get_my_events():
    current_user_id = int(get_jwt_identity())
    events = Event.query.filter_by(user_id=current_user_id).order_by(Event.startTime).all()
    return jsonify([event.to_dict() for event in events]), 200

@app.route('/api/events', methods=['POST'])
@jwt_required()
def create_event():
    data = request.get_json()
    current_user_id = int(get_jwt_identity())
    try:
        new_event = Event(
            title=data['title'],
            startTime=datetime.fromisoformat(data['startTime']),
            endTime=datetime.fromisoformat(data['endTime']),
            user_id=current_user_id, 
            status=StatusEnum.BUSY
        )
        db.session.add(new_event)
        db.session.commit()
        return jsonify(new_event.to_dict()), 201
    except Exception as e:
        db.session.rollback()
        return jsonify({"msg": "Error creating event", "error": str(e)}), 400

@app.route('/api/events/<int:event_id>', methods=['PUT'])
@jwt_required()
def update_event_status(event_id):
    event = db.session.get(Event, event_id)
    if not event: return jsonify({"msg": "Event not found"}), 404
    current_user_id = int(get_jwt_identity())
    if event.user_id != current_user_id:
        return jsonify({"msg": "Not authorized to update this event"}), 403
    data = request.get_json()
    new_status = data.get('status')
    if new_status not in [s.value for s in StatusEnum]:
        return jsonify({"msg": "Invalid status"}), 400
    event.status = StatusEnum(new_status)
    db.session.commit()
    return jsonify(event.to_dict()), 200

# --- Core Swap Logic Endpoints ---
@app.route('/api/swappable-slots', methods=['GET'])
@jwt_required()
def get_swappable_slots():
    current_user_id = int(get_jwt_identity())
    slots = Event.query.filter(
        Event.status == StatusEnum.SWAPPABLE,
        Event.user_id != current_user_id
    ).order_by(Event.startTime).all()
    return jsonify([slot.to_dict() for slot in slots]), 200

@app.route('/api/swap-request', methods=['POST'])
@jwt_required()
def create_swap_request():
    data = request.get_json()
    my_slot_id = data.get('mySlotId')
    their_slot_id = data.get('theirSlotId')
    current_user_id = int(get_jwt_identity())
    
    my_slot = db.session.get(Event, my_slot_id)
    their_slot = db.session.get(Event, their_slot_id)
    
    if not my_slot or not their_slot: return jsonify({"msg": "One or both slots not found"}), 404
    if my_slot.user_id != current_user_id: return jsonify({"msg": "You do not own the slot you are offering"}), 403
    if their_slot.user_id == current_user_id: return jsonify({"msg": "Cannot swap with yourself"}), 400
    if my_slot.status != StatusEnum.SWAPPABLE or their_slot.status != StatusEnum.SWAPPABLE:
        return jsonify({"msg": "One or both slots are not swappable"}), 400
        
    try:
        new_request = SwapRequest(
            requester_id=current_user_id,
            requester_slot_id=my_slot.id,
            responder_id=their_slot.user_id,
            responder_slot_id=their_slot.id,
            status=SwapStatusEnum.PENDING
        )
        my_slot.status = StatusEnum.SWAP_PENDING
        their_slot.status = StatusEnum.SWAP_PENDING
        db.session.add(new_request)
        db.session.commit()
        
        # --- EMIT SOCKET EVENT ---
        responder_room = f"user_{their_slot.user_id}"
        socketio.emit('new_request', new_request.to_dict(), room=responder_room)
        
        return jsonify(new_request.to_dict()), 201
        
    except Exception as e:
        db.session.rollback()
        return jsonify({"msg": "Error processing request", "error": str(e)}), 500

@app.route('/api/swap-response/<int:request_id>', methods=['POST'])
@jwt_required()
def respond_to_swap_request(request_id):
    data = request.get_json()
    acceptance = data.get('acceptance')
    current_user_id = int(get_jwt_identity())
    swap_request = db.session.get(SwapRequest, request_id)
    
    if not swap_request: return jsonify({"msg": "Swap request not found"}), 404
    if swap_request.responder_id != current_user_id: return jsonify({"msg": "Not authorized to respond to this request"}), 403
    if swap_request.status != SwapStatusEnum.PENDING: return jsonify({"msg": "This request is no longer pending"}), 400
        
    requester_slot = swap_request.requester_slot
    responder_slot = swap_request.responder_slot

    if not requester_slot or not responder_slot:
        return jsonify({"msg": "One or both slots in this request no longer exist"}), 404

    try:
        if acceptance:
            swap_request.status = SwapStatusEnum.ACCEPTED
            requester_slot.user_id, responder_slot.user_id = responder_slot.user_id, requester_slot.user_id
            requester_slot.status = StatusEnum.BUSY
            responder_slot.status = StatusEnum.BUSY
        else:
            swap_request.status = SwapStatusEnum.REJECTED
            requester_slot.status = StatusEnum.SWAPPABLE
            responder_slot.status = StatusEnum.SWAPPABLE
            
        db.session.commit()

        # --- EMIT SOCKET EVENT ---
        requester_room = f"user_{swap_request.requester_id}"
        socketio.emit('request_update', swap_request.to_dict(), room=requester_room)

        return jsonify(swap_request.to_dict()), 200
        
    except Exception as e:
        db.session.rollback()
        return jsonify({"msg": "Error processing response", "error": str(e)}), 500

# --- Request List Endpoints ---
@app.route('/api/swap-requests/incoming', methods=['GET'])
@jwt_required()
def get_incoming_requests():
    current_user_id = int(get_jwt_identity())
    requests = SwapRequest.query.filter_by(responder_id=current_user_id, status=SwapStatusEnum.PENDING).all()
    return jsonify([req.to_dict() for req in requests]), 200

@app.route('/api/swap-requests/outgoing', methods=['GET'])
@jwt_required()
def get_outgoing_requests():
    current_user_id = int(get_jwt_identity())
    requests = SwapRequest.query.filter_by(requester_id=current_user_id, status=SwapStatusEnum.PENDING).all()
    return jsonify([req.to_dict() for req in requests]), 200

# --- Socket.IO Event Handlers ---
@socketio.on('connect')
def handle_connect():
    print('Client connected')

@socketio.on('disconnect')
def handle_disconnect():
    print('Client disconnected')

@socketio.on('authenticate')
def handle_authentication(data):
    token = data.get('token')
    if not token:
        return
    try:
        user_id = decode_token(token)['sub']
        room = f"user_{user_id}"
        join_room(room)
        print(f"Client joined room: {room}")
    except Exception as e:
        print(f"Token validation failed: {e}")
        
# --- Main Run ---
if __name__ == '__main__':
    os.environ['FLASK_DEBUG'] = '1' 
    print("Starting Flask-SocketIO server with gevent...")
    socketio.run(app, debug=True, port=5000, host='127.0.0.1')
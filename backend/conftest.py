import pytest
from app import app as flask_app, db

@pytest.fixture(scope='session')
def app():
    """
    Creates a new application for a test session.
    Uses a temporary in-memory SQLite database.
    """
    # Configure the app for testing
    flask_app.config.update({
        "TESTING": True,
        # Use an in-memory SQLite database
        "SQLALCHEMY_DATABASE_URI": "sqlite:///:memory:", 
    })

    with flask_app.app_context():
        # Create all database tables
        db.create_all()

    yield flask_app

    with flask_app.app_context():
        # Drop all database tables
        db.drop_all()

@pytest.fixture()
def client(app):
    """A test client for the app."""
    return app.test_client()

@pytest.fixture()
def runner(app):
    """A test runner for the app's Click commands."""
    return app.test_cli_runner()
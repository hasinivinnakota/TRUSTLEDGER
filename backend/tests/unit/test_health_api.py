from app.api.routes import health


def test_readiness_checks_database_without_probing_hindsight(db_engine, monkeypatch):
    monkeypatch.setattr(health, "engine", db_engine)

    response = health.readiness()

    assert response == {
        "status": "ready",
        "dependencies": {
            "database": {"status": "ok"},
            "hindsight": {"status": "not_checked"},
        },
    }

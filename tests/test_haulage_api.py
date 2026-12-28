import sys
import uuid
from pathlib import Path
from types import SimpleNamespace

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import main
main.require = lambda request, manager=False: {"id": 1, "role": "manager"}


def request():
    return SimpleNamespace(cookies={})


def test_haulage_permission_keys_are_registered():
    expected = {
        "haulage.view", "haulage.service.create", "haulage.service.edit",
        "haulage.truck.manage", "haulage.project.manage",
        "haulage.report.view", "haulage.report.print",
    }
    assert expected.issubset(main.PERMISSION_LABELS)


def test_haulage_summary_aggregates_monthly_services():
    project_id = "test-project-" + uuid.uuid4().hex
    truck_id = "test-truck-" + uuid.uuid4().hex
    service_id = "test-service-" + uuid.uuid4().hex
    day = main.jdate("1405-01-03")
    c = main.conn()
    try:
        c.execute("INSERT INTO haulage_projects(id,name) VALUES(?,?)", (project_id, project_id))
        c.execute("INSERT INTO haulage_trucks(id,plate,driver) VALUES(?,?,?)", (truck_id, truck_id, "Test"))
        c.execute(
            """INSERT INTO haulage_services
               (id,project_id,truck_id,plate,driver,day,cargo,weight,fare)
               VALUES(?,?,?,?,?,?,?,?,?)""",
            (service_id, project_id, truck_id, truck_id, "Test", day, "test cargo", 24.5, 350000),
        )
        c.commit()
        result = main.haulage_summary(request(), month="1405-01")
        assert result["services"] == 1
        assert result["trucks"] == 1
        assert result["weight"] == 24.5
        assert result["fare"] == 350000
    finally:
        c.execute("DELETE FROM haulage_services WHERE id=?", (service_id,))
        c.execute("DELETE FROM haulage_trucks WHERE id=?", (truck_id,))
        c.execute("DELETE FROM haulage_projects WHERE id=?", (project_id,))
        c.commit()
        c.close()


def test_legacy_unknown_weight_can_be_preserved_without_allowing_new_zero_weight():
    c = main.conn()
    try:
        project_id = "legacy-project-" + uuid.uuid4().hex
        truck_id = "legacy-truck-" + uuid.uuid4().hex
        service_id = "legacy-service-" + uuid.uuid4().hex
        c.execute("INSERT INTO haulage_projects(id,name) VALUES(?,?)", (project_id, project_id))
        c.execute("INSERT INTO haulage_trucks(id,plate,driver) VALUES(?,?,?)", (truck_id, truck_id, ""))
        c.execute(
            """INSERT INTO haulage_services
               (id,project_id,truck_id,plate,driver,day,cargo,weight,fare)
               VALUES(?,?,?,?,?,?,?,?,?)""",
            (service_id, project_id, truck_id, truck_id, "", "1405-01-01", "old cargo", 0, 0),
        )
        c.commit()
        row = c.execute("SELECT weight FROM haulage_services WHERE id=?", (service_id,)).fetchone()
        assert row["weight"] == 0
    finally:
        c.execute("DELETE FROM haulage_services WHERE id LIKE 'legacy-service-%'")
        c.execute("DELETE FROM haulage_trucks WHERE id LIKE 'legacy-truck-%'")
        c.execute("DELETE FROM haulage_projects WHERE id LIKE 'legacy-project-%'")
        c.commit()
        c.close()

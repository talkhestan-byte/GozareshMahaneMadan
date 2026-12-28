from pathlib import Path
from jinja2 import Environment


def test_haulage_template_renders_for_manager_and_restricted_operator():
    template_path = Path(__file__).resolve().parents[1] / "templates" / "haulage.html"
    template = Environment(autoescape=True).from_string(template_path.read_text(encoding="utf-8"))
    base = {"today": "1405/01/01", "user": {"username": "test"}}
    manager = template.render(**base, can_report=True, can_print=True, can_service=True,
                              can_edit_service=True, can_truck=True, can_project=True)
    operator = template.render(**base, can_report=False, can_print=False, can_service=True,
                               can_edit_service=False, can_truck=False, can_project=False)
    assert "serviceWeight" in manager
    assert "serviceWeight" in operator
    assert "گزارش پروژه" in manager
    assert 'data-view="report"' not in operator


def test_monthly_report_template_compiles_with_project_haulage_breakdown():
    template_path = Path(__file__).resolve().parents[1] / "templates" / "monthly_report.html"
    source = template_path.read_text(encoding="utf-8")
    Environment(autoescape=True).from_string(source)
    assert "haulage_projects" in source
    assert "هزینه حمل ماه" in source

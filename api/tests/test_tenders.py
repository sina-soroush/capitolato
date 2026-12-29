from datetime import timedelta
from uuid import uuid4

import pytest

from app.models import Import
from app.schemas import Filters
from tests.conftest import NOW


@pytest.fixture
def titles(client):
    def titles(**params):
        response = client.get("/api/v1/tenders", params=params)
        assert response.status_code == 200, response.text
        return [tender["title"] for tender in response.json()["tenders"]]

    return titles


def test_lists_open_tenders_that_close_first(add, titles):
    add(title="Later", days=20)
    add(title="Closed", days=-1)
    add(title="Soon", days=2)

    assert titles() == ["Soon", "Later"]


def test_a_tender_is_open_until_its_last_lot_closes(add, client):
    add(days=-1, last_days=5)

    [tender] = client.get("/api/v1/tenders").json()["tenders"]

    assert tender["closes_at"] == "2027-01-03T15:00:00Z"


@pytest.mark.parametrize(
    "words", ["manutenzioni", "applicativo manutenzione", "PAVIA", '"del SUAP"']
)
def test_searches_the_official_text_in_italian(add, titles, words):
    add(title="Found", official_title="MANUTENZIONE DEGLI APPLICATIVI DEL SUAP")
    add(title="Other", official_title="LICENZE DATABASE", buyer="Terna", city="Roma")

    assert titles(q=words) == ["Found"]


@pytest.mark.parametrize("words", ["", "   "])
def test_an_empty_search_finds_everything(add, titles, words):
    add(title="One")

    assert titles(q=words) == ["One"]


def test_filters_by_kind_and_region(add, titles):
    add(title="Development in Piedmont", regions=["ITC1"])
    add(title="Data in Piedmont", kind="data", regions=["ITC1", "ITC4"])
    add(title="Development, place unknown", regions=[])

    assert titles(region="ITC1", kind="development") == ["Development in Piedmont"]
    assert titles(region="ITC4") == ["Data in Piedmont"]


def test_a_small_lot_brings_a_large_tender_within_reach(add, client, titles):
    add(title="Small", value=80_000)
    add(title="Large", value=5_000_000)
    add(title="Large in lots", value=5_000_000, lots=[{"value": 90_000}, {"value": 4_910_000}])
    add(title="No value", value=None, currency=None)

    assert sorted(titles(max_value=100_000)) == ["Large in lots", "Small"]
    assert client.get("/api/v1/tenders?max_value=100000").json()["without_value"] == 1


def test_leaves_out_tenders_with_too_little_time(add, titles):
    add(title="Two weeks", days=14)
    add(title="Two days", days=2)

    assert titles(min_days=14) == ["Two weeks"]


def test_gives_one_part_of_a_long_list(add, client):
    for day in range(1, 6):
        add(title=str(day), days=day)

    page = client.get("/api/v1/tenders", params={"limit": 2, "offset": 2}).json()

    assert page["total"] == 5
    assert [tender["title"] for tender in page["tenders"]] == ["3", "4"]


@pytest.mark.parametrize(
    "params",
    [
        {"region": "Piemonte"},
        {"kind": "furniture"},
        {"max_value": 0},
        {"limit": 101},
        {"offset": -1},
    ],
)
def test_refuses_filters_that_make_no_sense(client, params):
    assert client.get("/api/v1/tenders", params=params).status_code == 422


def test_shows_one_tender_with_its_lots(add, client):
    tender = add(
        publication_number="905914-2026",
        value=300_000,
        lots=[
            {"title": "Nord", "value": 100_000, "deadline": NOW + timedelta(days=10)},
            {"title": "Sud"},
        ],
    )

    detail = client.get(f"/api/v1/tenders/{tender.id}").json()

    assert detail["value"] == "300000.00"
    assert detail["lot_count"] == 2
    assert [(lot["number"], lot["title"], lot["value"]) for lot in detail["lots"]] == [
        (1, "Nord", "100000.00"),
        (2, "Sud", None),
    ]
    assert detail["ted_url"] == "https://ted.europa.eu/it/notice/-/detail/905914-2026"


def test_a_closed_tender_can_still_be_opened(add, client):
    tender = add(days=-30)

    assert client.get(f"/api/v1/tenders/{tender.id}").status_code == 200


def test_an_unknown_tender_is_not_found(client):
    assert client.get(f"/api/v1/tenders/{uuid4()}").status_code == 404


def test_the_overview_counts_open_tenders_only(add, client, db):
    add(kind="data", regions=["ITC1", "ITC4"])
    add(kind="data", regions=["ITC1"])
    add(kind="support", regions=["ITC1"], days=-1)
    db.add(Import(finished_at=NOW, found=2, added=2, changed=0, skipped=0))
    db.flush()

    assert client.get("/api/v1/overview").json() == {
        "updated_at": "2026-12-29T15:00:00Z",
        "open": 2,
        "kinds": {"data": 2},
        "regions": {"ITC1": 2, "ITC4": 1},
        "assistant": False,
        "alerts": False,
    }


def test_the_overview_works_before_the_first_import(client):
    assert client.get("/api/v1/overview").json() == {
        "updated_at": None,
        "open": 0,
        "kinds": {},
        "regions": {},
        "assistant": False,
        "alerts": False,
    }


@pytest.mark.parametrize("q", ["\x00portale", "portale\r\nBcc: a@example.com", " portale "])
def test_strange_characters_in_a_search_do_no_harm(client, add, q):
    add()
    assert client.get("/api/v1/tenders", params={"q": q}).status_code == 200
    assert "\n" not in Filters(q=q).q

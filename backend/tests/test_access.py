"""Who sees whom: every phone only reaches its own people, and a code links another phone."""

from datetime import timedelta

import pytest
from fastapi.testclient import TestClient

from app import database
from app.database import utc_now
from app.modules.access import service
from app.modules.access.models import Device, Invite


class Phone:
    def __init__(self, client: TestClient):
        self.client = client
        self.headers = {"X-Device-Token": client.post("/devices").json()["token"]}

    def __call__(self, method: str, path: str, profile_id: int | None = None, **kwargs):
        extra = {"X-Profile-Id": str(profile_id)} if profile_id else {}
        return self.client.request(method, path, headers={**self.headers, **extra}, **kwargs)

    def add_person(self, name: str, role: str = "patient") -> int:
        return self("POST", "/profiles", json={"name": name, "role": role}).json()["id"]

    def invite(self, profile_id: int | None = None, role: str | None = None) -> str:
        return self("POST", "/invites", json={"profile_id": profile_id, "role": role}).json()["code"]

    def redeem(self, code: str):
        return self("POST", "/invites/redeem", json={"code": code})

    def people(self) -> list[tuple[str, str]]:
        return [(profile["name"], profile["role"]) for profile in self("GET", "/profiles").json()]


@pytest.fixture()
def phones(client: TestClient):
    return Phone(client), Phone(client)


# One request per route that touches a person's data. A new route that is missing here fails the test below.
MEDICINE = {"name": "Losartán", "dose_label": "50 mg"}
ROUTES = {
    ("GET", "/catalog/status"): None,
    ("POST", "/catalog/search"): {"query": "losartan"},
    ("POST", "/catalog/update"): None,
    ("GET", "/profiles"): None,
    ("POST", "/profiles"): {"name": "Ana"},
    ("PATCH", "/profiles/{profile_id}"): {"name": "Otro"},
    ("DELETE", "/profiles/{profile_id}"): None,
    ("GET", "/profiles/{profile_id}/medical"): None,
    ("PUT", "/profiles/{profile_id}/medical"): {"allergies": "ninguna"},
    ("GET", "/profiles/{profile_id}/devices"): None,
    ("DELETE", "/profiles/{profile_id}/devices/{access_id}"): None,
    ("POST", "/medications"): MEDICINE,
    ("GET", "/medications"): None,
    ("GET", "/medications/{medication_id}"): None,
    ("PATCH", "/medications/{medication_id}"): {"stock_quantity": 1},
    ("DELETE", "/medications/{medication_id}"): None,
    ("POST", "/orders/read"): {"files": [{"mime_type": "image/jpeg", "data_base64": "aGk="}], "allow_ai": False},
    ("POST", "/reminders"): {"medication_id": 1, "time_of_day": "08:00"},
    ("GET", "/reminders"): None,
    ("GET", "/reminders/today"): None,
    ("GET", "/reminders/adherence"): None,
    ("GET", "/reminders/{reminder_id}"): None,
    ("PATCH", "/reminders/{reminder_id}"): {"time_of_day": "09:00"},
    ("DELETE", "/reminders/{reminder_id}"): None,
    ("POST", "/reminders/{reminder_id}/taken"): None,
    ("POST", "/reminders/{reminder_id}/skipped"): None,
    ("POST", "/reminders/{reminder_id}/snoozed"): None,
    ("DELETE", "/reminders/{reminder_id}/today"): None,
    ("GET", "/symptoms"): None,
    ("POST", "/symptoms"): {"name": "Mareo"},
    ("DELETE", "/symptoms/{symptom_id}"): None,
    ("POST", "/voice/command"): {"text": "ya tomé el losartán"},
    ("POST", "/voice/chat"): {"messages": [{"role": "user", "text": "hola"}], "allow_ai": False},
    ("GET", "/voice/metrics"): None,
    ("POST", "/voice/transcribe"): {"audio_base64": "aGk=", "format": "m4a", "allow_ai": True},
    ("POST", "/invites"): {},
    ("POST", "/invites/redeem"): {"code": "ABCDEFGH"},
}
PUBLIC = {("GET", "/health"), ("POST", "/devices")}
# They need a phone but touch nobody's data.
NOBODYS = {
    ("GET", "/catalog/status"), ("POST", "/catalog/search"), ("POST", "/catalog/update"), ("GET", "/profiles"), ("POST", "/profiles"),
    ("GET", "/voice/metrics"), ("POST", "/invites"), ("POST", "/invites/redeem"),
}


def url_of(path: str, profile_id: int) -> str:
    return path.format(profile_id=profile_id, medication_id=1, reminder_id=1, symptom_id=1, access_id=1)


def test_the_route_list_is_complete(client: TestClient):
    declared = {(method.upper(), path) for path, methods in client.get("/openapi.json").json()["paths"].items() for method in methods}

    assert declared == set(ROUTES) | PUBLIC


@pytest.mark.parametrize("method,path", ROUTES)
@pytest.mark.parametrize("token", [None, "", "inventado"])
def test_without_a_known_phone_nothing_answers(client: TestClient, method: str, path: str, token: str | None):
    client.headers.pop("X-Device-Token")
    headers = {} if token is None else {"X-Device-Token": token}

    response = client.request(method, url_of(path, 1), json=ROUTES[method, path], headers={**headers, "X-Profile-Id": "1"})

    assert response.status_code == 401
    assert response.json() == {"detail": "Device not linked"}


@pytest.mark.parametrize("method,path", sorted(set(ROUTES) - NOBODYS))
def test_somebody_elses_person_looks_missing(phones, method: str, path: str):
    mine, stranger = phones
    person = mine.add_person("María")
    medicine = mine("POST", "/medications", person, json=MEDICINE).json()
    mine("POST", "/reminders", person, json={"medication_id": medicine["id"], "time_of_day": "08:00"})
    mine("POST", "/symptoms", person, json={"name": "Mareo"})

    foreign = stranger(method, url_of(path, person), person, json=ROUTES[method, path])
    missing = stranger(method, url_of(path, 999), 999, json=ROUTES[method, path])

    assert foreign.status_code == 404
    assert foreign.json() == missing.json() == {"detail": "Profile not found"}
    assert mine("GET", "/medications", person).json()[0]["stock_quantity"] == 0
    assert mine.people() == [("María", "patient")]


def test_a_new_phone_sees_nobody(phones):
    mine, stranger = phones
    mine.add_person("María")

    assert stranger.people() == []
    assert stranger("GET", "/medications").status_code == 404


def test_a_code_shares_one_person_with_the_chosen_role_and_works_once(phones, client: TestClient):
    mine, other = phones
    person = mine.add_person("María")
    mine.add_person("Pedro")
    code = mine.invite(person, "caregiver")

    response = other.redeem(f" {code[:4].lower()}-{code[4:].lower()} ")

    assert response.json() == [{"id": person, "name": "María", "role": "caregiver"}]
    assert other.people() == [("María", "caregiver")]
    mine("POST", "/medications", person, json=MEDICINE)
    assert [medicine["name"] for medicine in other("GET", "/medications", person).json()] == ["Losartán"]
    assert Phone(client).redeem(code).status_code == 410


@pytest.mark.parametrize("method,path", sorted(set(ROUTES) - NOBODYS - {("DELETE", "/profiles/{profile_id}/devices/{access_id}")}))
def test_a_family_phone_only_reads(phones, method: str, path: str):
    mine, family = phones
    person = mine.add_person("María")
    medicine = mine("POST", "/medications", person, json=MEDICINE).json()
    mine("POST", "/reminders", person, json={"medication_id": medicine["id"], "time_of_day": "08:00"})
    mine("POST", "/symptoms", person, json={"name": "Mareo"})
    family.redeem(mine.invite(person, "family"))

    response = family(method, url_of(path, person), person, json=ROUTES[method, path])

    assert response.status_code == (200 if method == "GET" else 403)


def test_a_family_phone_cannot_share_nor_remove_phones_but_can_leave(phones):
    mine, family = phones
    person = mine.add_person("María")
    family.redeem(mine.invite(person, "family"))

    assert family("POST", "/invites", json={"profile_id": person, "role": "caregiver"}).status_code == 403
    phones_of = family("GET", f"/profiles/{person}/devices").json()
    owner, itself = (next(item["id"] for item in phones_of if item["is_this_device"] is own) for own in (False, True))
    assert family("DELETE", f"/profiles/{person}/devices/{owner}").status_code == 403
    assert family("DELETE", f"/profiles/{person}/devices/{itself}").status_code == 204
    assert family.people() == []


def test_a_family_phone_sharing_everything_only_shares_looking(phones, client: TestClient):
    mine, family = phones
    family.redeem(mine.invite(mine.add_person("María"), "family"))
    third = Phone(client)

    third.redeem(family.invite())

    assert third.people() == [("María", "family")]


def test_a_code_for_everything_copies_every_person(phones):
    mine, other = phones
    mine.add_person("Yo", "patient")
    mine.add_person("María", "caregiver")

    other.redeem(mine.invite())

    assert other.people() == [("Yo", "patient"), ("María", "caregiver")]


def test_a_second_code_never_takes_permission_away(phones):
    mine, other = phones
    person = mine.add_person("María")
    other.redeem(mine.invite(person, "family"))
    other.redeem(mine.invite(person, "caregiver"))
    other.redeem(mine.invite(person, "family"))

    assert other.people() == [("María", "caregiver")]


def test_an_expired_or_wrong_code_links_nothing(phones):
    mine, other = phones
    code = mine.invite(mine.add_person("María"), "caregiver")
    with database.SessionLocal() as db:
        db.query(Invite).update({"expires_at": utc_now() - timedelta(seconds=1)})
        db.commit()

    assert other.redeem(code).status_code == 410
    assert other.redeem("22222222").status_code == 410
    assert other.people() == []


def test_a_removed_phone_loses_access_and_its_codes(phones, client: TestClient):
    mine, lost = phones
    person = mine.add_person("María")
    lost.redeem(mine.invite(person, "caregiver"))
    codes = [lost.invite(person, "caregiver"), lost.invite()]
    linked = mine("GET", f"/profiles/{person}/devices").json()

    assert mine("DELETE", f"/profiles/{person}/devices/{next(item['id'] for item in linked if not item['is_this_device'])}").status_code == 204

    assert lost("GET", "/medications", person).status_code == 404
    assert [Phone(client).redeem(code).status_code for code in codes] == [410, 410]


def test_the_last_phone_that_manages_a_person_cannot_leave_them_orphan(phones):
    mine, family = phones
    person = mine.add_person("María")
    family.redeem(mine.invite(person, "family"))
    itself = next(item["id"] for item in mine("GET", f"/profiles/{person}/devices").json() if item["is_this_device"])

    assert mine("DELETE", f"/profiles/{person}/devices/{itself}").status_code == 409
    assert mine.people() == [("María", "patient")]


def test_deleting_a_person_removes_everything_for_every_phone(phones):
    mine, other = phones
    person, kept = mine.add_person("María"), mine.add_person("Pedro")
    other.redeem(mine.invite(person, "caregiver"))
    unused = mine.invite(person, "caregiver")
    medicine = mine("POST", "/medications", person, json={**MEDICINE, "stock_quantity": 5}).json()
    reminder = mine("POST", "/reminders", person, json={"medication_id": medicine["id"], "time_of_day": "08:00"}).json()
    mine("POST", f"/reminders/{reminder['id']}/taken", person)
    mine("POST", "/symptoms", person, json={"name": "Mareo"})
    mine("POST", "/medications", kept, json=MEDICINE)

    assert other("DELETE", f"/profiles/{person}").status_code == 204

    assert mine.people() == [("Pedro", "patient")]
    assert other.people() == []
    assert other.redeem(unused).status_code == 410
    with database.engine.connect() as connection:
        left = {table: connection.exec_driver_sql(f"SELECT count(*) FROM {table}").scalar() for table in ("medications", "reminders", "dose_logs", "symptoms", "device_access")}
    # The other person's medicine, and the links of this phone and of the fixture's.
    assert left == {"medications": 1, "reminders": 0, "dose_logs": 0, "symptoms": 0, "device_access": 2}


def test_only_the_hash_of_the_secrets_is_stored(phones):
    mine, _ = phones
    code = mine.invite(mine.add_person("María"), "caregiver")

    with database.SessionLocal() as db:
        stored = [device.token_hash for device in db.query(Device)] + [invite.code_hash for invite in db.query(Invite)]

    assert mine.headers["X-Device-Token"] not in stored and code not in stored
    assert service._hash(code) in stored


def test_the_owner_of_the_server_can_recover_a_person(client: TestClient):
    from app import __main__ as command_line

    assert command_line.invite(None) == "1  Mi perfil"
    phone = Phone(client)

    phone.redeem(command_line.invite(1))

    assert phone.people() == [("Mi perfil", "caregiver")]


def test_two_managing_phones_cannot_remove_each_other_at_once(client: TestClient, monkeypatch):
    """Both read the list before either deletes; the person must keep one phone."""
    from app.modules.access import service

    mine = client.post("/profiles", json={"name": "Rosa", "role": "caregiver"}).json()
    code = client.post("/invites", json={"profile_id": mine["id"], "role": "caregiver"}).json()["code"]
    other = {"X-Device-Token": client.post("/devices").json()["token"]}
    client.post("/invites/redeem", json={"code": code}, headers=other)
    phones = client.get(f"/profiles/{mine['id']}/devices").json()
    ids = {phone["is_this_device"]: phone["id"] for phone in phones}
    read_list, nested = service.list_linked, []

    def list_then_let_the_other_finish(db, profile_id):
        linked = read_list(db, profile_id)
        if not nested:
            nested.append(None)
            nested[0] = client.delete(f"/profiles/{mine['id']}/devices/{ids[True]}", headers=other).status_code
        return linked

    monkeypatch.setattr(service, "list_linked", list_then_let_the_other_finish)
    mine_status = client.delete(f"/profiles/{mine['id']}/devices/{ids[False]}").status_code

    assert (nested[0], mine_status) == (204, 409)

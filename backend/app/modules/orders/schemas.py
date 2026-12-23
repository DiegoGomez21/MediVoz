from typing import Literal

from pydantic import BaseModel, Field, field_validator

from app.modules.medications.schemas import MedicationBase

# A photo of a phone weighs 1 to 4 MB; the total leaves room for a few pages.
MAX_FILE_BASE64 = 12_000_000
MAX_TOTAL_BASE64 = 20_000_000


class OrderFile(BaseModel):
    mime_type: Literal["image/jpeg", "image/png", "image/webp", "application/pdf"]
    data_base64: str = Field(min_length=1, max_length=MAX_FILE_BASE64)


class OrderReadRequest(BaseModel):
    files: list[OrderFile] = Field(min_length=1, max_length=4)
    # Consent from the app's settings: without it the order never leaves the server.
    allow_ai: bool = False

    @field_validator("files")
    @classmethod
    def limit_total_size(cls, value: list[OrderFile]) -> list[OrderFile]:
        if sum(len(file.data_base64) for file in value) > MAX_TOTAL_BASE64:
            raise ValueError("files are too large")
        return value


class OrderMedication(MedicationBase):
    """A medication ready to be saved with POST /medications once the person has checked it."""

    # How to take it, word by word, to compare it with the paper.
    written: str = ""
    needs_review: bool = False
    already_saved: bool = False


class OrderReadResponse(BaseModel):
    medications: list[OrderMedication]

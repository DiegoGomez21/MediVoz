"""MediVoz backend package."""

from app import config

# Before any module reads its settings: MEDIVOZ_CONFIG fills the individual variables.
config.load()

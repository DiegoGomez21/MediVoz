from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.database import get_db
from app.modules.orders import service
from app.modules.orders.schemas import OrderReadRequest, OrderReadResponse


router = APIRouter(prefix="/orders", tags=["orders"])


@router.post("/read", response_model=OrderReadResponse)
def read_order(order_in: OrderReadRequest, db: Session = Depends(get_db)):
    """Reads the medicines of an order. It saves nothing: the app creates each one after the person checks it."""
    try:
        return OrderReadResponse(medications=service.read_order(db, order_in.files, order_in.allow_ai))
    except service.OrderUnavailable:
        raise HTTPException(status_code=503, detail="Ahora no pude leer la orden. Inténtalo de nuevo o agrega las medicinas a mano.")

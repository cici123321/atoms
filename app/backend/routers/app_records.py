"""平台内生成应用的数据接口；不提供跨项目的通用实体路由。"""
from typing import Literal

from core.database import get_db
from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from services.app_records import transact

router = APIRouter(prefix='/api/v1/app-records', tags=['app_records'])


class AppRequest(BaseModel):
    project_id: int = Field(gt=0)
    visitor_id: str = Field(min_length=1, max_length=128)
    collection: str = Field(pattern=r'^[a-zA-Z][a-zA-Z0-9_]{0,63}$')
    action: Literal['list', 'create', 'update', 'remove']
    id: int | None = Field(default=None, gt=0)
    values: dict | None = None


@router.post('/run')
async def run(data: AppRequest, db: AsyncSession = Depends(get_db)):
    return {'result': await transact(db, **data.model_dump())}

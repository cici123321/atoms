"""匿名项目内的记录操作。"""
import json

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from models.app_records import AppRecords
from models.projects import Projects


def unpack(row: AppRecords):
    return {**json.loads(row.payload), 'id': row.id}


async def transact(db: AsyncSession, *, project_id: int, visitor_id: str, collection: str,
                   action: str, id: int | None = None, values: dict | None = None):
    owner = await db.scalar(select(Projects.id).where(
        Projects.id == project_id, Projects.visitor_id == visitor_id))
    if owner is None:
        raise HTTPException(404, '项目不存在或无权访问')
    scope = dict(project_id=project_id, visitor_id=visitor_id, collection=collection)
    query = select(AppRecords).filter_by(**scope)
    if action == 'list':
        rows = await db.scalars(query.order_by(AppRecords.id))
        return [unpack(row) for row in rows]
    if action == 'create':
        row = AppRecords(**scope, payload='{}')
        db.add(row)
    else:
        row = await db.scalar(query.where(AppRecords.id == id).with_for_update())
        if row is None:
            raise HTTPException(404, '记录不存在，请刷新')
        if action == 'remove':
            await db.delete(row)
            await db.commit()
            return {'id': id}
    if action not in ('create', 'update') or not values or 'id' in values:
        raise HTTPException(422, '请提供有效的记录字段，不能指定记录编号')
    payload = json.dumps({**json.loads(row.payload), **values}, ensure_ascii=False, allow_nan=False)
    if len(payload.encode()) > 65536:
        raise HTTPException(413, '单条记录不能超过 64 KB')
    row.payload = payload
    await db.flush()
    result = unpack(row)
    await db.commit()
    return result

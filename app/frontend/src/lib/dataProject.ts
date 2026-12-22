import type { SourceFile } from './sourceFiles';

export const dataGuide = `如果需要保存数据、待办、后台接口或增删改查，必须使用平台内置的 src/records.js（不要输出此文件、后端或配置）。在 src/App.jsx 中 import { useRecords } from './records.js'; 在组件顶层调用 const {items,loading,error,reload,create,update,remove}=useRecords('todos'); 集合名用稳定英文标识，按业务替换。items 是后台读取的数组，每项为 {id:数字,...业务字段}。通过平台提供的数据能力持久化保存，首次打开从后台加载；刷新预览或关闭后重新打开同一项目，沿用原有集合并读取已有数据，不初始化覆盖或清空。await create({title,completed:false}) 新增，await update(id,{completed:true}) 或 update(id,{title}) 修改，await remove(id) 删除，返回布尔成功值。提供可见的新增、列表、编辑、删除和适用的状态切换；展示 loading、error 和重试按钮 onClick={reload}，loading 时禁用提交，成功后才清空输入。不得用模拟数组或本地存储替代，禁止自行请求网络。只输出相对前端目录的 src/... 文件。`;

const records = `import { useCallback, useEffect, useState, useRef } from 'react';

async function request(action, collection, id, values) {
  const body = { action, collection, id, values };
  if (window.parent === window) {
    const response = await fetch('/api/records', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(body)});
    if (!response.ok) throw Error('后台操作失败，请刷新后重试');
    return (await response.json()).result;
  }
  return new Promise((resolve,reject) => {
    const {port1,port2} = new MessageChannel();
    const timer = setTimeout(() => {port1.close();reject(Error('请求超时，请刷新确认结果'));},25000);
    port1.onmessage = ({data}) => {
      clearTimeout(timer);
      port1.close();
      if (data.error) reject(Error(data.error)); else resolve(data.result);
    };
    window.parent.postMessage({type:'demo:records',...body},'*',[port2]);
  });
}

export function useRecords(collection) {
  const [items,setItems] = useState([]);
  const [loading,setLoading] = useState(true);
  const [error,setError] = useState('');
  const running = useRef(false);
  const version = useRef(0);
  const run = useCallback(async (action,id,values) => {
    if (running.current) return false;
    running.current=true;
    const token=++version.current;
    setLoading(true);
    setError('');
    try {
      const result=await request(action,collection,id,values);
      if (version.current!==token) return false;
      setItems(old => {
        if (action==='list') return result;
        if (action==='create') return [...old,result];
        if (action==='remove') return old.filter(row=>row.id!==id);
        return old.map(row=>row.id===id ? result : row);
      });
      return true;
    } catch (e) {
      if (version.current===token) setError(e.message || '数据操作失败');
      return false;
    } finally {
      if (version.current===token) {running.current=false;setLoading(false);}
    }
  },[collection]);
  useEffect(()=>{
    setItems([]);
    run('list');
    return ()=>{version.current++;running.current=false;};
  },[run]);
  return {items,loading,error,reload:()=>run('list'),create:values=>run('create',undefined,values),
    update:(id,values)=>run('update',id,values),remove:id=>run('remove',id)};
}`;

const server = `"""独立部署版：一个应用使用一个 SQLite 文件。"""
import json
import sqlite3
from contextlib import closing
from pathlib import Path
from typing import Literal
from fastapi import FastAPI, HTTPException
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

base = Path(__file__).resolve().parent
app = FastAPI()

class Request(BaseModel):
    action: Literal['list', 'create', 'update', 'remove']
    collection: str = Field(pattern=r'^[a-zA-Z][a-zA-Z0-9_]{0,63}$')
    id: int | None = None
    values: dict | None = None

@app.post('/api/records')
def records(r: Request):
    with closing(sqlite3.connect(base / 'records.sqlite3')) as db, db:
        db.execute('CREATE TABLE IF NOT EXISTS records (id INTEGER PRIMARY KEY AUTOINCREMENT, collection TEXT, payload TEXT)')
        if r.action == 'list':
            rows = db.execute('SELECT id,payload FROM records WHERE collection=? ORDER BY id', (r.collection,))
            return {'result': [{**json.loads(text),'id':key} for key,text in rows]}
        db.execute('BEGIN IMMEDIATE')
        data = {}
        key = r.id
        if r.action != 'create':
            row = db.execute('SELECT payload FROM records WHERE id=? AND collection=?', (key,r.collection)).fetchone()
            if not row:
                raise HTTPException(404,'记录不存在')
            if r.action == 'remove':
                db.execute('DELETE FROM records WHERE id=? AND collection=?',(key,r.collection))
                return {'result': {'id':key}}
            data = json.loads(row[0])
        if not r.values or 'id' in r.values:
            raise HTTPException(422,'记录内容无效')
        data.update(r.values)
        text = json.dumps(data,ensure_ascii=False,allow_nan=False)
        if len(text.encode()) > 65536:
            raise HTTPException(413,'记录过大')
        if r.action == 'create':
            key = db.execute('INSERT INTO records(collection,payload) VALUES(?,?)',(r.collection,text)).lastrowid
        else:
            db.execute('UPDATE records SET payload=? WHERE id=? AND collection=?',(text,key,r.collection))
        return {'result': {**data,'id':key}}

app.mount('/',StaticFiles(directory=base.parent / 'frontend' / 'dist',html=True,check_dir=False),name='frontend')
`;

const backend = [
  {path:'backend/main.py', content:server},
  {path:'backend/requirements.txt', content:'fastapi>=0.115,<1\nuvicorn>=0.30,<1\n'},
  {path:'README.md',content:`# 本地运行\n\n需要 Node.js 20+ 和 Python 3.11+。在工程根目录依次运行：\n\n    cd frontend\n    npm install\n    npm run build\n    cd ../backend\n    python -m pip install -r requirements.txt\n    python -m uvicorn main:app\n\n浏览器打开 http://127.0.0.1:8000 。单机版数据保存在 backend/records.sqlite3，不包含平台云端数据。此单机版没有登录隔离，仅用于本地个人运行。`},
];
export const isSplit = (files: SourceFile[]) => files.some(file => file.path === 'frontend/src/App.jsx');
export const frontendOnly = (files: SourceFile[]) => files.filter(file => file.path.startsWith('frontend/')).map(file => ({...file,path:file.path.slice(9)}));
export function splitProject(files: SourceFile[]) {
  return [...files.map(file => ({...file,path:'frontend/'+file.path})), ...backend.map(file=>({...file}))];
}
export const clientModule = {path:'src/records.js',content:records};

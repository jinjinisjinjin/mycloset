import { useEffect,useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { damagedStorageKeys } from '@/lib/storageIntegrity';
export default function StorageIntegrityNotice(){
 const [count,setCount]=useState(()=>damagedStorageKeys().length),navigate=useNavigate();
 useEffect(()=>{const update=()=>setCount(damagedStorageKeys().length);window.addEventListener('storage-integrity-changed',update);return()=>window.removeEventListener('storage-integrity-changed',update);},[]);
 if(!count)return null;
 return <div role="alert" className="sticky top-0 z-50 bg-amber-50 text-amber-950 px-4 py-3 text-sm shadow"><p>检测到本机数据异常，已保留原始内容并暂停写入和自动同步。</p><button className="underline mt-1" onClick={()=>navigate('/settings/backup')}>查看备份与恢复</button></div>;
}

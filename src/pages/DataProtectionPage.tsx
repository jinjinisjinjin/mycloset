import { listRecoverySnapshots,restoreRecoverySnapshot } from "@/lib/recoveryJournal";
import { useRef,useState,useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { currentBackupOwner,createFullBackup,readFullBackup,restoreFullBackup,saveBackupFile,exportDamagedData } from '@/lib/dataBackup';
import type { DecodedBackup } from '@/lib/backupFormat';
import { damagedStorageKeys } from '@/lib/storageIntegrity';
import { recordDiagnostic, type DiagnosticCode } from '@/lib/diagnostics';

export default function DataProtectionPage(){
 const navigate=useNavigate(),input=useRef<HTMLInputElement>(null);
 const [confirmation,setConfirmation]=useState('');
 const [password,setPassword]=useState(''),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[preview,setPreview]=useState<DecodedBackup|null>(null);
 const run=async(action:()=>Promise<void>,failure?:DiagnosticCode)=>{if(busy)return;setBusy(true);setMessage('');try{await action();}catch(error){if(failure)recordDiagnostic(failure);setMessage(error instanceof Error?error.message:'未完成，请重试');}finally{setBusy(false);}};
 const [recovery,setRecovery]=useState<{id:string;createdAt:string}[]>([]);
 useEffect(()=>{let cancelled=false;void currentBackupOwner().then(async owner=>{const entries=await listRecoverySnapshots(owner);if(!cancelled)setRecovery(entries);}).catch(()=>{});return()=>{cancelled=true;};},[]);
 const exportBackup=()=>run(async()=>{
  if(password!==confirmation)throw new Error("两次输入的备份密码不一致");
  recordDiagnostic('BACKUP_EXPORT_STARTED');
  const bytes=await createFullBackup(password,setMessage);
  const saved=await saveBackupFile(bytes,'穿什么呀备份-'+new Date().toLocaleDateString('sv-SE')+'.csybackup');
  recordDiagnostic(saved?'BACKUP_EXPORT_COMPLETE':'BACKUP_EXPORT_CANCELLED');
  setMessage(saved?'备份已保存。请妥善保管文件和备份密码。':'已取消保存，本机数据未改变');if(saved){setPassword('');setConfirmation('');}
 },'BACKUP_EXPORT_FAILED');
 return <div className="app-page app-bottom-space px-4 pt-4 bg-[#F7F7F7]">
  {busy&&<div role="alert" className="fixed inset-0 z-[100] bg-white/95 flex items-center justify-center p-6 text-center"><p>{message||"正在处理，请稍候…"}</p></div>}
  <div className="flex items-center gap-4 mb-4"><button disabled={busy} onClick={()=>navigate('/settings')}>返回</button><h1 className="text-base font-semibold">数据与备份</h1></div>
  <div className="bg-white rounded-xl p-4 space-y-3">
   <p className="text-sm">独立备份包含衣物图片、穿搭记录、收藏、个人资料和自定义分类等设置。备份不会包含登录密码或登录凭证。账号备份请在原账号内恢复。</p>
   <p className="text-xs text-muted-foreground">请将文件保存在应用外，并妥善保管备份密码。忘记备份密码将无法恢复文件。备份保存的是应用内留存的图片。</p>
   <label className="block text-sm" htmlFor="backup-password">备份密码（与登录密码分别管理）</label>
   <input id="backup-password" type="password" autoComplete="new-password" value={password} maxLength={128} disabled={busy} onChange={e=>setPassword(e.target.value)} placeholder="8至128位，用于加密或打开备份" className="border rounded-lg px-3 py-3 w-full"/>
   <label className="block text-sm" htmlFor="backup-confirmation">再次输入备份密码（仅导出时需要）</label>
   <input id="backup-confirmation" type="password" autoComplete="new-password" value={confirmation} maxLength={128} disabled={busy} onChange={e=>setConfirmation(e.target.value)} className="border rounded-lg px-3 py-3 w-full"/>
   <button disabled={busy||password.length<8} onClick={exportBackup} className="w-full py-3 rounded-lg bg-primary text-primary-foreground disabled:opacity-50">导出加密备份</button>
   <button disabled={busy||password.length<8} onClick={()=>input.current?.click()} className="w-full py-3 rounded-lg border disabled:opacity-50">选择备份文件</button>
   <input ref={input} aria-label="备份文件" type="file" accept=".csybackup,application/octet-stream" className="hidden" onChange={e=>{
    const file=e.target.files?.[0];e.target.value='';if(file)void run(async()=>{setMessage('正在解密并检查文件');const decoded=await readFullBackup(file,password);setPreview(decoded);setMessage('文件校验通过，请核对下方内容后确认恢复');},'BACKUP_CHECK_FAILED');
   }}/>
   {damagedStorageKeys().length>0&&<button disabled={busy||password.length<8} onClick={()=>run(async()=>{
    const bytes=await exportDamagedData(password);const saved=await saveBackupFile(bytes,'穿什么呀异常原始数据.csybackup');setMessage(saved?'异常原始数据已加密保存，请保留此文件用于恢复检查。它不是可直接导入的完整备份。':'已取消保存');
   })} className="w-full py-3 rounded-lg border">导出异常原始数据</button>}
  </div>
  {preview&&<div className="bg-white rounded-xl p-4 mt-3 space-y-3">
   <p className="font-medium">备份内容</p><p className="text-sm">衣物 {preview.data.wardrobe.length} 件 · 穿搭 {preview.data.outfits.length} 条 · 收藏 {preview.data.favorites.length} 套 · 图片 {preview.images.size} 张</p>
   <p className="text-xs text-muted-foreground">恢复将补回缺失记录；同一条记录优先保留本机数据。恢复前会自动保留本机原始记录，图片也会先完整写入。</p>
   <button disabled={busy} onClick={()=>run(async()=>{recordDiagnostic('BACKUP_IMPORT_STARTED');setMessage('正在恢复，请保持应用打开');await restoreFullBackup(preview);recordDiagnostic('BACKUP_IMPORT_COMPLETE');setPassword('');setPreview(null);setMessage('恢复完成，正在重新打开衣橱');window.location.hash='#/wardrobe';window.location.reload();},'BACKUP_IMPORT_FAILED')} className="w-full py-3 bg-primary text-primary-foreground rounded-lg">确认合并恢复</button>
   <button disabled={busy} onClick={()=>setPreview(null)} className="w-full py-2">取消</button>
  </div>}
  {recovery.length>0&&<div className="bg-white rounded-xl p-4 mt-3 space-y-2"><p className="text-sm font-medium">恢复前的本机记录</p><p className="text-xs text-muted-foreground">可补回恢复前保存的缺失记录。当前记录和云端已有内容会保留。</p>{recovery.slice(0,3).map(entry=><button key={entry.id} disabled={busy} className="block text-sm underline" onClick={()=>run(async()=>{await restoreRecoverySnapshot(entry.id,await currentBackupOwner(),true);window.location.reload();})}>补回 {new Date(entry.createdAt).toLocaleString()} 保存的记录</button>)}</div>}
  {message&&<p role="status" className="mt-4 text-sm break-words">{message}</p>}
 </div>;
}

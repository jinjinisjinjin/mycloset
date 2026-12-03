import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronLeft } from 'lucide-react';
import { FEEDBACK_EMAIL } from '@/lib/appInfo';
import { clearDiagnosticEvents } from '@/lib/diagnostics';
import { createDiagnosticReport, feedbackDraft, saveDiagnosticReport } from '@/lib/diagnosticReport';

export default function FeedbackPage() {
  const navigate = useNavigate();
  const [description, setDescription] = useState('');
  const [includeReport, setIncludeReport] = useState(false);
  const [report, setReport] = useState(createDiagnosticReport);
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);
  const refresh = () => setReport(createDiagnosticReport());
  const copy = async (text: string, success: string) => {
    try { await navigator.clipboard.writeText(text); setMessage(success); }
    catch { setMessage('复制未完成，可长按下方文字手动复制'); }
  };
  const save = async () => {
    if (saving) return;
    setSaving(true); setMessage('');
    try {
      const latest = createDiagnosticReport(); setReport(latest);
      setMessage(await saveDiagnosticReport(latest) ? '排查信息已保存，可由你选择作为邮件附件发送' : '已取消保存');
    } catch { setMessage('排查信息未能保存，请重试或使用复制'); }
    finally { setSaving(false); }
  };

  return <div className="app-page app-bottom-space px-4 pt-4 bg-[#F7F7F7]">
    <div className="flex items-center gap-3 mb-4">
      <button aria-label="返回个人中心" onClick={() => navigate('/profile')} className="p-2 bg-white rounded-full"><ChevronLeft size={18}/></button>
      <h1 className="text-base font-semibold">帮助与反馈</h1>
    </div>
    <section className="bg-white rounded-xl p-4 space-y-3">
      <p className="text-sm">遇到问题时，可以描述操作步骤并通过邮件反馈给开发者。</p>
      <label className="block text-sm" htmlFor="feedback-description">问题与操作步骤</label>
      <textarea id="feedback-description" maxLength={1000} rows={4} value={description}
        onChange={event => setDescription(event.target.value)}
        placeholder="例如：收藏一套搭配后，重新打开没有显示"
        className="border rounded-lg px-3 py-3 w-full text-sm"/>
      <label className="flex gap-2 items-start text-sm">
        <input type="checkbox" checked={includeReport} onChange={event => { setIncludeReport(event.target.checked); refresh(); }} className="mt-1"/>
        附带下方排查信息
      </label>
      <a href={feedbackDraft(description, includeReport ? report : undefined)}
        onClick={event => { if (!description.trim()) { event.preventDefault(); setMessage('请先简单描述遇到的问题'); } }}
        className="block text-center rounded-lg py-3 bg-primary text-primary-foreground text-sm">打开邮件草稿</a>
      <p className="text-xs text-muted-foreground">邮件将交给你确认和发送。如无法打开邮件应用，可复制邮箱手动反馈。</p>
      <p className="text-sm select-all break-all">{FEEDBACK_EMAIL}</p>
      <button onClick={() => copy(FEEDBACK_EMAIL, '反馈邮箱已复制')} className="text-sm underline">复制反馈邮箱</button>
    </section>
    <section className="bg-white rounded-xl p-4 mt-3 space-y-3">
      <h2 className="text-sm font-medium">排查信息</h2>
      <p className="text-xs text-muted-foreground">包含版本、系统联网状态、本机记录数量及最近问题类型和时间。不包含手机号、密码、验证码、登录凭证、衣物内容或图片。</p>
      <p className="text-xs text-muted-foreground">问题记录仅保留在本机，最多保存最近7天100条；不会自动上传。本机数量和联网状态不代表云端同步已成功。</p>
      <details><summary className="text-sm cursor-pointer">查看排查信息</summary>
        <textarea aria-label="排查信息" readOnly rows={10} value={report} className="border rounded-lg p-3 w-full mt-2 text-xs"/>
      </details>
      <div className="flex flex-wrap gap-x-4 gap-y-3 text-sm">
        <button onClick={refresh} className="underline">刷新信息</button>
        <button onClick={() => copy(report, '排查信息已复制')} className="underline">复制排查信息</button>
        <button disabled={saving} onClick={save} className="underline disabled:opacity-50">{saving ? '保存中…' : '导出排查信息'}</button>
        <button onClick={() => {
          const cleared = clearDiagnosticEvents(); refresh();
          setMessage(cleared ? '本机问题记录已清除，衣橱数据不受影响' : '未能清除问题记录，请稍后重试');
        }} className="underline">清除本机问题记录</button>
      </div>
    </section>
    {message && <p role="status" className="text-sm mt-4 break-words">{message}</p>}
  </div>;
}

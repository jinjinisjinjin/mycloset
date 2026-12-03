import { recoverInterruptedImport } from "./lib/recoveryJournal";
import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import "./index.css";
import { startDiagnosticCapture } from './lib/diagnostics';

const stopDiagnostics = startDiagnosticCapture();
if (import.meta.hot) import.meta.hot.dispose(stopDiagnostics);

const root=createRoot(document.getElementById("root")!);
async function start(){
  try { await recoverInterruptedImport(); root.render(<App />); }
  catch { root.render(<main style={{padding:24}}><p>上次恢复未完成，原始记录已保留。请先清理手机存储空间，再重试恢复。</p><button onClick={()=>{void start();}}>重试恢复</button></main>); }
}
void start();

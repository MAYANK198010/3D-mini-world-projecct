import { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
type InstallEvent = Event & { prompt(): Promise<void>; userChoice: Promise<{ outcome: string }> };
let pending: InstallEvent | null = null;
window.addEventListener('beforeinstallprompt', event => { event.preventDefault(); pending = event as InstallEvent; });
const standalone = () => window.matchMedia('(display-mode: standalone)').matches || Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
export function InstallGameButton() {
 const [installed, setInstalled] = useState(standalone);
 const [help, setHelp] = useState(false);
 useEffect(() => {
  const done = () => { pending = null; setInstalled(true); setHelp(false); };
  window.addEventListener('appinstalled', done);
  return () => window.removeEventListener('appinstalled', done);
 }, []);
 if (installed) return null;
 const install = async () => {
  if (!pending) { setHelp(true); return; }
  const event = pending; pending = null;
  try { await event.prompt(); const choice = await event.userChoice; if (choice.outcome === 'accepted') setHelp(false); }
  catch { setHelp(true); }
 };
 return <div className="flex flex-col gap-2">
  <button type="button" onClick={install} className="px-5 py-3 rounded-xl border border-emerald-400/60 bg-slate-900/90 text-emerald-300 font-bold text-sm flex items-center gap-2 cursor-pointer hover:bg-slate-800"><Download className="w-4 h-4" /> DOWNLOAD GAME</button>
  {help && <div role="status" className="max-w-xs rounded-lg bg-slate-900 p-3 text-xs text-slate-200">Install using your browser menu: Chrome or Edge → Install app / Add to Home screen. On iPhone or iPad, open Safari → Share → Add to Home Screen. <button type="button" onClick={() => setHelp(false)} className="block mt-2 underline">Close</button></div>}
 </div>;
}
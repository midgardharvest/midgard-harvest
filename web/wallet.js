// Pick the wallet to use. Every wallet extension in the browser announces itself (EIP-6963), so the player chooses
// MetaMask, Rabby, OKX, Phantom… instead of whichever one grabbed window.ethereum. The choice is remembered.
const found = new Map();
addEventListener("eip6963:announceProvider", (e) => { const d = e.detail; if (d?.info && d?.provider) found.set(d.info.uuid || d.info.rdns || d.info.name, d); });
dispatchEvent(new Event("eip6963:requestProvider"));
const KEY = "mh-wallet";
let current = null;

/** Every wallet available in this browser: announced ones first, the plain injected one if nothing announced. */
export async function listWallets() {
  dispatchEvent(new Event("eip6963:requestProvider"));
  await new Promise((r) => setTimeout(r, 250));
  const list = [...found.values()].map((d) => ({ id: d.info.rdns || d.info.uuid, name: d.info.name, icon: d.info.icon, provider: d.provider }));
  if (!list.length && window.ethereum) {
    const e = window.ethereum, name = e.isRabby ? "Rabby" : e.isOkxWallet || e.isOKExWallet ? "OKX Wallet" : e.isCoinbaseWallet ? "Coinbase Wallet" : e.isMetaMask ? "MetaMask" : "Browser wallet";
    list.push({ id: "injected", name, icon: null, provider: e });
  }
  return list;
}
const remembered = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
const remember = (id) => { try { id ? localStorage.setItem(KEY, id) : localStorage.removeItem(KEY); } catch {} };

/** The wallet in use; asks the player to choose when there is more than one and none was chosen yet (or `force`). */
export async function getWallet({ force = false, ask = false } = {}) {
  if (current && !force) return current;
  const list = await listWallets();
  if (!list.length) throw new Error("No wallet found in this browser. Install MetaMask, Rabby or OKX Wallet, or open this page inside your wallet app.");
  const saved = !force && list.find((w) => w.id === remembered());
  if (saved) return (current = saved);
  if (list.length === 1 && !ask) { remember(list[0].id); return (current = list[0]); }   // only one wallet: nothing to choose
  const pick = await chooser(list);
  remember(pick.id); return (current = pick);
}
/** Opens the wallet's own account picker (MetaMask, Rabby, OKX…) so the user chooses the account, then returns it. */
export async function pickAccount(provider) {
  try { await provider.request({ method: "wallet_requestPermissions", params: [{ eth_accounts: {} }] }); } catch (e) { if (e?.code === 4001) throw e; }
  const [a] = await provider.request({ method: "eth_requestAccounts" });
  if (!a) throw new Error("The wallet gave no account.");
  return a;
}
export function forgetWallet() { current = null; remember(null); }
export const walletName = () => current?.name || "";

// ---------- the chooser ----------
function chooser(list) {
  return new Promise((resolve, reject) => {
    const esc = (x) => String(x).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
    const box = document.createElement("div");
    box.id = "walletPick";
    box.innerHTML = `<style>
      #walletPick{position:fixed;inset:0;z-index:1000;background:rgba(14,12,30,.62);display:flex;align-items:center;justify-content:center;padding:16px}
      #walletPick .card{background:#fff8ec;border-radius:22px;box-shadow:0 18px 50px rgba(0,0,0,.35);padding:18px;width:min(380px,100%);font-family:Fredoka,Nunito,system-ui,sans-serif}
      #walletPick h3{margin:0 0 4px;font-size:21px;color:#4a2a6a}#walletPick p{margin:0 0 12px;font:600 14px Nunito,system-ui,sans-serif;color:#6c5a7a}
      #walletPick button.w{appearance:none;border:3px solid #ead9b8;background:#fff;border-radius:16px;width:100%;display:flex;align-items:center;gap:12px;padding:10px 12px;margin-top:8px;cursor:pointer;font:700 16px Fredoka,Nunito,sans-serif;color:#3b2a4a;text-align:left}
      #walletPick button.w:hover{border-color:#ffb547;background:#fff3d6}
      #walletPick button.w img,#walletPick button.w span.i{width:34px;height:34px;border-radius:9px;flex:none;object-fit:contain;background:#f6ead2;display:flex;align-items:center;justify-content:center}
      #walletPick .x{appearance:none;border:0;background:none;margin-top:12px;width:100%;font:700 14px Fredoka,sans-serif;color:#9a8aa6;cursor:pointer}
    </style><div class="card" role="dialog" aria-label="Choose a wallet"><h3>Choose a wallet</h3><p>Pick the wallet you want to use here.</p>
      ${list.map((w, i) => `<button class="w" data-i="${i}">${w.icon ? `<img src="${esc(w.icon)}" alt="">` : `<span class="i">👛</span>`}${esc(w.name)}</button>`).join("")}
      <button class="x" data-x>Cancel</button></div>`;
    document.body.appendChild(box);
    box.addEventListener("click", (e) => {
      const b = e.target.closest("[data-i]"); if (b) { box.remove(); return resolve(list[+b.dataset.i]); }
      if (e.target.closest("[data-x]") || e.target === box) { box.remove(); reject(Object.assign(new Error("Cancelled."), { code: 4001 })); }
    });
  });
}

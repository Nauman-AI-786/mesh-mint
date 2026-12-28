import config from "./config.js";
export const enabled = !!(config.supabaseUrl && config.supabaseKey);
let client;
export async function db() {
  if (!client) client = (await import("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm")).createClient(config.supabaseUrl, config.supabaseKey);
  return client;
}
function notice(text) {
  let box = document.getElementById("gate");
  if (!box) { box = document.createElement("div"); box.id = "gate"; box.setAttribute("role", "alert"); document.body.append(box); }
  box.innerHTML = '<p></p><a href="account.html" target="_blank">Open account</a> <button>Close</button>';
  box.querySelector("p").textContent = text;
  box.querySelector("button").onclick = () => box.remove();
}
if (enabled) {
  const click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    if (!this.download) return click.call(this);
    const name = this.download, file = fetch(this.href).then(r => r.blob()); // taken now, before the page revokes the link
    (async () => {
      const s = await db(), { data: { session } } = await s.auth.getSession();
      if (!session) return notice("Log in to download. Your first download is free. Keep this tab open, then press download again.");
      const { data, error } = await s.rpc("use_download");
      if (error) return notice("Could not check your plan. Check your connection and try again.");
      if (!data) return notice("You have used your free download. Upgrade on the account page, then press download again.");
      const a = document.createElement("a"); a.href = URL.createObjectURL(await file); a.download = name; click.call(a);
      setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    })().catch(() => notice("Could not check your plan. Please try again."));
  };
}

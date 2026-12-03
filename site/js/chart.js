import { fetchChart } from "./data.js";

const LWC = "https://unpkg.com/lightweight-charts@4.1.3/dist/lightweight-charts.standalone.production.js";

let lwcPromise = null;
function loadLWC() {
  if (lwcPromise) return lwcPromise;
  lwcPromise = new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = LWC; s.onload = () => resolve(window.LightweightCharts); s.onerror = reject;
    document.head.appendChild(s);
  });
  return lwcPromise;
}

export async function openChart(symbol, overlays) {
  const data = await fetchChart(symbol);
  const back = document.createElement("div");
  back.className = "modal-backdrop";
  back.innerHTML = `<div class="modal" style="max-width:720px">
    <h2>${symbol}</h2>
    <div id="chartBox" style="height:360px"></div>
    <div class="muted" id="chartNote" style="font-family:'DM Mono';font-size:11px;margin-top:8px"></div>
    <button data-done="1">Close</button></div>`;
  document.body.appendChild(back);
  back.addEventListener("click", (e) => {
    if (e.target.getAttribute("data-done") !== null || e.target === back) document.body.removeChild(back);
  });
  if (!data) { back.querySelector("#chartBox").innerHTML = "<div class='muted'>No chart data.</div>"; return; }

  const LWClib = await loadLWC();
  const chart = LWClib.createChart(back.querySelector("#chartBox"), {
    height: 360, layout: { background: { color: "#fffdf6" }, textColor: "#141210" },
    grid: { horzLines: { color: "#eee4cc" }, vertLines: { color: "#eee4cc" } },
  });
  const candles = chart.addCandlestickSeries({
    upColor: "#14b268", downColor: "#ff5338", wickUpColor: "#14b268", wickDownColor: "#ff5338", borderVisible: false });
  candles.setData(data.bars.map((b) => ({ time: b.date, open: b.open, high: b.high, low: b.low, close: b.close })));

  if (overlays.includes("supertrend")) {
    const st = chart.addLineSeries({ color: "#2f6bff", lineWidth: 2 });
    st.setData(data.supertrend.filter((p) => p.value != null).map((p) => ({ time: p.date, value: p.value })));
  }
  if (overlays.includes("trend_200d")) {
    const sma = chart.addLineSeries({ color: "#c7901d", lineWidth: 2 });
    sma.setData(data.sma200.filter((p) => p.value != null).map((p) => ({ time: p.date, value: p.value })));
  }
  if (overlays.includes("adx")) {
    const last = [...data.adx].reverse().find((p) => p.adx != null);
    back.querySelector("#chartNote").textContent =
      last ? `ADX ${Math.round(last.adx)} (+DI ${Math.round(last.plus_di)} / −DI ${Math.round(last.minus_di)})` : "";
  }
  chart.timeScale().fitContent();
}

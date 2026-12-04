import { saveProfile } from "./auth.js";

const INDICATORS = [
  ["supertrend", "Supertrend",
    "A trend-following line that flips sides of the price. Price above the line = bullish, below = bearish."],
  ["trend_200d", "200-day trend",
    "Price versus its 200-day average — the classic long-term filter. Above it = long-term uptrend."],
  ["adx", "ADX (14)",
    "Measures how strong a trend is, not its direction. A high reading means the move is decisive and worth trusting."],
];
const METHODS = [
  ["all", "All must agree",
    "Only call BUY or SELL when every chosen indicator points the same way. Fewest signals, highest conviction."],
  ["majority", "Majority",
    "Go with whatever most of your chosen indicators say. An even split means no verdict."],
  ["tiebreak", "Tie-break with the 3rd",
    "On a bull-vs-bear tie, consult the indicator(s) you didn't pick to break the deadlock."],
];

function modal(innerHTML) {
  return new Promise((resolve) => {
    const back = document.createElement("div");
    back.className = "modal-backdrop";
    back.innerHTML = `<div class="modal">${innerHTML}</div>`;
    document.body.appendChild(back);
    back.addEventListener("click", (e) => {
      const act = e.target.getAttribute("data-done");
      if (act === null) return;
      const checked = [...back.querySelectorAll("input:checked")].map((i) => i.value);
      const radio = back.querySelector("input[type=radio]:checked");
      document.body.removeChild(back);
      resolve({ checked, radio: radio ? radio.value : null });
    });
  });
}

function stepHtml(n, title, sub, body, btn) {
  return `<div class="step">Step ${n} / 3</div>
    <h2>${title}</h2>
    <p class="sub">${sub}</p>
    ${body}
    <button data-done="1">${btn}</button>`;
}

function checkboxList(name, items, preselect) {
  return items.map(([val, label, desc]) =>
    `<label class="opt"><input type="checkbox" name="${name}" value="${val}"
       ${preselect.includes(val) ? "checked" : ""}>
       <span class="optbody"><span class="optlabel">${label}</span>
       <span class="optdesc">${desc}</span></span></label>`).join("");
}
function radioList(name, items, selected) {
  return items.map(([val, label, desc]) =>
    `<label class="opt"><input type="radio" name="${name}" value="${val}"
       ${val === selected ? "checked" : ""}>
       <span class="optbody"><span class="optlabel">${label}</span>
       <span class="optdesc">${desc}</span></span></label>`).join("");
}

async function flow(current) {
  const p1 = await modal(stepHtml(1,
    "Which indicators show on the chart?",
    "These draw onto each stock's price chart so you can see what the signals are based on. They don't affect your BUY / SELL calls — pick whatever you'd like to see.",
    checkboxList("ov", INDICATORS, current.chart_overlays), "Next →"));
  const p2 = await modal(stepHtml(2,
    "Which indicators decide your BUY / SELL?",
    "Your verdict is computed right here in your browser from just these. Choose the ones you trust to make the call.",
    checkboxList("di", INDICATORS, current.decision_indicators), "Next →"));
  const p3 = await modal(stepHtml(3,
    "How should they combine?",
    "When your chosen indicators don't all point the same way, this decides what verdict you get.",
    radioList("cm", METHODS, current.combine_method), "Done ✓"));
  return {
    chart_overlays: p1.checked.length ? p1.checked : current.chart_overlays,
    decision_indicators: p2.checked.length ? p2.checked : current.decision_indicators,
    combine_method: p3.radio || current.combine_method,
  };
}

const DEFAULTS = {
  chart_overlays: ["supertrend", "trend_200d", "adx"],
  decision_indicators: ["supertrend", "trend_200d", "adx"],
  combine_method: "all",
};

export async function runOnboarding(userId, profile) {
  const current = profile || DEFAULTS;
  if (profile && profile.onboarded) return current;
  const prefs = await flow(current);
  await saveProfile(userId, { ...prefs, onboarded: true });
  return prefs;
}

export async function openSettings(userId, profile) {
  const prefs = await flow(profile || DEFAULTS);
  await saveProfile(userId, { ...prefs, onboarded: true });
  return prefs;
}

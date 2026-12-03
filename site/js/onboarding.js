import { saveProfile } from "./auth.js";

const INDICATORS = [
  ["supertrend", "Supertrend"],
  ["trend_200d", "200-day trend"],
  ["adx", "ADX"],
];
const METHODS = [
  ["all", "All must agree"],
  ["majority", "Majority"],
  ["tiebreak", "Tie-break with the 3rd"],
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

function checkboxList(name, items, preselect) {
  return items.map(([val, label]) =>
    `<label class="opt"><input type="checkbox" name="${name}" value="${val}"
       ${preselect.includes(val) ? "checked" : ""}> ${label}</label>`).join("");
}
function radioList(name, items, selected) {
  return items.map(([val, label]) =>
    `<label class="opt"><input type="radio" name="${name}" value="${val}"
       ${val === selected ? "checked" : ""}> ${label}</label>`).join("");
}

async function flow(current) {
  const p1 = await modal(
    `<h2>Which indicators to show on the chart?</h2>
     ${checkboxList("ov", INDICATORS, current.chart_overlays)}
     <button data-done="1">Next</button>`);
  const p2 = await modal(
    `<h2>Which indicators decide your BUY / SELL?</h2>
     ${checkboxList("di", INDICATORS, current.decision_indicators)}
     <button data-done="1">Next</button>`);
  const p3 = await modal(
    `<h2>How should they combine?</h2>
     ${radioList("cm", METHODS, current.combine_method)}
     <button data-done="1">Done</button>`);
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

"use strict";
const button = document.querySelector("#start");
const statusLine = document.querySelector("#status");
const meter = document.querySelector("#meter");
const english = !navigator.language.startsWith("ko");
const label = (ko, en) => english ? en : ko;
const mb = n => (n / 1e6).toFixed(1);
if (english) {
  document.documentElement.lang = "en";
  document.title = "NADIR Observatory";
  button.textContent = "Start exploring";
  statusLine.textContent = "Explore six regions at your own pace.";
  document.querySelector("#note").textContent = "Use desktop Chrome. The first download and scene setup may take several minutes. Press P in the game to select English.";
  meter.setAttribute("aria-label", "Game download");
}

async function request(file, cache) {
  const response = await fetch(file, { cache, signal: AbortSignal.timeout(120000) });
  if (!response.ok) throw Error(file + " " + response.status);
  return response;
}
async function loadPart(id, size) {
  for (const cache of ["force-cache", "reload"]) {
    try {
      const res = await request("data/" + id + ".bin", cache);
      const bytes = await res.arrayBuffer();
      const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
      const hex = Array.from(digest, n => n.toString(16).padStart(2, "0")).join("");
      if (bytes.byteLength !== size || hex !== id) throw Error("Damaged part " + id);
      return new Blob([bytes]);
    } catch (error) {
      if (cache === "reload") throw error;
    }
  }
}

// Cache compressed files by content, then decompress one at a time. No giant JS string.
async function assemble(manifest) {
  const { parts, sizes, total, bytes } = manifest;
  if (manifest.version !== 1 || !parts.length || parts.some(id => !/^[0-9a-f]{64}$/.test(id) || !sizes[id]))
    throw Error("Invalid manifest");
  const pending = [...new Set(parts)];
  const data = new Map();
  meter.max = total;
  let stopped = false;
  async function download() {
    while (!stopped && pending.length) {
      const id = pending.shift();
      const blob = await loadPart(id, sizes[id]);
      if (stopped) return;
      data.set(id, blob);
      meter.value += blob.size;
      statusLine.textContent = label("다운로드 중 ", "Downloading ") + mb(meter.value) + " / " + mb(total) + " MB";
    }
  }
  try {
    await Promise.all([download(), download(), download()]);
  } finally { stopped = true; }
  if (meter.value !== total) throw Error("Invalid total");
  statusLine.textContent = label("탐사 자료 압축을 푸는 중…", "Unpacking the game…");
  meter.removeAttribute("value");
  const stream = new TransformStream();
  const result = new Response(stream.readable, {headers:{"Content-Type":"text/html;charset=utf-8"}}).blob();
  const write = async () => {
    for (const id of parts)
      await data.get(id).stream().pipeThrough(new DecompressionStream("gzip")).pipeTo(stream.writable, {preventClose:true});
    await stream.writable.close();
  };
  const [game] = await Promise.all([result, write()]);
  if (game.size !== bytes) throw Error("Incomplete game");
  return game;
}

async function launch() {
  button.hidden = true;
  meter.hidden = false;
  meter.value = 0;
  statusLine.textContent = label("탐사 자료 확인 중…", "Checking game data…");
  try {
    const manifest = await (await request("manifest.json", "no-store")).json();
    const blob = await assemble(manifest);
    const frame = document.createElement("iframe");
    frame.title = "NADIR";
    frame.allow = "fullscreen";
    frame.src = URL.createObjectURL(blob);
    document.body.append(frame);
    document.querySelector("main").hidden = true;
    frame.focus();
  } catch (error) {
    console.error(error);
    meter.hidden = true;
    statusLine.textContent = label("자료를 불러오지 못했습니다. 연결과 저장 공간을 확인하세요.",
      "Could not load the game. Check your connection and free space.");
    button.textContent = label("다시 시도", "Retry");
    button.hidden = false;
    button.focus();
  }
}
if (!window.isSecureContext || !window.DecompressionStream || !crypto.subtle || !AbortSignal.timeout || location.protocol === "file:") {
  statusLine.textContent = label("최신 Chrome에서 HTTPS 또는 로컬 서버로 열어 주세요.", "Open over HTTPS or localhost in a recent version of Chrome.");
} else {
  button.disabled = false;
  button.addEventListener("click", launch);
}

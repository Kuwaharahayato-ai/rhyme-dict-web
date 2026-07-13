// X / Instagram の閲覧を1日合計5分までに制限するコンテンツスクリプト。
// タブが表示されている間だけ1秒ごとに加算し、chrome.storage.local で
// 全タブ共有のカウンタを日付キーで管理する。

const LIMIT_SECONDS = 5 * 60;
const STORAGE_PREFIX = "snsTime:";
const TICK_MS = 1000;

let blocked = false;

function todayKey() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${STORAGE_PREFIX}${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function getSeconds() {
  return new Promise((resolve) => {
    const key = todayKey();
    chrome.storage.local.get(key, (items) => resolve(items[key] || 0));
  });
}

function addSecond() {
  return new Promise((resolve) => {
    const key = todayKey();
    chrome.storage.local.get(key, (items) => {
      const next = (items[key] || 0) + 1;
      chrome.storage.local.set({ [key]: next }, () => resolve(next));
    });
  });
}

// 過去日のカウンタを削除して肥大化を防ぐ
function cleanupOldKeys() {
  const key = todayKey();
  chrome.storage.local.get(null, (items) => {
    const stale = Object.keys(items).filter(
      (k) => k.startsWith(STORAGE_PREFIX) && k !== key
    );
    if (stale.length > 0) chrome.storage.local.remove(stale);
  });
}

function showBlockScreen() {
  if (blocked) return;
  blocked = true;

  const render = () => {
    document.querySelectorAll("audio, video").forEach((el) => {
      try {
        el.pause();
        el.muted = true;
      } catch {}
    });

    let overlay = document.getElementById("sns-time-limit-overlay");
    if (!overlay) {
      overlay = document.createElement("div");
      overlay.id = "sns-time-limit-overlay";
      overlay.setAttribute(
        "style",
        [
          "position: fixed",
          "inset: 0",
          "z-index: 2147483647",
          "background: #111",
          "color: #fff",
          "display: flex",
          "flex-direction: column",
          "align-items: center",
          "justify-content: center",
          "gap: 12px",
          "font-family: sans-serif",
          "text-align: center",
          "padding: 24px",
        ].join(";")
      );
      overlay.innerHTML =
        '<div style="font-size:48px">⏰</div>' +
        '<div style="font-size:22px;font-weight:bold">今日の閲覧時間(5分)を使い切りました</div>' +
        '<div style="font-size:14px;opacity:.7">X / Instagram はまた明日。曲でも作りましょう。</div>';
      (document.documentElement || document.body).appendChild(overlay);
    }
    if (document.documentElement) {
      document.documentElement.style.overflow = "hidden";
    }
  };

  render();
  // SPA がオーバーレイを消しても復元し続ける
  setInterval(render, 2000);
}

async function main() {
  cleanupOldKeys();

  if ((await getSeconds()) >= LIMIT_SECONDS) {
    showBlockScreen();
  }

  setInterval(async () => {
    if (blocked || document.visibilityState !== "visible") return;
    const total = await addSecond();
    if (total >= LIMIT_SECONDS) showBlockScreen();
  }, TICK_MS);

  // 他のタブで上限に達した場合も即座にブロックする
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    const change = changes[todayKey()];
    if (change && (change.newValue || 0) >= LIMIT_SECONDS) showBlockScreen();
  });
}

main();

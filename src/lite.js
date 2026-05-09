import "./lite.css";

const liteRoot = document.getElementById("lite-root");
const sources = {};

if (liteRoot) {
  if (!import.meta.env.DEV) {
    liteRoot.innerHTML = `
      <div class="lite-shell">
        <div class="lite-header">
          <h1 class="lite-title">TALY Lite</h1>
          <p class="lite-subtitle">No live preview media is configured.</p>
        </div>
      </div>
    `;
  } else {
  liteRoot.innerHTML = `
    <div class="lite-shell">
      <div class="lite-header">
        <h1 class="lite-title">TALY Lite Preview</h1>
        <p class="lite-subtitle">Fast streaming check — switch sides and verify autoplay.</p>
      </div>
      <video class="lite-video" autoplay muted playsinline loop preload="auto"></video>
      <div class="lite-controls">
        <button class="lite-button active" data-side="A">Side A</button>
        <button class="lite-button" data-side="B">Side B</button>
        <button class="lite-button secondary" data-toggle="sound">Sound</button>
      </div>
    </div>
  `;

  /** @type {HTMLVideoElement | null} */
  const video = liteRoot.querySelector("video");
  /** @type {HTMLButtonElement[]} */
  const buttons = Array.from(liteRoot.querySelectorAll(".lite-button[data-side]"));
  /** @type {HTMLButtonElement | null} */
  const soundButton = liteRoot.querySelector(".lite-button[data-toggle='sound']");

  let soundOn = false;

  /**
   * @param {"A" | "B"} side
   */
  const setSource = (side) => {
    if (!video) return;
    video.src = sources[side] || sources.A;
    video.load();
    video.play().catch(() => {});
    buttons.forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.side === side);
    });
  };

  if (soundButton) {
    soundButton.addEventListener("click", () => {
      if (!video) return;
      soundOn = !soundOn;
      video.muted = !soundOn;
      soundButton.textContent = soundOn ? "Sound On" : "Sound";
      video.play().catch(() => {});
    });
  }

  buttons.forEach((button) => {
    button.addEventListener("click", () => {
      setSource(button.dataset.side === "B" ? "B" : "A");
    });
  });

  setSource("A");
  }
}
